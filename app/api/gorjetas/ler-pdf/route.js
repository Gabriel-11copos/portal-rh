import { getSessaoRH } from '../../../../lib/auth';
import { lerPdfDeGorjetas } from '../../../../lib/gorjetasPdf';
import { baixarArquivo } from '../../../../lib/drive';

// Tempo máximo: ler um relatório grande (28 páginas) leva alguns segundos.
export const maxDuration = 60;

// Lê o Relatório de Gorjetas em PDF e devolve as linhas no mesmo formato que a
// planilha entregava. Não grava nada: quem publica continua sendo o /api/gorjetas/publicar.
//
// Aceita o arquivo de dois jeitos:
//   1) { fileId } em JSON  -> o navegador já subiu direto para o Drive (serve para qualquer tamanho)
//   2) o arquivo em FormData -> caminho simples, mas a Vercel corta acima de ~4,5 MB
async function POST(req) {
  try {
    const sessao = getSessaoRH();
    if (!sessao) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });

    const tipo = req.headers.get('content-type') || '';
    let buffer = null;

    if (tipo.includes('application/json')) {
      const corpo = await req.json().catch(() => null);
      const fileId = corpo && typeof corpo.fileId === 'string' ? corpo.fileId.trim() : '';
      if (!fileId) return Response.json({ erro: 'Faltou o arquivo.' }, { status: 400 });
      buffer = await baixarArquivo(fileId);
    } else {
      const form = await req.formData();
      const arquivo = form.get('arquivo');
      if (!arquivo || typeof arquivo.arrayBuffer !== 'function') {
        return Response.json({ erro: 'Envie o arquivo PDF.' }, { status: 400 });
      }
      buffer = Buffer.from(await arquivo.arrayBuffer());
    }

    if (!buffer || buffer.length === 0) return Response.json({ erro: 'O arquivo chegou vazio.' }, { status: 400 });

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

export { POST };
