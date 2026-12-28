const { prisma } = require('../../../lib/db');
const { getSessaoColaborador } = require('../../../lib/auth');
const { trilhaDoColaborador, lerConfig } = require('../../../lib/treinamentos');
const { gerarCracha } = require('../../../lib/academiaToken');

// Pendura o crachá no link, para a Academia saber quem chegou sem perguntar o CPF.
function comCracha(link, cpf) {
  if (!link) return null;
  const cracha = gerarCracha(cpf);
  if (!cracha) return link;
  try {
    const u = new URL(link);
    u.searchParams.set('cracha', cracha);
    return u.toString();
  } catch { return link; }
}

// A trilha da Academia do colaborador que está logado.
async function GET() {
  try {
    const sessao = getSessaoColaborador();
    if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });

    const colaborador = await prisma.colaborador.findUnique({ where: { id: sessao.id } });
    if (!colaborador) return Response.json({ erro: 'Colaborador não encontrado.' }, { status: 404 });

    const trilha = await trilhaDoColaborador(prisma, colaborador, { exigirAtiva: true });
    const cfg = await lerConfig(prisma);

    // os links ganham o crachá do colaborador que está logado
    const cpf = colaborador.matricula;
    const itens = (trilha.itens || []).map((i) => ({ ...i, link: comCracha(i.link, cpf) }));

    return Response.json({
      cargo: colaborador.cargo,
      ...trilha,
      itens,
      linkCurso: comCracha(cfg.linkCurso, cpf),
      abrirDentro: cfg.abrirDentro,
    });
  } catch (err) {
    console.error('Erro ao montar a trilha de treinamentos:', err && err.code);
    return Response.json({ instalado: false, ativo: false, itens: [] });
  }
}

module.exports = { GET };
