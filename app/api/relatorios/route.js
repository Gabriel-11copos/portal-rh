const { getSessaoRH } = require('../../../lib/auth');
const { RELATORIOS, gerar, paraCsv } = require('../../../lib/relatorios');

// GET /api/relatorios            -> lista os relatórios disponíveis
// GET /api/relatorios?rel=chave  -> gera o relatório (dados)
// GET /api/relatorios?rel=chave&formato=csv -> baixa a planilha
async function GET(req) {
  const sessao = getSessaoRH();
  if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });

  const url = new URL(req.url);
  const rel = url.searchParams.get('rel');
  if (!rel) {
    return Response.json({ relatorios: Object.entries(RELATORIOS).map(([chave, r]) => ({ chave, nome: r.nome })) });
  }
  try {
    const dados = await gerar(rel);
    if (!dados) return Response.json({ erro: 'Relatório não encontrado.' }, { status: 404 });
    if (url.searchParams.get('formato') === 'csv') {
      return new Response(paraCsv(dados), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="relatorio-${rel}.csv"` } });
    }
    return Response.json(dados);
  } catch (err) {
    console.error('Erro ao gerar relatório:', err && err.message);
    return Response.json({ erro: 'Não foi possível gerar o relatório agora.' }, { status: 500 });
  }
}

module.exports = { GET };
