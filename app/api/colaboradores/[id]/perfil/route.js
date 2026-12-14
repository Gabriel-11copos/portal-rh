const { prisma } = require('../../../../../lib/db');
const { getSessaoRH } = require('../../../../../lib/auth');

// Perfil completo do colaborador para o GGC: dados, foto, contato, selos, moedas, acessos, histórico.
async function GET(req, { params }) {
  const sessao = getSessaoRH();
  if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  const { id } = params;

  const c = await prisma.colaborador.findUnique({ where: { id } });
  if (!c) return Response.json({ erro: 'Colaborador não encontrado.' }, { status: 404 });

  const [contato, selosConcedidos, selosDef, historico, saldoMoedas, solicitacoes, documentos] = await Promise.all([
    prisma.contatoColaborador.findUnique({ where: { colaboradorId: id } }).catch(() => null),
    prisma.seloConcedido.findMany({ where: { colaboradorId: id }, orderBy: { data: 'desc' } }),
    prisma.selo.findMany(),
    prisma.historicoColaborador.findMany({ where: { colaboradorId: id }, orderBy: { data: 'desc' }, take: 20 }),
    prisma.moedaLancamento.aggregate({ where: { colaboradorId: id }, _sum: { valor: true } }).catch(() => ({ _sum: { valor: null } })),
    prisma.solicitacao.count({ where: { colaboradorId: id } }).catch(() => 0),
    prisma.documento.count({ where: { colaboradorId: id } }).catch(() => 0),
  ]);

  const mapaSelo = new Map(selosDef.map((s) => [s.id, s]));
  const selos = selosConcedidos.map((g) => {
    const def = mapaSelo.get(g.seloId);
    return { id: g.id, nome: def?.nome || 'Selo', emoji: def?.icone || '🏅', data: g.data, periodoRef: g.periodoRef, mensagem: g.mensagem };
  });

  const { senhaHash, driveFolderId, ...dados } = c;
  return Response.json({
    colaborador: dados,
    contato: contato ? { telefone: contato.telefone, confirmado: !!contato.confirmadoEm, whatsappAtivo: contato.whatsappAtivo } : null,
    selos,
    moedas: saldoMoedas?._sum?.valor ?? 0,
    acessos: { ultimoAcesso: c.ultimoAcesso, total: c.totalAcessos || 0 },
    resumo: { solicitacoes, documentos },
    historico,
  });
}

module.exports = { GET };
