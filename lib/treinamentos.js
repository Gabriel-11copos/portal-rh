// Academia Brewteco — a trilha de treinamento de cada pessoa.
//
// O conteúdo (vídeo, treino e prova) fica na Academia. O portal é o REGISTRO:
// guarda a nota, mostra a trilha de cada um e diz quem ainda está devendo.
//
// Quem precisa fazer o quê vai pela FUNÇÃO: cada módulo lista os cargos que
// precisam fazer; módulo sem cargo nenhum vale para todo mundo.

const temTabelas = (prisma) => !!(prisma && prisma.treinamentoModulo && prisma.treinamentoNota);

// A Academia nasce DESLIGADA: o GGC prepara os módulos e só depois libera para a casa.
// Enquanto estiver desligada, a caixinha não aparece para o colaborador.
async function estaAtiva(prisma) {
  if (!prisma || !prisma.academiaConfig) return false;
  try {
    const c = await prisma.academiaConfig.findUnique({ where: { id: 'unico' } });
    return !!(c && c.ativo);
  } catch { return false; }
}

// Toda a configuração da Academia: se está ligada, o link geral do curso e como abrir.
async function lerConfig(prisma) {
  const vazio = { ativo: false, linkCurso: null, abrirDentro: false };
  if (!prisma || !prisma.academiaConfig) return vazio;
  try {
    const c = await prisma.academiaConfig.findUnique({ where: { id: 'unico' } });
    if (!c) return vazio;
    return { ativo: !!c.ativo, linkCurso: c.linkCurso || null, abrirDentro: !!c.abrirDentro };
  } catch { return vazio; }
}

// Guarda o link do curso e o jeito de abrir. Só aceita link http(s), para não virar porta de entrada.
async function definirCurso(prisma, { linkCurso, abrirDentro }) {
  if (!prisma || !prisma.academiaConfig) return { ok: false, erro: 'Academia não instalada.' };
  const link = String(linkCurso == null ? '' : linkCurso).trim();
  if (link && !/^https:\/\//i.test(link)) {
    return { ok: false, erro: 'O link precisa começar com https://' };
  }
  const dados = { linkCurso: link || null, abrirDentro: !!abrirDentro };
  const c = await prisma.academiaConfig.upsert({
    where: { id: 'unico' },
    update: dados,
    create: { id: 'unico', ativo: false, ...dados },
  });
  return { ok: true, linkCurso: c.linkCurso, abrirDentro: c.abrirDentro };
}

async function definirAtiva(prisma, ativo) {
  if (!prisma || !prisma.academiaConfig) return { ok: false, erro: 'Academia não instalada.' };
  const c = await prisma.academiaConfig.upsert({
    where: { id: 'unico' },
    update: { ativo: !!ativo },
    create: { id: 'unico', ativo: !!ativo },
  });
  return { ok: true, ativo: c.ativo };
}

