const { prisma } = require('../../../lib/db');
const { getSessaoRH } = require('../../../lib/auth');
const { temTabelas } = require('../../../lib/treinamentos');
const { montarRelatorio } = require('../../../lib/academiaRelatorio');

// Relatório de acompanhamento da Academia.
//
//   GET /api/academia-relatorio               -> os números, para a tela
//   GET /api/academia-relatorio?formato=xlsx  -> planilha com tudo
//   GET /api/academia-relatorio?formato=xlsx&loja=Gávea -> só uma casa

const dataBR = (d) => (d ? new Date(d).toLocaleDateString('pt-BR') : '');
const SITUACAO = { concluido: 'Concluído', refazer: 'Precisa refazer', pendente: 'Não começou' };

async function GET(req) {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  if (!temTabelas(prisma)) return Response.json({ instalado: false });

  try {
    const params = new URL(req.url).searchParams;
    const formato = params.get('formato');
    const loja = (params.get('loja') || '').trim();

    const rel = await montarRelatorio(prisma);

    // filtra por casa quando pedido, refazendo as contas só do que sobrou
    const linhas = loja ? rel.linhas.filter((l) => l.loja === loja) : rel.linhas;

    if (formato !== 'xlsx') {
      return Response.json({
        instalado: true,
        ...rel,
        // a lista completa pode ser grande: a tela usa os agrupamentos, não as linhas cruas
        linhas: undefined,
        totalLinhas: rel.linhas.length,
      });
    }

    const XLSX = require('xlsx');
    const livro = XLSX.utils.book_new();

    // Aba 1: uma linha por pessoa e treinamento — a base para filtrar
    const detalhe = linhas.map((l) => ({
      Casa: l.loja,
      Nome: l.nome,
      CPF: l.cpf,
      Função: l.cargo,
      Treinamento: l.moduloNome,
      Situação: SITUACAO[l.situacao] || l.situacao,
      Tentativas: l.tentativas,
      'Última nota': l.ultimaNota ?? '',
      'Melhor nota': l.melhorNota ?? '',
      'Prazo até': dataBR(l.venceEm),
      'Dias restantes': l.diasRestantes ?? '',
      Atrasado: l.atrasado ? 'SIM' : '',
    }));
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(detalhe), 'Detalhado');

    // Aba 2: pessoas com pendência, que é por onde a cobrança começa
    const pendentes = linhas
      .filter((l) => l.situacao !== 'concluido')
      .map((l) => ({
        Casa: l.loja,
        Nome: l.nome,
        Função: l.cargo,
        Treinamento: l.moduloNome,
        Situação: SITUACAO[l.situacao] || l.situacao,
        'Prazo até': dataBR(l.venceEm),
        'Dias restantes': l.diasRestantes ?? '',
        Atrasado: l.atrasado ? 'SIM' : '',
      }));
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(pendentes), 'A cobrar');

    // Abas de resumo
    const resumo = (lista, rotulo, campo) => lista.map((g) => ({
      [rotulo]: g[campo],
      Total: g.total,
      Concluídos: g.concluidos,
      'Precisam refazer': g.refazer,
      'Não começaram': g.pendentes,
      Atrasados: g.atrasados,
      '% concluído': g.concluidoPct,
    }));
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(resumo(rel.porCasa, 'Casa', 'loja')), 'Por casa');
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(resumo(rel.porFuncao, 'Função', 'cargo')), 'Por função');
    XLSX.utils.book_append_sheet(livro, XLSX.utils.json_to_sheet(resumo(rel.porModulo, 'Treinamento', 'modulo')), 'Por treinamento');

    const bytes = XLSX.write(livro, { type: 'buffer', bookType: 'xlsx' });
    const hoje = new Date().toISOString().slice(0, 10);
    const nome = loja ? `academia-${loja.replace(/[^\w-]+/g, '-')}-${hoje}.xlsx` : `academia-${hoje}.xlsx`;

    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${nome}"`,
      },
    });
  } catch (err) {
    console.error('Erro no relatório da Academia:', err);
    return Response.json({ erro: 'Não consegui montar o relatório.' }, { status: 500 });
  }
}

module.exports = { GET };
