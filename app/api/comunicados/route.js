const { prisma } = require('../../../lib/db');
const { getSessaoRH, getSessaoColaborador } = require('../../../lib/auth');
const { modoDeAcesso } = require('../../../lib/contexto');
const { criarComunicados, limparCampos, temTabelaAgendados } = require('../../../lib/comunicados');

async function POST(req) {
  const sessao = getSessaoRH();
  if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });

  const corpo = await req.json();
  const { colaboradorIds, anexos, agendadoPara } = corpo;

  if (!colaboradorIds?.length) {
    return Response.json({ erro: 'Selecione pelo menos um colaborador.' }, { status: 400 });
  }

  // Agendado: guarda para publicar depois, em vez de enviar agora.
  if (agendadoPara) {
    const quando = new Date(agendadoPara);
    if (Number.isNaN(quando.getTime())) {
      return Response.json({ erro: 'A data do agendamento não é válida.' }, { status: 400 });
    }
    if (quando.getTime() <= Date.now()) {
      return Response.json({ erro: 'Escolha uma data e hora no futuro.' }, { status: 400 });
    }
    if (!temTabelaAgendados(prisma)) {
      return Response.json({ erro: 'O agendamento ainda não foi instalado (falta rodar o SQL).' }, { status: 503 });
    }
    const campos = limparCampos(corpo);
    if (!campos.assunto || !campos.texto) {
      return Response.json({ erro: 'Preencha o assunto e a mensagem.' }, { status: 400 });
    }
    const criado = await prisma.comunicadoAgendado.create({
      data: {
        ...campos,
        anexos: (anexos || []).filter((a) => a && a.link).map((a) => ({ link: a.link, nomeArquivo: a.nomeArquivo })),
        colaboradorIds,
        agendadoPara: quando,
        criadoPor: sessao.nome || sessao.email || null,
      },
    });
    return Response.json({ ok: true, agendado: true, id: criado.id, quando: quando.toISOString(), destinatarios: colaboradorIds.length });
  }

  const r = await criarComunicados(prisma, corpo);
  if (!r.ok) return Response.json({ erro: r.erro }, { status: 400 });
  return Response.json({ ok: true, enviados: r.enviados });
}

// Lista comunicados. Telas do painel (GGC): todos. Telas do colaborador: só os do colaborador logado,
// mesmo que a pessoa também tenha o login do GGC aberto no mesmo navegador.
async function GET(req) {
  const modo = modoDeAcesso(req, { rh: getSessaoRH(), colaborador: getSessaoColaborador() });

  if (modo === 'rh') {
    const comunicados = await prisma.comunicado.findMany({
      include: { colaborador: true, anexos: true },
      orderBy: { data: 'desc' },
    });
    // a senha (criptografada) do colaborador nunca sai do servidor
    return Response.json(comunicados.map((c) => {
      if (!c.colaborador) return c;
      const { senhaHash, ...colaborador } = c.colaborador;
      return { ...c, colaborador };
    }));
  }

  if (modo === 'colaborador') {
    const comunicados = await prisma.comunicado.findMany({
      where: { colaboradorId: getSessaoColaborador().id },
      include: { anexos: true },
      orderBy: { data: 'desc' },
    });
    return Response.json(comunicados);
  }

  return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
}

module.exports = { POST, GET };
