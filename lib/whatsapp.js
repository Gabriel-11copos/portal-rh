// Avisos por WhatsApp. O portal manda cada aviso para o webhook da plataforma de WhatsApp/IA contratada
// (variável WHATSAPP_WEBHOOK_URL no Vercel: a URL tem um token, por isso NUNCA vai para o código nem para o log).
//
// O corpo é SEMPRE no mesmo formato: { nome, telefone, unidade, mensagem, link }  ("link" vazio quando não há).
// Só vai texto genérico + link do portal: nada de valores, CPF ou o conteúdo de respostas (isso fica no portal, com login).
//
// Cada aviso é gravado numa fila ANTES de ser enviado: se o webhook falhar, tenta de novo (com espera crescente) e o GGC
// vê o histórico em "WhatsApp" no painel. Nunca derruba quem chamou (o colaborador não pode ver erro por causa do WhatsApp).

const { normalizarTelefone, mascarar } = require('./telefone');
const { resolverContatos } = require('./contatos');

const TIMEOUT_MS = 4000;
const ESPERAS_MIN = [1, 5, 15, 60, 240, 720, 1440];
const MAX_TENTATIVAS = 8;
const RESERVA_MIN = 3;                       // enquanto uma execução envia, as outras não repetem o mesmo aviso
const SEM_TELEFONE = 'Sem telefone válido no cadastro';
// Ritmo de envio: o WhatsApp não aceita disparo em massa, e a Domani pediu ~2 por minuto.
// Por isso os avisos saem UM DE CADA VEZ, com este intervalo entre eles.
// Dá para mudar sem novo deploy pela variável WHATSAPP_INTERVALO_SEG no Vercel.
const INTERVALO_PADRAO_SEG = 30;
const JITTER_MS = 4000;                      // variação aleatória: evita cara de robô (um a cada 30,0s exatos)

// Só o DISPARO PARA MUITA GENTE precisa de ritmo — é o que o WhatsApp trata como lista.
// Aviso de uma pessoa só (resposta de solicitação, missão, troca) é mensagem de atendimento:
// sai na hora, sem esperar.
const EVENTOS_EM_LOTE = new Set([
  'comunicado.novo',          // comunicado para a equipe toda
  'documento.disponivel',     // distribuir contracheque / documentos
  'gorjeta.disponivel',       // publicar gorjeta
  'gorjeta.fechada',
  'atualizacao.liberada',     // campanha de atualização de dados
  'vt.saldo.liberado',        // coleta de VT aberta para todos
  'vt.mapeamento.liberado',
  'selo.recebido',            // pode ser concedido para várias pessoas de uma vez
]);
const emLote = (evento) => EVENTOS_EM_LOTE.has(String(evento || ''));
const BASE_PADRAO = 'https://colaboradorbrew.vercel.app';
const STATUS_DEFINITIVOS = [400, 401, 403, 404, 410, 413, 422];   // repetir não adianta (aviso inválido ou webhook errado)

// ---------- configuração
function urlDoWebhook() {
  const u = String(process.env.WHATSAPP_WEBHOOK_URL || '').trim();
  return /^https:\/\/[^\s]+$/.test(u) ? u : null;
}
const ativo = () => !!urlDoWebhook();
function intervaloMs() {
  // Atenção: Number('') é 0 em JavaScript, não "inválido". Sem este teste de texto vazio,
  // não criar a variável no Vercel desligaria o ritmo sem ninguém perceber.
  const bruto = String(process.env.WHATSAPP_INTERVALO_SEG == null ? '' : process.env.WHATSAPP_INTERVALO_SEG).trim();
  const n = bruto === '' ? INTERVALO_PADRAO_SEG : Number(bruto);
  const seg = Number.isFinite(n) && n >= 0 ? n : INTERVALO_PADRAO_SEG;
  return Math.min(seg, 600) * 1000;          // teto de 10 min, para não travar a fila por engano
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
function hostDoWebhook() {
  try { return new URL(urlDoWebhook()).host; } catch { return null; }
}
function baseDoPortal() {
  const b = String(process.env.PORTAL_URL || BASE_PADRAO).trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s]+$/.test(b) ? b : BASE_PADRAO;
}
const modeloInstalado = (prisma) => !!(prisma && prisma.whatsappEnvio);

