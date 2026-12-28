const { prisma } = require('../../../lib/db');
const { getSessaoRH } = require('../../../lib/auth');
const { temTabelas, moduloValePara, resumirTentativas, estaAtiva, definirAtiva, criarModulo, lerConfig, definirCurso, puxarCursos } = require('../../../lib/treinamentos');
const { montarCsv } = require('../../../lib/contatos');

// Painel do GGC: os módulos da Academia e quem já fez.
//   GET  ?modulo=NIX            -> quem precisa fazer e como está cada um
//   GET  ?modulo=NIX&formato=csv-> a mesma coisa em planilha
async function GET(req) {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  if (!temTabelas(prisma)) return Response.json({ instalado: false, modulos: [] });

  try {
    const params = new URL(req.url).searchParams;
    const codigo = params.get('modulo');

    const modulos = await prisma.treinamentoModulo.findMany({ orderBy: [{ ordem: 'asc' }, { nome: 'asc' }] });

    if (!codigo) {
      // visão geral: quantos fizeram cada módulo
      const ativos = await prisma.colaborador.findMany({ where: { ativo: true }, select: { id: true, cargo: true, matricula: true } });
      const notas = await prisma.treinamentoNota.findMany({ select: { moduloId: true, colaboradorId: true, aprovado: true } });
      const resumo = modulos.map((m) => {
        const alvo = ativos.filter((c) => moduloValePara(m, c.cargo, c.matricula));
        const ids = new Set(alvo.map((c) => c.id));
        const doModulo = notas.filter((n) => n.moduloId === m.id && ids.has(n.colaboradorId));
        const aprovados = new Set(doModulo.filter((n) => n.aprovado).map((n) => n.colaboradorId));
        const tentaram = new Set(doModulo.map((n) => n.colaboradorId));
        return {
          codigo: m.codigo, nome: m.nome, descricao: m.descricao, link: m.link,
          cargos: Array.isArray(m.cargos) ? m.cargos : [], notaMinima: m.notaMinima,
          ordem: m.ordem, ativo: m.ativo, seloCodigo: m.seloCodigo || null,
          excecoes: Array.isArray(m.excecoes) ? m.excecoes : [],
          prazoDias: m.prazoDias ?? null, liberadoEm: m.liberadoEm || null,
          alvo: alvo.length, aprovados: aprovados.size, tentaram: tentaram.size,
          pendentes: alvo.length - tentaram.size,
          precisaAjuste: m.nome === m.codigo,   // criado automático pela Academia
        };
      });
      // os selos disponíveis, para escolher qual o módulo concede
      let selos = [];
      try {
        selos = (await prisma.selo.findMany({ where: { ativo: true }, orderBy: { nome: 'asc' }, select: { codigo: true, nome: true } })) || [];
      } catch { selos = []; }
      const cfg = await lerConfig(prisma);
      return Response.json({
        instalado: true, ativo: cfg.ativo, modulos: resumo, selos,
        linkCurso: cfg.linkCurso, abrirDentro: cfg.abrirDentro,
        linkCursos: cfg.linkCursos, puxadoEm: cfg.puxadoEm,
      });
    }

    const mod = modulos.find((m) => m.codigo === codigo);
    if (!mod) return Response.json({ erro: 'Módulo não encontrado.' }, { status: 404 });

    const ativos = await prisma.colaborador.findMany({
      where: { ativo: true },
      select: { id: true, nome: true, loja: true, cargo: true, matricula: true },
      orderBy: { nome: 'asc' },
    });
    const alvo = ativos.filter((c) => moduloValePara(mod, c.cargo, c.matricula));
    const notas = await prisma.treinamentoNota.findMany({ where: { moduloId: mod.id } });

    // quem foi tirado na mão, com nome, para o painel não mostrar só um CPF solto
    const foraDoModulo = (Array.isArray(mod.excecoes) ? mod.excecoes : []).map((cpf) => {
      const limpo = String(cpf).replace(/\D/g, '');
      const p = ativos.find((c) => c.matricula === limpo);
      return { cpf: limpo, nome: p ? p.nome : null, loja: p ? p.loja : null, cargo: p ? p.cargo : null };
    });

    const linhas = alvo.map((c) => {
      const r = resumirTentativas(notas.filter((n) => n.colaboradorId === c.id));
      return {
        cpf: c.matricula, nome: c.nome, loja: c.loja, cargo: c.cargo || '',
        situacao: !r ? 'Pendente' : r.aprovado ? 'Aprovado' : 'Refazer',
        ultimaNota: r ? r.ultimaNota : '',
        melhorNota: r ? r.melhorNota : '',
        tentativas: r ? r.tentativas : 0,
        ultimaEm: r ? new Date(r.ultimaEm).toLocaleDateString('pt-BR') : '',
      };
    });

    if (params.get('formato') === 'csv') {
      // montarCsv recebe o cabeçalho e as linhas como listas simples
      const cabecalho = ['Colaborador', 'Casa', 'Função', 'Situação', 'Última nota', 'Melhor nota', 'Tentativas', 'Última em'];
      const csv = montarCsv(
        cabecalho,
        linhas.map((l) => [l.nome, l.loja, l.cargo, l.situacao, l.ultimaNota, l.melhorNota, l.tentativas, l.ultimaEm])
      );
      return new Response(csv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="academia-${mod.codigo}.csv"`,
        },
      });
    }

    return Response.json({ instalado: true, modulo: { codigo: mod.codigo, nome: mod.nome }, linhas, foraDoModulo });
  } catch (err) {
    console.error('Erro no painel de treinamentos:', err && err.code);
    return Response.json({ instalado: false, modulos: [] });
  }
}

// Ajusta um módulo (nome, funções que precisam fazer, link, nota de corte).
async function PATCH(req) {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  if (!temTabelas(prisma)) return Response.json({ erro: 'Treinamentos não instalados.' }, { status: 503 });

  const { codigo, nome, descricao, link, cargos, notaMinima, ordem, ativo, seloCodigo, excecoes, prazoDias } = await req.json();
  if (!codigo) return Response.json({ erro: 'Faltou o código do módulo.' }, { status: 400 });

  const dados = {};
  if (typeof nome === 'string' && nome.trim()) dados.nome = nome.trim();
  if (typeof descricao === 'string') dados.descricao = descricao.trim() || null;
  if (typeof link === 'string') dados.link = /^https?:\/\//.test(link.trim()) ? link.trim() : null;
  if (Array.isArray(cargos)) dados.cargos = cargos.map((c) => String(c).trim()).filter(Boolean);
  if (notaMinima === null || notaMinima === '') dados.notaMinima = null;
  else if (Number.isFinite(Number(notaMinima))) dados.notaMinima = Number(notaMinima);
  if (Number.isFinite(Number(ordem))) dados.ordem = Number(ordem);
  if (typeof ativo === 'boolean') {
    dados.ativo = ativo;
    // marca quando o módulo foi ligado: é daqui que conta o prazo de cada pessoa
    const atual = await prisma.treinamentoModulo.findUnique({ where: { codigo }, select: { liberadoEm: true } });
    if (ativo && atual && !atual.liberadoEm) dados.liberadoEm = new Date();
  }
  if (prazoDias !== undefined) {
    dados.prazoDias = Number.isFinite(Number(prazoDias)) && String(prazoDias) !== '' ? Number(prazoDias) : null;
  }
  if (seloCodigo !== undefined) dados.seloCodigo = seloCodigo ? String(seloCodigo).trim() : null;
  if (excecoes !== undefined) {
    // só CPF completo entra; o resto é descartado em silêncio para não travar o salvamento
    dados.excecoes = (Array.isArray(excecoes) ? excecoes : String(excecoes || '').split(/[\s,;]+/))
      .map((c) => String(c).replace(/\D/g, ''))
      .filter((c) => c.length === 11);
  }

  const r = await prisma.treinamentoModulo.update({ where: { codigo }, data: dados });
  return Response.json({ ok: true, codigo: r.codigo });
}

// Liga ou desliga a Academia para os colaboradores.
async function POST(req) {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  if (!temTabelas(prisma)) return Response.json({ erro: 'Academia não instalada.' }, { status: 503 });
  const corpo = await req.json();

  // Confere se a integração está de pé, sem nunca mostrar o valor de nenhuma chave.
  if (corpo.acao === 'diagnostico') {
    const { gerarCracha, lerCracha } = require('../../../lib/academiaToken');
    const temAcademia = !!process.env.ACADEMIA_API_KEY;
    const temPrincipal = !!process.env.INTEGRACAO_API_KEY;

    // gera um crachá de mentira e tenta ler de volta: prova que o ciclo inteiro funciona
    let crachaOk = false;
    try {
      const teste = gerarCracha('00000000000');
      crachaOk = !!teste && lerCracha(teste).cpf === '00000000000';
    } catch { crachaOk = false; }

    const cfg = await lerConfig(prisma);
    return Response.json({
      ok: true,
      chaveAcademia: temAcademia,
      chavePrincipal: temPrincipal,
      crachaOk,
      temLink: !!cfg.linkCurso,
      liberada: cfg.ativo,
    });
  }

  // Tira (ou devolve) uma pessoa de um módulo. É mais seguro que mandar a lista inteira:
  // duas pessoas mexendo ao mesmo tempo não apagam o trabalho uma da outra.
  if (corpo.acao === 'tirar' || corpo.acao === 'devolver') {
    const cod = String(corpo.codigo || '').trim();
    const cpf = String(corpo.cpf || '').replace(/\D/g, '');
    if (!cod || cpf.length !== 11) return Response.json({ erro: 'Faltou o módulo ou o CPF.' }, { status: 400 });

    const mod = await prisma.treinamentoModulo.findUnique({ where: { codigo: cod }, select: { excecoes: true } });
    if (!mod) return Response.json({ erro: 'Módulo não encontrado.' }, { status: 404 });

    const atuais = (Array.isArray(mod.excecoes) ? mod.excecoes : []).map((c) => String(c).replace(/\D/g, ''));
    const novas = corpo.acao === 'tirar'
      ? [...new Set([...atuais, cpf])]
      : atuais.filter((c) => c !== cpf);

    await prisma.treinamentoModulo.update({ where: { codigo: cod }, data: { excecoes: novas } });
    return Response.json({ ok: true, excecoes: novas });
  }

  if (corpo.acao === 'puxar') {
    const r = await puxarCursos(prisma);
    if (!r.ok) return Response.json({ erro: r.erro }, { status: 400 });
    return Response.json(r);
  }

  if (corpo.acao === 'curso') {
    const r = await definirCurso(prisma, corpo);
    if (!r.ok) return Response.json({ erro: r.erro }, { status: 400 });
    return Response.json({ ok: true, linkCurso: r.linkCurso, abrirDentro: r.abrirDentro });
  }

  if (corpo.acao === 'criar') {
    const r = await criarModulo(prisma, corpo);
    if (!r.ok) return Response.json({ erro: r.erro }, { status: 400 });
    return Response.json({ ok: true, codigo: r.codigo });
  }

  const r = await definirAtiva(prisma, !!corpo.ativo);
  if (!r.ok) return Response.json({ erro: r.erro }, { status: 400 });
  return Response.json({ ok: true, ativo: r.ativo });
}

module.exports = { GET, PATCH, POST };
