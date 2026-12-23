// Leitor do "Relatório de Gorjetas" em PDF.
//
// Transforma o PDF no MESMO formato que a planilha já entregava (linhas + totais),
// para que o resto da publicação continue igual. Também extrai o detalhe dia a dia
// das penalidades, que a planilha não tinha.
//
// De onde vem cada coisa:
//   seção 7 (Gorjetas Após Retenções Legais) -> os valores de cada colaborador
//   seção 5 (Atrasos e Faltas Injustificadas) -> o dia e o valor de cada penalidade
//   seção 2 (Painel Consolidado)              -> horário previsto x batido (opcional)
//
// A seção 2 é a mais frágil do PDF (cada célula vem numa linha). Por isso ela é só
// um enriquecimento: se falhar, o dia e o valor continuam vindo da seção 5.
//
// Todos os valores em dinheiro são inteiros em CENTAVOS.

// Importa direto do arquivo interno (não a raiz do pacote) — a raiz do pdf-parse
// tem um "autoteste" que dispara sozinho no build do Vercel e quebra tudo.
const pdfParse = require('pdf-parse/lib/pdf-parse.js');

const RE_CPF = /\b\d{11}\b/;
// um "valor" da tabela: R$ 1.234,56 (com + ou - opcional), um traço, ou um inteiro solto
const RE_TOKEN = /\+?R\$\s*-?[\d.]+,\d{2}|—|\b\d+\b/g;

function centavos(tok) {
  if (!tok || tok === '—') return 0;
  const negativo = /-/.test(tok);
  const limpo = tok.replace(/[^\d,]/g, '').replace(/\./g, '').replace(',', '.');
  const v = Math.round(Number(limpo) * 100);
  if (!Number.isFinite(v)) return null;
  return negativo ? -v : v;
}

