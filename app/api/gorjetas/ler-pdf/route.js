const { getSessaoRH } = require('../../../../lib/auth');
const { lerPdfDeGorjetas } = require('../../../../lib/gorjetasPdf');

// Recebe o Relatório de Gorjetas em PDF e devolve as linhas já lidas, no mesmo
// formato que a planilha entregava. Não grava nada: quem publica continua sendo
// o /api/gorjetas/publicar, depois da conferência na tela.
async function POST(req) {
  try {
    const sessao = getSessaoRH();
    if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });

    const form = await req.formData();
    const arquivo = form.get('arquivo');
    if (!arquivo || typeof arquivo.arrayBuffer !== 'function') {
      return Response.json({ erro: 'Envie o arquivo PDF.' }, { status: 400 });
    }

    const buffer = Buffer.from(await arquivo.arrayBuffer());
    if (buffer.length === 0) return Response.json({ erro: 'O arquivo chegou vazio.' }, { status: 400 });

    const lido = await lerPdfDeGorjetas(buffer);
    if (lido.erro) return Response.json({ erro: lido.erro }, { status: 400 });

    const comDetalhe = lido.linhas.filter((l) => l.penalidades && l.penalidades.length > 0).length;
    return Response.json({
      ok: true,
      unidade: lido.unidade,
      periodoInicio: lido.periodoInicio,
      periodoFim: lido.periodoFim,
      linhas: lido.linhas,
      totais: lido.totais,
      comDetalhe,
    });
  } catch (err) {
    console.error('Erro ao ler o PDF de gorjetas:', err);
    return Response.json({ erro: `Não consegui ler o PDF: ${err.message || 'erro desconhecido'}` }, { status: 500 });
  }
}

module.exports = { POST };