function normaliza(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

// Um cargo "casa" com o módulo quando o nome do cargo contém o termo cadastrado.
// Assim "BARTENDER" pega "BARTENDER I" e "BARTENDER II" sem você ter que listar cada nível.
function moduloValePara(modulo, cargo) {
  const lista = Array.isArray(modulo.cargos) ? modulo.cargos.filter(Boolean) : [];
  if (lista.length === 0) return true;                 // sem cargo listado = todo mundo faz
  const c = normaliza(cargo);
  if (!c) return false;                                // sem cargo no cadastro: não dá para afirmar que precisa
  return lista.some((termo) => c.includes(normaliza(termo)));
}

// Dá o selo do módulo a quem aprovou. Só concede uma vez por pessoa:
// se ela refizer e passar de novo, não ganha o selo repetido.
async function concederSeloDoModulo(prisma, { modulo, colaboradorId }) {
  if (!modulo.seloCodigo || !prisma.selo || !prisma.seloConcedido) return null;
  try {
    const selo = await prisma.selo.findUnique({ where: { codigo: modulo.seloCodigo } });
    if (!selo || !selo.ativo) return null;
    const jaTem = await prisma.seloConcedido.findFirst({ where: { colaboradorId, seloId: selo.id } });
    if (jaTem) return null;
    await prisma.seloConcedido.create({
      data: {
        colaboradorId,
        seloId: selo.id,
        data: new Date(),
        mensagem: `Concluiu o treinamento ${modulo.nome}`,
        concedidoPor: 'Academia Brewteco',
      },
    });
    return { codigo: selo.codigo, nome: selo.nome };
  } catch (err) {
    // um problema no selo nunca pode derrubar o registro da nota
    console.error('Academia: não consegui conceder o selo', err && err.code);
    return null;
  }
}

const aprovadaPor = (nota, modulo) =>
  typeof modulo.notaMinima === 'number' ? Number(nota) >= modulo.notaMinima : null;

// Resume as tentativas de uma pessoa num módulo.
function resumirTentativas(notas) {
  if (!notas || notas.length === 0) return null;
  const ordenadas = notas.slice().sort((a, b) => new Date(a.realizadoEm) - new Date(b.realizadoEm));
  const ultima = ordenadas[ordenadas.length - 1];
  const melhor = ordenadas.reduce((m, n) => (Number(n.nota) > Number(m.nota) ? n : m), ordenadas[0]);
  return {
    tentativas: ordenadas.length,
    ultimaNota: Number(ultima.nota),
    ultimaEm: ultima.realizadoEm,
    melhorNota: Number(melhor.nota),
    maximo: Number(ultima.maximo),
    aprovado: ordenadas.some((n) => n.aprovado),       // passou em alguma tentativa
  };
}

// A trilha de UMA pessoa: os módulos que ela precisa fazer e como está em cada um.
async function trilhaDoColaborador(prisma, colaborador, { exigirAtiva = false } = {}) {
  if (!temTabelas(prisma)) return { instalado: false, ativo: false, itens: [] };
  const ativo = await estaAtiva(prisma);
  if (exigirAtiva && !ativo) return { instalado: true, ativo: false, itens: [], total: 0, feitos: 0 };
  const modulos = await prisma.treinamentoModulo.findMany({
    where: { ativo: true },
    orderBy: [{ ordem: 'asc' }, { nome: 'asc' }],
  });
  const doCargo = modulos.filter((m) => moduloValePara(m, colaborador.cargo));
  if (doCargo.length === 0) return { instalado: true, ativo, itens: [], total: 0, feitos: 0 };

  const notas = await prisma.treinamentoNota.findMany({
    where: { colaboradorId: colaborador.id, moduloId: { in: doCargo.map((m) => m.id) } },
  });

  const itens = doCargo.map((m) => {
    const resumo = resumirTentativas(notas.filter((n) => n.moduloId === m.id));
    return {
      codigo: m.codigo,
      nome: m.nome,
      descricao: m.descricao,
      link: m.link,
      notaMinima: m.notaMinima,
      situacao: !resumo ? 'pendente' : resumo.aprovado ? 'aprovado' : 'refazer',
      ...(resumo || {}),
    };
  });
  const feitos = itens.filter((i) => i.situacao === 'aprovado').length;
  return { instalado: true, ativo, itens, total: itens.length, feitos };
}

// Registra uma nota vinda da Academia. Cria o módulo na hora se ele ainda não existir,
// para o pessoal da Academia poder começar a mandar sem depender de cadastro prévio.
async function registrarNota(prisma, { cpf, modulo, nota, maximo, aprovado, tentativa, realizadoEm, origem, nomeModulo, cargos }) {
  if (!temTabelas(prisma)) return { ok: false, erro: 'Treinamentos ainda não instalados (falta rodar o SQL).' };

  const cpfLimpo = String(cpf || '').replace(/\D/g, '');
  if (cpfLimpo.length < 11) return { ok: false, erro: 'CPF inválido.' };

  const codigo = String(modulo || '').trim();
  if (!codigo) return { ok: false, erro: 'Informe o módulo.' };

  const valor = Number(nota);
  if (!Number.isFinite(valor)) return { ok: false, erro: 'Nota inválida.' };
  const teto = Number.isFinite(Number(maximo)) && Number(maximo) > 0 ? Number(maximo) : 10;

  const colaborador = await prisma.colaborador.findUnique({ where: { matricula: cpfLimpo } });
  if (!colaborador) return { ok: false, erro: 'Não achei esse CPF no cadastro do portal.' };
  if (!colaborador.ativo) return { ok: false, erro: 'Esse colaborador está inativo no portal.' };

  let mod = await prisma.treinamentoModulo.findUnique({ where: { codigo } });
  if (!mod) {
    // Se a Academia disse PARA QUEM é o curso, o módulo já nasce pronto e ligado:
    // a trilha se monta sozinha, sem ninguém do GGC precisar ajustar.
    //
    // Sem essa informação ele nasce DESLIGADO de propósito, porque um módulo sem função
    // valeria para a casa inteira e apareceria na trilha de quem nunca precisou fazer.
    const funcoes = Array.isArray(cargos)
      ? cargos.map((c) => String(c).trim()).filter(Boolean)
      : [];

    mod = await prisma.treinamentoModulo.create({
      data: {
        codigo,
        nome: String(nomeModulo || '').trim() || codigo,
        cargos: funcoes,
        descricao: funcoes.length
          ? 'Criado pela Academia, já com as funções que ela informou.'
          : 'Chegou da Academia sem dizer as funções. Ajuste no painel e ligue para a trilha aparecer.',
        ativo: funcoes.length > 0,
      },
    });
  }

  // Se quem mandou não disse se passou, decide pela nota de corte do módulo (quando houver).
  const passou = typeof aprovado === 'boolean' ? aprovado : (aprovadaPor(valor, mod) ?? false);

  // Número da tentativa: respeita o que veio, senão conta as que já existem.
  let numero = Number(tentativa);
  if (!Number.isFinite(numero) || numero < 1) {
    numero = (await prisma.treinamentoNota.count({ where: { colaboradorId: colaborador.id, moduloId: mod.id } })) + 1;
  }

  const quando = realizadoEm ? new Date(realizadoEm) : new Date();

  const registro = await prisma.treinamentoNota.create({
    data: {
      moduloId: mod.id,
      colaboradorId: colaborador.id,
      nota: valor,
      maximo: teto,
      aprovado: passou,
      tentativa: numero,
      realizadoEm: Number.isNaN(quando.getTime()) ? new Date() : quando,
      origem: origem ? String(origem).slice(0, 40) : 'academia',
    },
  });

  const selo = passou ? await concederSeloDoModulo(prisma, { modulo: mod, colaboradorId: colaborador.id }) : null;

  return {
    ok: true,
    id: registro.id,
    selo,
    colaborador: { nome: colaborador.nome, loja: colaborador.loja, cargo: colaborador.cargo },
    modulo: { codigo: mod.codigo, nome: mod.nome },
    nota: valor, maximo: teto, aprovado: passou, tentativa: numero,
    moduloCriadoAgora: mod.nome === mod.codigo,
  };
}

// Tudo o que uma pessoa já fez (usado pelo Portal do Gestor, no cadastro dela).
async function historicoPorCpf(prisma, cpf) {
  if (!temTabelas(prisma)) return { ok: false, erro: 'Treinamentos não instalados.' };
  const cpfLimpo = String(cpf || '').replace(/\D/g, '');
  const colaborador = await prisma.colaborador.findUnique({ where: { matricula: cpfLimpo } });
  if (!colaborador) return { ok: false, erro: 'CPF não encontrado.' };

  const trilha = await trilhaDoColaborador(prisma, colaborador);
  return {
    ok: true,
    colaborador: { nome: colaborador.nome, loja: colaborador.loja, cargo: colaborador.cargo, ativo: colaborador.ativo },
    total: trilha.total || 0,
    feitos: trilha.feitos || 0,
    modulos: trilha.itens,
  };
}

// Cria um módulo na mão, para o GGC montar a trilha antes de a Academia mandar qualquer nota.
async function criarModulo(prisma, { codigo, nome, descricao, link, cargos, notaMinima, ordem, seloCodigo }) {
  if (!temTabelas(prisma)) return { ok: false, erro: 'Academia não instalada.' };
  const cod = String(codigo || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (!cod) return { ok: false, erro: 'Informe o código do módulo (o mesmo que a Academia vai mandar).' };
  if (!/^[A-Z0-9_.-]{2,40}$/.test(cod)) {
    return { ok: false, erro: 'O código pode ter só letras, números, ponto, hífen e sublinhado (2 a 40 caracteres).' };
  }
  const existente = await prisma.treinamentoModulo.findUnique({ where: { codigo: cod } });
  if (existente) return { ok: false, erro: `Já existe um módulo com o código ${cod}.` };

  const criado = await prisma.treinamentoModulo.create({
    data: {
      codigo: cod,
      nome: String(nome || '').trim() || cod,
      descricao: descricao ? String(descricao).trim() : null,
      link: link && /^https?:\/\//.test(String(link).trim()) ? String(link).trim() : null,
      cargos: Array.isArray(cargos) ? cargos.map((c) => String(c).trim()).filter(Boolean) : [],
      notaMinima: Number.isFinite(Number(notaMinima)) && String(notaMinima) !== '' ? Number(notaMinima) : null,
      ordem: Number.isFinite(Number(ordem)) ? Number(ordem) : 0,
      seloCodigo: seloCodigo ? String(seloCodigo).trim() : null,
    },
  });
  return { ok: true, codigo: criado.codigo };
}

module.exports = {
  criarModulo, concederSeloDoModulo, lerConfig, definirCurso,
  temTabelas, moduloValePara, resumirTentativas, estaAtiva, definirAtiva,
  trilhaDoColaborador, registrarNota, historicoPorCpf, normaliza,
};