function qtd(tok) {
  if (!tok || tok === '—') return 0;
  const n = parseInt(String(tok).replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : 0;
}

// O período pode cruzar o ano (ex.: 26/12 a 25/01), então o mês decide o ano.
function dataISO(ddmm, ctx) {
  const [dd, mm] = ddmm.split('/').map((x) => parseInt(x, 10));
  const ano = mm >= ctx.mesInicio ? ctx.anoInicio : ctx.anoFim;
  return `${ano}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}

// Extrai o texto de cada página agrupando por linha (mesma técnica usada nos holerites).
async function extrairTextoPorPagina(bufferPdf) {
  const paginas = [];
  await pdfParse(bufferPdf, {
    pagerender: (pageData) =>
      pageData.getTextContent().then((tc) => {
        let linhaAtualY = null;
        let linhas = [];
        let linhaAtual = [];
        for (const item of tc.items) {
          const y = Math.round(item.transform[5]);
          if (linhaAtualY === null || Math.abs(y - linhaAtualY) > 2) {
            if (linhaAtual.length) linhas.push(linhaAtual.join(' '));
            linhaAtual = [];
            linhaAtualY = y;
          }
          linhaAtual.push(item.str);
        }
        if (linhaAtual.length) linhas.push(linhaAtual.join(' '));
        const texto = linhas.join('\n');
        paginas.push(texto);
        return texto;
      }),
  });
  return paginas;
}

// ---------- cabeçalho: unidade e período ----------
function lerCabecalho(paginas) {
  const texto = paginas.join('\n');
  const mPer = texto.match(/Período de apuração:\s*(\d{2}\/\d{2}\/\d{4})\s*a\s*(\d{2}\/\d{2}\/\d{4})/);
  const linhas = paginas[0].split('\n').map((l) => l.trim()).filter(Boolean);
  const unidade = linhas[0] || null;
  if (!mPer) return { unidade, periodoInicio: null, periodoFim: null };
  const paraISO = (s) => { const [d, m, a] = s.split('/'); return `${a}-${m}-${d}`; };
  return { unidade, periodoInicio: paraISO(mPer[1]), periodoFim: paraISO(mPer[2]) };
}

// Uma seção pode ocupar VÁRIAS páginas: só a primeira tem o título, as seguintes
// trazem apenas a continuação da tabela. Pega da página do título até começar outra seção.
function paginasDaSecao(paginas, regexTitulo) {
  const inicio = paginas.findIndex((p) => regexTitulo.test(p));
  if (inicio < 0) return [];
  const doSetor = [paginas[inicio]];
  for (let i = inicio + 1; i < paginas.length; i++) {
    // uma linha do tipo "8. Regras do Sistema" marca o começo de outra seção
    const outraSecao = /^\s*\d+\.\s+[A-ZÀ-ÚÇ]/m.test(paginas[i]) && !regexTitulo.test(paginas[i]);
    if (outraSecao) break;
    doSetor.push(paginas[i]);
  }
  return doSetor;
}

// ---------- seção 7: os valores de cada colaborador ----------
function lerSecao7(paginas) {
  const doSetor = paginasDaSecao(paginas, /7\.\s*Gorjetas Após Retenções Legais/);
  if (doSetor.length === 0) return { linhas: [], totais: null, erro: 'Não achei a seção "7. Gorjetas Após Retenções Legais" no PDF.' };

  const linhas = [];
  let totais = null;
  const vistos = new Set();

  for (const bruta of doSetor.join('\n').split('\n')) {
    const linha = bruta.trim();
    if (!linha || linha.startsWith('*')) continue;

    const ehTotal = /^Total\b/.test(linha);
    const mCpf = linha.match(RE_CPF);
    if (!ehTotal && !mCpf) continue;

    const resto = ehTotal ? linha.replace(/^Total\b/, '') : linha.slice(mCpf.index + 11);
    const toks = resto.match(RE_TOKEN) || [];
    if (toks.length < 11) continue;
    const v = toks.slice(-11); // os 11 últimos são sempre as colunas numéricas

    const registro = {
      atrasosQtd: qtd(v[0]),
      faltasQtd: qtd(v[1]),
      apuracao: centavos(v[2]),
      valorAtrasos: centavos(v[3]),
      valorFaltas: centavos(v[4]),
      redistribuicao: centavos(v[5]),
      brutaFinal: centavos(v[6]),
      devolucao: centavos(v[7]),
      valorFinal: centavos(v[8]),
      retencao: centavos(v[9]),
      liquida: centavos(v[10]),
    };

    if (ehTotal) { totais = registro; continue; }

    registro.cpf = mCpf[0];
    if (vistos.has(registro.cpf)) continue;   // a mesma pessoa nunca entra duas vezes
    vistos.add(registro.cpf);
    registro.nome = linha.slice(0, mCpf.index).trim();
    registro.cargo = resto.slice(0, resto.indexOf(v[0])).trim() || null;
    linhas.push(registro);
  }
  return { linhas, totais, erro: null };
}

// ---------- seção 5: dia e valor de cada penalidade ----------
function lerSecao5(paginas, ctx) {
  const porCpf = new Map();
  const paginasSecao = paginas.filter(
    (p) => /5\.\s*Atrasos e Faltas Injustificadas/.test(p) || /^Colaboradores \d+ a \d+ de \d+/m.test(p)
  );

  for (const pagina of paginasSecao) {
    const linhas = pagina.split('\n').map((l) => l.trim());
    // Os CPFs do cabeçalho, na ordem, dizem a ordem das colunas.
    const ordem = [];
    let fimCabecalho = -1;
    for (let i = 0; i < linhas.length; i++) {
      if (/^Atraso Falta Inj\./.test(linhas[i])) { fimCabecalho = i; break; }
      if (/^\d{11}$/.test(linhas[i])) ordem.push(linhas[i]);
    }
    if (fimCabecalho < 0 || ordem.length === 0) continue;

    for (let i = fimCabecalho + 1; i < linhas.length; i++) {
      const linha = linhas[i];
      if (/^Total/.test(linha)) continue;
      const mData = linha.match(/^(\d{2}\/\d{2})\s+\S+\s*(.*)$/);
      if (!mData) continue;
      const toks = mData[2].match(RE_TOKEN) || [];
      if (toks.length < ordem.length * 2) continue; // linha incompleta: ignora
      const data = dataISO(mData[1], ctx);
      for (let c = 0; c < ordem.length; c++) {
        const atraso = centavos(toks[c * 2]) || 0;
        const falta = centavos(toks[c * 2 + 1]) || 0;
        if (!atraso && !falta) continue;
        if (!porCpf.has(ordem[c])) porCpf.set(ordem[c], []);
        porCpf.get(ordem[c]).push({ data, atraso, falta });
      }
    }
  }
  return porCpf;
}

// ---------- seção 2: horário previsto x batido (enriquecimento) ----------
function lerSecao2(paginas, ctx) {
  const porCpf = new Map();
  let datas = null;
  for (const pagina of paginas) {
    const linhas = pagina.split('\n').map((l) => l.trim());
    const iCab = linhas.findIndex((l) => /^Colaborador\s+\d{2}\/\d{2}/.test(l));
    if (iCab >= 0) {
      const achadas = linhas[iCab].match(/\d{2}\/\d{2}/g);
      if (achadas && achadas.length) datas = achadas;
    }
    if (!datas) continue;

    for (let i = 0; i < linhas.length; i++) {
      if (!/^\d{11}$/.test(linhas[i])) continue;
      const cpf = linhas[i];
      const celulas = [];
      // depois do CPF vem o cargo e então as células (2 por dia: previsto e batido)
      for (let j = i + 2; j < linhas.length && celulas.length < datas.length * 2; j++) {
        if (/^\d{11}$/.test(linhas[j])) break; // começou outro colaborador
        if (linhas[j]) celulas.push(linhas[j]);
      }
      if (celulas.length < datas.length * 2) continue; // linha compactada: ignora
      const dias = {};
      for (let d = 0; d < datas.length; d++) {
        dias[dataISO(datas[d], ctx)] = { previsto: celulas[d * 2], realizado: celulas[d * 2 + 1] };
      }
      porCpf.set(cpf, dias);
    }
  }
  return porCpf;
}

// Junta tudo. Recebe as páginas já em texto.
function lerRelatorioGorjetas(paginas) {
  if (!Array.isArray(paginas) || paginas.length === 0) {
    return { erro: 'Não consegui ler o texto do PDF.' };
  }
  const cab = lerCabecalho(paginas);
  if (!cab.periodoInicio) {
    return { erro: 'Não achei o "Período de apuração" no PDF. Confira se é o relatório de gorjetas completo.' };
  }
  const ctx = {
    anoInicio: Number(cab.periodoInicio.slice(0, 4)),
    anoFim: Number(cab.periodoFim.slice(0, 4)),
    mesInicio: Number(cab.periodoInicio.slice(5, 7)),
  };

  const s7 = lerSecao7(paginas);
  if (s7.erro) return { erro: s7.erro };
  if (s7.linhas.length === 0) return { erro: 'A seção 7 do PDF não trouxe nenhum colaborador.' };

  let s5 = new Map();
  let s2 = new Map();
  // o detalhe é opcional: se der qualquer problema, os valores principais continuam valendo
  try { s5 = lerSecao5(paginas, ctx); } catch (e) { s5 = new Map(); }
  try { s2 = lerSecao2(paginas, ctx); } catch (e) { s2 = new Map(); }

  const linhas = s7.linhas.map((l) => {
    const dias = s5.get(l.cpf) || [];
    const horarios = s2.get(l.cpf) || {};
    return {
      ...l,
      penalidades: dias.map((d) => ({
        data: d.data,
        atraso: d.atraso,
        falta: d.falta,
        previsto: horarios[d.data] ? horarios[d.data].previsto : null,
        realizado: horarios[d.data] ? horarios[d.data].realizado : null,
      })),
    };
  });

  return {
    erro: null,
    unidade: cab.unidade,
    periodoInicio: cab.periodoInicio,
    periodoFim: cab.periodoFim,
    linhas,
    totais: s7.totais,
  };
}

async function lerPdfDeGorjetas(bufferPdf) {
  const paginas = await extrairTextoPorPagina(bufferPdf);
  return lerRelatorioGorjetas(paginas);
}

module.exports = { lerPdfDeGorjetas, lerRelatorioGorjetas, extrairTextoPorPagina };
