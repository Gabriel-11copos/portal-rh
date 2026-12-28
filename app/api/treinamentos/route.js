const { prisma } = require('../../../lib/db');
const { getSessaoColaborador } = require('../../../lib/auth');
const { trilhaDoColaborador } = require('../../../lib/treinamentos');

// A trilha da Academia do colaborador que está logado.
async function GET() {
  try {
    const sessao = getSessaoColaborador();
    if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });

    const colaborador = await prisma.colaborador.findUnique({ where: { id: sessao.id } });
    if (!colaborador) return Response.json({ erro: 'Colaborador não encontrado.' }, { status: 404 });

    const trilha = await trilhaDoColaborador(prisma, colaborador, { exigirAtiva: true });
    return Response.json({ cargo: colaborador.cargo, ...trilha });
  } catch (err) {
    console.error('Erro ao montar a trilha de treinamentos:', err && err.code);
    return Response.json({ instalado: false, ativo: false, itens: [] });
  }
}

module.exports = { GET };