// ---------- limpeza dos textos
function limpar(valor, max = 80) {
  return String(valor == null ? '' : valor).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function capitalizar(t) {
  const s = limpar(t, 40).toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function primeiroNome(colaborador) {
  return capitalizar(String(colaborador.nomeSocial || colaborador.nome || '').trim().split(/\s+/)[0]) || 'colaborador';
}

// (as funções de telefone ficam em lib/telefone.js, as mesmas que a lista de ativos e a tela de contato usam)

// ---------- os avisos: o texto e para onde o link leva (um lugar só, fácil de ajustar)
const EVENTOS = {
  'solicitacao.criada': { caminho: '/minhas-solicitacoes', texto: (d) => `Olá, ${d.nome}! Recebemos a sua solicitação${d.numero ? ` nº ${d.numero}` : ''}. Você vai ser avisado aqui quando ela for respondida.` },
  'atualizacao.liberada': { caminho: '/atualizar-dados', texto: (d) => `Olá, ${d.nome}! O GGC liberou a atualização dos seus dados (telefone, e-mail e endereço). Faça pelo portal quando puder.` },
  'solicitacao.respondida': { caminho: '/minhas-solicitacoes', texto: (d) => d.resposta ? `Olá, ${d.nome}! ${d.autor || 'O GGC'} respondeu a sua solicitação${d.assunto ? ` de "${d.assunto}"` : ''}:\n\n"${d.resposta}"${d.temAnexo ? '\n\nHá documento(s) anexado(s) — acesse o portal para baixar.' : ''}` : `Olá, ${d.nome}! Respondemos a sua solicitação. Veja a resposta no portal.` },
  'solicitacao.encerrada': { caminho: '/minhas-solicitacoes', texto: (d) => `Olá, ${d.nome}! A sua solicitação foi encerrada. Se puder, avalie o atendimento no portal.` },
  'solicitacao.mensagem': { caminho: '/minhas-solicitacoes', texto: (d) => d.resposta ? `Olá, ${d.nome}! ${d.autor || 'O GGC'} respondeu${d.assunto ? ` a sua solicitação de "${d.assunto}"` : ' a sua solicitação'}:\n\n"${d.resposta}"${d.temAnexo ? '\n\nHá documento(s) anexado(s) — acesse o portal para baixar.' : ''}` : `Olá, ${d.nome}! Você recebeu uma nova mensagem sobre a sua solicitação. Acesse o portal para ver e responder.` },
  'comunicado.novo': { caminho: '/comunicados', linkDireto: (d) => d.link || null, texto: (d) => d.link ? `Olá, ${d.nome}!${d.assunto ? ` ${d.assunto}` : ''}${d.corpo ? `\n\n${d.corpo}` : ''}\n\nÉ só clicar no link abaixo:` : `Olá, ${d.nome}! Você tem um novo comunicado do GGC${d.assunto ? `: "${d.assunto}"` : ''}. Leia no portal.` },
  'documento.disponivel': { caminho: '/documentos', texto: (d) => `Olá, ${d.nome}! O seu documento "${d.documento}" já está disponível no portal.` },
  'gorjeta.disponivel': { caminho: '/gorjeta', texto: (d) => `Olá, ${d.nome}! O seu extrato de gorjeta (${d.periodo}) já está no portal.${d.parcial ? ' Atenção: os valores são parciais e podem mudar até o fechamento.' : ''}` },
  'gorjeta.fechada': { caminho: '/gorjeta', texto: (d) => `Olá, ${d.nome}! O extrato de gorjeta (${d.periodo}) foi fechado. Confira no portal.` },
  'missao.aprovada': { caminho: '/missoes', texto: (d) => `Olá, ${d.nome}! A sua missão "${d.titulo}" foi aprovada. 🎉 Veja no portal.` },
  'missao.recusada': { caminho: '/missoes', texto: (d) => `Olá, ${d.nome}! A sua missão "${d.titulo}" não foi aprovada desta vez. Veja o motivo no portal.` },
  'troca.entregue': { caminho: '/missoes/carteira', texto: (d) => `Olá, ${d.nome}! A sua troca "${d.premio}" foi entregue.` },
  'troca.recusada': { caminho: '/missoes/carteira', texto: (d) => `Olá, ${d.nome}! A sua troca "${d.premio}" não pôde ser concluída e as moedas voltaram para o seu saldo.` },
  'vt.saldo.liberado': { caminho: '/perfil/beneficios/vale-transporte', texto: (d) => `Olá, ${d.nome}! O GGC liberou a atualização do saldo do seu vale-transporte. Informe quanto tem no cartão e anexe a foto ou o PDF no portal${d.prazo ? ` até ${d.prazo}` : ''}.` },
  'vt.mapeamento.liberado': { caminho: '/perfil/beneficios/vale-transporte', texto: (d) => `Olá, ${d.nome}! O GGC pediu para você atualizar o seu transporte (vale-transporte e trajeto até o trabalho). Faça pelo portal quando puder${d.prazo ? ` (até ${d.prazo})` : ''}.` },
  'vt.saldo.refazer': { caminho: '/perfil/beneficios/vale-transporte', texto: (d) => `Olá, ${d.nome}! Precisamos que você envie de novo o saldo do seu vale-transporte. Veja o motivo no portal.` },
  'vt.reaberto': { caminho: '/perfil/beneficios/vale-transporte', texto: (d) => `Olá, ${d.nome}! O GGC liberou o preenchimento do seu vale-transporte. Faça pelo portal quando puder.` },
  'selo.recebido': { caminho: '/conquistas', texto: (d) => `Olá, ${d.nome}! Você recebeu o selo "${d.selo}"! 🏅 Veja no portal.` },
};

// "20/10 a 31/10" (datas de calendário ficam guardadas à meia-noite UTC)
function periodoBR(inicio, fim) {
  const f = (v) => { const d = new Date(v); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
  return `${f(inicio)} a ${f(fim)}`;
}

// O corpo que vai para o webhook: SEMPRE estas 5 chaves, nesta ordem.
function montarCorpo({ nome, telefone, unidade, mensagem, link, tipo }) {
  return { nome: limpar(nome, 120), telefone: telefone || '', unidade: limpar(unidade, 80), mensagem: limpar(mensagem, 600), link: String(link || '').slice(0, 500), tipo: limpar(tipo || 'Portal', 40) };
}

function corpoDoAviso(colaborador, evento, dados, telefone) {
  const modelo = EVENTOS[evento];
  if (!modelo) return null;
  const limpos = {};
  for (const [k, v] of Object.entries(dados || {})) limpos[k] = typeof v === 'boolean' ? v : limpar(v, k === 'resposta' || k === 'corpo' ? 500 : k === 'assunto' ? 120 : 80);   // a resposta pode ser longa
  if (dados && dados.codigoAssunto) limpos.codigoAssunto = String(dados.codigoAssunto).slice(0, 40);   // o código vai puro no "tipo", sem passar pelo limpar
  const mensagem = modelo.texto({ ...limpos, nome: primeiroNome(colaborador) });
  const linkDireto = modelo.linkDireto ? modelo.linkDireto(limpos) : null;   // ex.: link de pesquisa, vai no lugar do link do portal
  const tipo =
    evento.startsWith('vt.') ? 'VT' :
    evento.startsWith('solicitacao') ? (limpos.codigoAssunto || 'Solicitação') :
    evento.startsWith('comunicado') ? 'Comunicado' :
    evento.startsWith('atualizacao') ? 'Atualização de dados' :
    evento.startsWith('documento') ? 'Documento' :
    evento.startsWith('gorjeta') ? 'Gorjeta' :
    evento.startsWith('missao') || evento.startsWith('troca') ? 'Missões' :
    evento.startsWith('selo') ? 'Selo' : 'Portal';
  return montarCorpo({
    nome: colaborador.nomeSocial || colaborador.nome,
    telefone: telefone || '',
    unidade: colaborador.loja,
    mensagem,
    link: linkDireto || `${baseDoPortal()}${modelo.caminho}`,
    tipo,
  });
}

// ---------- o envio
function semSegredo(texto) {
  const url = urlDoWebhook();
  let t = String(texto == null ? '' : texto);
  if (url) t = t.split(url).join('[webhook]');
  return t.replace(/[a-f0-9]{24,}/gi, '[...]').slice(0, 200);
}

async function postar(corpoJson) {
  const url = urlDoWebhook();
  if (!url) return { ok: false, status: 0, erro: 'Webhook não configurado.', definitivo: false };
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpoJson, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' });
    const resposta = semSegredo(await res.text().catch(() => '')).slice(0, 300);
    if (res.ok) return { ok: true, status: res.status, resposta };
    return { ok: false, status: res.status, erro: `HTTP ${res.status}`, resposta, definitivo: STATUS_DEFINITIVOS.includes(res.status) };
  } catch (e) {
    return { ok: false, status: 0, erro: semSegredo(e && e.message ? e.message : e) || 'Falha de conexão', definitivo: false };
  }
}

async function tentarEnvio(prisma, reg) {
  const agora = new Date();
  // reserva o aviso (só uma execução por vez envia o mesmo): evita mensagem repetida
  const reservou = await prisma.whatsappEnvio.updateMany({
    where: { id: reg.id, enviadoEm: null, desistiu: false, proximaTentativa: { lte: agora } },
    data: { proximaTentativa: new Date(agora.getTime() + RESERVA_MIN * 60000) },
  });
  if (reservou.count === 0) return null;
  const r = await postar(reg.corpo);
  const tentativas = reg.tentativas + 1;
  if (r.ok) {
    await prisma.whatsappEnvio.update({ where: { id: reg.id }, data: { enviadoEm: new Date(), erro: null, tentativas } });
    return true;
  }
  const desistiu = !!r.definitivo || tentativas >= MAX_TENTATIVAS;
  const espera = ESPERAS_MIN[Math.min(tentativas - 1, ESPERAS_MIN.length - 1)];
  await prisma.whatsappEnvio.update({ where: { id: reg.id }, data: { tentativas, erro: r.erro, desistiu, proximaTentativa: new Date(Date.now() + espera * 60000) } });
  return false;
}

const DEVIDOS = () => ({ enviadoEm: null, desistiu: false, proximaTentativa: { lte: new Date() } });

// Quando saiu a última mensagem (de qualquer origem). É o que garante o ritmo mesmo
// quando muitas vencem de uma vez — por exemplo, se a fila ficou parada um tempão.
async function ultimoEnvioEm(prisma) {
  const r = await prisma.whatsappEnvio.findFirst({
    where: { enviadoEm: { not: null }, evento: { in: [...EVENTOS_EM_LOTE] } },
    orderBy: { enviadoEm: 'desc' },
    select: { enviadoEm: true },
  });
  return r && r.enviadoEm ? new Date(r.enviadoEm).getTime() : 0;
}

// Envia o que está na fila e já pode ser tentado, até o orçamento de tempo acabar (o resto fica para a próxima).
// Com intervalo ligado, manda UMA DE CADA VEZ e nunca antes de o intervalo ter passado.
// Ordena por proximaTentativa: assim um aviso solto (ex.: resposta de solicitação) passou
// na frente de um comunicado grande que está escalonado para os próximos minutos.
async function processarFila(prisma, { limite = 10, orcamentoMs = 4000, concorrencia = 4, intervalo = null } = {}) {
  if (!ativo() || !modeloInstalado(prisma)) return { enviados: 0, falhas: 0, restantes: 0 };
  try {
    const inicio = Date.now();
    const espaco = intervalo === null ? intervaloMs() : Math.max(0, intervalo);
    const porVez = espaco > 0 ? 1 : concorrencia;
    const devidos = await prisma.whatsappEnvio.findMany({ where: DEVIDOS(), orderBy: { proximaTentativa: 'asc' }, take: limite });
    let enviados = 0; let falhas = 0; let aguardandoIntervalo = false;
    let ultimo = espaco > 0 ? await ultimoEnvioEm(prisma) : 0;

    if (espaco === 0) {
      // sem ritmo: comportamento antigo, em paralelo
      for (let i = 0; i < devidos.length; i += porVez) {
        if (Date.now() - inicio > orcamentoMs) break;
        const resultados = await Promise.all(devidos.slice(i, i + porVez).map((r) => tentarEnvio(prisma, r)));
        enviados += resultados.filter((x) => x === true).length;
        falhas += resultados.filter((x) => x === false).length;
      }
    } else {
      // Avisos de uma pessoa só vão primeiro e sem espera: se a fila de um comunicado
      // está atrasada, a resposta de uma solicitação não pode ficar presa atrás dela.
      devidos.sort((a, b) => (emLote(a.evento) ? 1 : 0) - (emLote(b.evento) ? 1 : 0)
        || new Date(a.proximaTentativa) - new Date(b.proximaTentativa));

      for (const reg of devidos) {
        if (Date.now() - inicio > orcamentoMs) break;
        const precisaRitmo = emLote(reg.evento);
        if (precisaRitmo) {
          const faltaEsperar = espaco - (Date.now() - ultimo);
          if (faltaEsperar > 0) {
            // só espera se couber no orçamento desta rodada; senão deixa para a próxima
            if (Date.now() - inicio + faltaEsperar > orcamentoMs) { aguardandoIntervalo = true; break; }
            await dormir(faltaEsperar);
          }
        }
        const r = await tentarEnvio(prisma, reg);
        if (r === true) { enviados += 1; if (precisaRitmo) ultimo = Date.now(); }
        else if (r === false) falhas += 1;
      }
    }

    const restantes = await prisma.whatsappEnvio.count({ where: DEVIDOS() });
    // "pendentes" conta tudo que ainda vai sair, inclusive o que está agendado para daqui a pouco.
    const pendentes = espaco > 0
      ? await prisma.whatsappEnvio.count({ where: { enviadoEm: null, desistiu: false } })
      : restantes;
    // Rodada sem envio porque ainda não chegou a vez de ninguém também é espera, não é travamento:
    // sem isto o painel acharia que empacou e pararia no meio de um comunicado grande.
    if (espaco > 0 && enviados === 0 && pendentes > 0) aguardandoIntervalo = true;
    return { enviados, falhas, restantes, pendentes, aguardandoIntervalo, intervaloSeg: Math.round(espaco / 1000) };
  } catch (err) {
    console.error('WhatsApp: erro ao processar a fila', err && err.code);
    return { enviados: 0, falhas: 0, restantes: 0 };
  }
}

// ---------- o que o resto do portal usa
// item: { evento, chave, colaborador | colaboradorId, dados }.  "chave" evita aviso repetido (o mesmo fato nunca avisa duas vezes).
async function notificarLote(prisma, itens, { limite = 40 } = {}) {
  try {
    if (!ativo() || !modeloInstalado(prisma) || !Array.isArray(itens) || itens.length === 0) return { enfileirados: 0 };
    const faltam = [...new Set(itens.filter((i) => !i.colaborador && i.colaboradorId).map((i) => i.colaboradorId))];
    const porId = new Map();
    if (faltam.length) {
      const lidos = await prisma.colaborador.findMany({ where: { id: { in: faltam } }, select: { id: true, nome: true, nomeSocial: true, loja: true, ativo: true } });
      lidos.forEach((c) => porId.set(c.id, c));
    }
    // o cadastro não tem telefone: o número vem dos contatos (lista de ativos, atualizações de dados, confirmação do colaborador)
    const contatos = await resolverContatos(prisma, itens.map((i) => (i.colaborador ? i.colaborador.id : i.colaboradorId)));
    const linhas = [];
    for (const item of itens) {
      const c = item.colaborador || porId.get(item.colaboradorId);
      if (!c || c.ativo === false) continue;                       // quem saiu da empresa não recebe aviso
      const contato = contatos.get(c.id) || { telefone: null, whatsappAtivo: true };
      if (contato.whatsappAtivo === false) continue;               // pediu para não receber avisos por WhatsApp
      const corpo = corpoDoAviso(c, item.evento, item.dados, contato.telefone);
      if (!corpo) { console.error('WhatsApp: aviso desconhecido', item.evento); continue; }
      const semTelefone = !corpo.telefone;
      linhas.push({ evento: item.evento, chave: item.chave || null, corpo: JSON.stringify(corpo), desistiu: semTelefone, erro: semTelefone ? SEM_TELEFONE : null });
    }
    if (linhas.length === 0) return { enfileirados: 0 };

    // Escalona a saída: uma a cada "intervalo". Quem ficou sem telefone NÃO ocupa vaga
    // (senão 100 pessoas sem número empurrariam as de verdade para horas depois).
    const espaco = intervaloMs();
    // Só o disparo para muita gente é escalonado. Aviso de uma pessoa só fica valendo
    // para agora e sai na frente, sem esperar.
    const aEscalonar = linhas.filter((l) => !l.desistiu && emLote(l.evento));
    if (espaco > 0 && aEscalonar.length > 1) {
      let base = Date.now();
      const ultima = await prisma.whatsappEnvio.findFirst({
        where: { enviadoEm: null, desistiu: false, evento: { in: [...EVENTOS_EM_LOTE] } },
        orderBy: { proximaTentativa: 'desc' },
        select: { proximaTentativa: true },
      });
      if (ultima && ultima.proximaTentativa) {
        base = Math.max(base, new Date(ultima.proximaTentativa).getTime() + espaco);
      }
      aEscalonar.forEach((l, vaga) => {
        // a variação nunca pode passar de metade do intervalo, senão uma mensagem
        // poderia ser agendada antes da anterior e a ordem se perderia
        const variacao = Math.floor(Math.random() * Math.min(JITTER_MS, espaco / 2));
        l.proximaTentativa = new Date(base + vaga * espaco + variacao);
      });
    }

    const r = await prisma.whatsappEnvio.createMany({ data: linhas, skipDuplicates: true });
    await processarFila(prisma, { limite });
    return { enfileirados: r && typeof r.count === 'number' ? r.count : linhas.length };
  } catch (err) {
    if (!(err && (err.code === 'P2021' || /does not exist/i.test(String(err.message))))) console.error('WhatsApp: não foi possível avisar', err && err.code);
    return { enfileirados: 0 };
  }
}

const notificar = (prisma, item) => notificarLote(prisma, [item], { limite: 5 });

// ---------- painel do GGC (só master)
const rotuloDoStatus = (r) => (r.enviadoEm ? 'enviado' : r.erro === SEM_TELEFONE ? 'sem-telefone' : r.desistiu ? 'falhou' : 'pendente');

function visaoDoEnvio(r) {
  let c = {};
  try { c = JSON.parse(r.corpo); } catch { c = {}; }
  return { id: r.id, evento: r.evento, status: rotuloDoStatus(r), tentativas: r.tentativas, erro: r.erro || null, criadoEm: r.criadoEm, enviadoEm: r.enviadoEm || null, nome: c.nome || '', unidade: c.unidade || '', telefone: mascarar(c.telefone), mensagem: c.mensagem || '', link: c.link || '' };
}

async function resumoDaFila(prisma) {
  const ontem = new Date(Date.now() - 24 * 3600 * 1000);
  const [enviados24h, pendentes, desistidos, semTelefone] = await Promise.all([
    prisma.whatsappEnvio.count({ where: { enviadoEm: { gte: ontem } } }),
    prisma.whatsappEnvio.count({ where: { enviadoEm: null, desistiu: false } }),
    prisma.whatsappEnvio.count({ where: { enviadoEm: null, desistiu: true } }),
    prisma.whatsappEnvio.count({ where: { enviadoEm: null, desistiu: true, erro: SEM_TELEFONE } }),
  ]);
  return { enviados24h, pendentes, falhas: desistidos - semTelefone, semTelefone };
}

const FILTROS = {
  pendentes: () => ({ enviadoEm: null, desistiu: false }),
  falhas: () => ({ enviadoEm: null, desistiu: true, erro: { not: SEM_TELEFONE } }),
  semtelefone: () => ({ enviadoEm: null, desistiu: true, erro: SEM_TELEFONE }),
  enviados: () => ({ enviadoEm: { not: null } }),
};
async function listarEnvios(prisma, filtro, limite = 60) {
  const where = FILTROS[filtro] ? FILTROS[filtro]() : {};
  const regs = await prisma.whatsappEnvio.findMany({ where, orderBy: { criadoEm: 'desc' }, take: limite });
  return regs.map(visaoDoEnvio);
}

// Volta para a fila o que falhou de vez (ex.: o webhook estava errado e já foi corrigido). Não mexe em "sem telefone" nem nos testes.
async function reenviarFalhas(prisma) {
  const r = await prisma.whatsappEnvio.updateMany({
    where: { enviadoEm: null, desistiu: true, erro: { not: SEM_TELEFONE }, evento: { not: 'teste' } },
    data: { desistiu: false, tentativas: 0, erro: null, proximaTentativa: new Date() },
  });
  return r.count;
}

// Envio de teste (o GGC escolhe o número). Não entra na fila de tentativas: mostra na hora o que o webhook respondeu.
async function enviarTeste(prisma, entrada) {
  if (!ativo()) return { ok: false, status: 400, erro: 'O webhook ainda não está configurado (falta a variável WHATSAPP_WEBHOOK_URL no Vercel).' };
  const telefone = normalizarTelefone(entrada && entrada.telefone);
  if (!telefone) return { ok: false, status: 400, erro: 'Informe um celular válido com DDD (ex.: 21 99999-9999).' };
  const nome = limpar(entrada.nome, 120) || 'Teste do Portal';
  const mensagem = limpar(entrada.mensagem, 600);
  if (mensagem.length < 3) return { ok: false, status: 400, erro: 'Escreva a mensagem de teste.' };
  const link = String(entrada.link || '').trim();
  if (link && !/^https:\/\/[^\s]+$/.test(link)) return { ok: false, status: 400, erro: 'O link precisa começar com https://' };
  const corpo = JSON.stringify(montarCorpo({ nome, telefone, unidade: entrada.unidade, mensagem, link }));
  const r = await postar(corpo);
  if (modeloInstalado(prisma)) {
    try { await prisma.whatsappEnvio.create({ data: { evento: 'teste', corpo, tentativas: 1, enviadoEm: r.ok ? new Date() : null, desistiu: !r.ok, erro: r.ok ? null : r.erro } }); }
    catch (err) { console.error('WhatsApp: não foi possível registrar o teste', err && err.code); }
  }
  return { ok: r.ok, status: r.status || 502, httpStatus: r.status, erro: r.ok ? null : r.erro, resposta: r.resposta || '', enviado: JSON.parse(corpo) };
}

// ---------- webhook do Domani (ativação do fluxo de VT)
// Chama o endpoint deles com a lista de colaboradores para a IA iniciar a conversa.
// A URL fica em VT_WEBHOOK_URL no Vercel. Falha silenciosa: não derruba a liberação da coleta.
async function dispararFluxoVT(prisma, { coleta, colaboradorIds, evento }) {
  const url = urlDoWebhook();   // usa a mesma WHATSAPP_WEBHOOK_URL do portal
  if (!url) return;
  try {
    const contatos = await resolverContatos(prisma, colaboradorIds);
    const colaboradores = await prisma.colaborador.findMany({ where: { id: { in: colaboradorIds } }, select: { id: true, nome: true, nomeSocial: true, loja: true } });
    const lista = colaboradores.map((c) => {
      const ct = contatos.get(c.id); const tel = ct ? ct.telefone : null;
      return { nome: limpar(c.nomeSocial || c.nome), telefone: tel || null, unidade: limpar(c.loja) };
    }).filter((x) => x.telefone);   // só quem tem telefone cadastrado
    if (!lista.length) return;
    const prazo = coleta.prazo ? coleta.prazo.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }) : '';
    const msgVT = 'Ola! O GGC abriu a coleta de saldo do vale-transporte' + (coleta.titulo ? ' "' + limpar(coleta.titulo) + '"' : '') + (prazo ? '. Prazo: ' + prazo : '') + '. Envie uma foto do saldo do seu cartao aqui pelo WhatsApp.';
    let enviados = 0;
    for (const c of lista) {
      const corpo = montarCorpo({ nome: c.nome, telefone: c.telefone, unidade: c.unidade, mensagem: msgVT, link: '', tipo: 'VT' });
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(6000) });
        if (r.ok) enviados++;
      } catch (e2) { console.error('[vt-webhook-domani] falhou para', c.telefone, e2 && e2.message); }
    }
    console.log('[vt-webhook-domani] enviados:', enviados, '/', lista.length);
  } catch (err) { console.error('[vt-webhook-domani] falhou (silencioso):', err && err.message); }
}

module.exports = {
  TIMEOUT_MS, ESPERAS_MIN, MAX_TENTATIVAS, SEM_TELEFONE, EVENTOS,
  ativo, hostDoWebhook, dispararFluxoVT, baseDoPortal, modeloInstalado, limpar, primeiroNome, normalizarTelefone, mascarar, periodoBR, montarCorpo, corpoDoAviso,
  postar, tentarEnvio, processarFila, notificarLote, notificar, visaoDoEnvio, resumoDaFila, listarEnvios, reenviarFalhas, enviarTeste,
};
