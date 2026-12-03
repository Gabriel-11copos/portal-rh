// Relatórios para o GGC. Cada função devolve { colunas, linhas } pronto para tabela e CSV.
const { prisma } = require('./db');

const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const dataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '');

// 1) Comunicados: quem recebeu, quem leu, taxa de leitura
async function relComunicados() {
  const coms = await prisma.comunicado.findMany({ include: { colaborador: { select: { nome: true, loja: true } } }, orderBy: { data: 'desc' } });
  const linhas = coms.map((c) => ({
    assunto: c.assunto || '', colaborador: c.colaborador?.nome || '', loja: c.colaborador?.loja || c.loja || '',
    enviadoEm: dataHora(c.data), leu: c.lido ? 'Sim' : 'Não', leuEm: dataHora(c.lidoEm),
  }));
  return { colunas: ['assunto', 'colaborador', 'loja', 'enviadoEm', 'leu', 'leuEm'], linhas };
}

// 2) Solicitações: por assunto, status, tempo de resposta, avaliação
async function relSolicitacoes() {
  const sols = await prisma.solicitacao.findMany({ include: { colaborador: { select: { nome: true, loja: true } }, assunto: { select: { nome: true } } }, orderBy: { dataAbertura: 'desc' } });
  const linhas = sols.map((s) => {
    const horas = s.dataEncerramento ? Math.round((new Date(s.dataEncerramento) - new Date(s.dataAbertura)) / 36e5) : null;
    return {
      numero: s.numero ?? '', assunto: s.assunto?.nome || '', colaborador: s.colaborador?.nome || '', loja: s.colaborador?.loja || '',
      status: s.status, abertaEm: dataHora(s.dataAbertura), encerradaEm: dataHora(s.dataEncerramento),
      horasAteEncerrar: horas === null ? '' : horas, avaliacao: s.avaliacaoNota ?? '',
    };
  });
  return { colunas: ['numero', 'assunto', 'colaborador', 'loja', 'status', 'abertaEm', 'encerradaEm', 'horasAteEncerrar', 'avaliacao'], linhas };
}

// 3) Resumo de solicitações por assunto (contagem e tempo médio)
async function relSolicitacoesPorAssunto() {
  const sols = await prisma.solicitacao.findMany({ include: { assunto: { select: { nome: true } } } });
  const mapa = new Map();
  for (const s of sols) {
    const nome = s.assunto?.nome || '(sem assunto)';
    const g = mapa.get(nome) || { assunto: nome, total: 0, abertas: 0, encerradas: 0, somaHoras: 0, comTempo: 0 };
    g.total++;
    if (s.status === 'encerrada' || s.dataEncerramento) { g.encerradas++; const h = (new Date(s.dataEncerramento) - new Date(s.dataAbertura)) / 36e5; if (isFinite(h)) { g.somaHoras += h; g.comTempo++; } }
    else g.abertas++;
    mapa.set(nome, g);
  }
  const linhas = [...mapa.values()].map((g) => ({ assunto: g.assunto, total: g.total, abertas: g.abertas, encerradas: g.encerradas, tempoMedioHoras: g.comTempo ? Math.round(g.somaHoras / g.comTempo) : '' })).sort((a, b) => b.total - a.total);
  return { colunas: ['assunto', 'total', 'abertas', 'encerradas', 'tempoMedioHoras'], linhas };
}

// 4) Documentos/contracheques: quem viu, quem não viu
async function relDocumentos() {
  const docs = await prisma.documento.findMany({ include: { colaborador: { select: { nome: true, loja: true } } }, orderBy: { criadoEm: 'desc' }, take: 2000 });
  const linhas = docs.map((d) => ({ tipo: d.tipo, competencia: d.competencia || '', colaborador: d.colaborador?.nome || '', loja: d.colaborador?.loja || '', enviadoEm: iso(d.criadoEm), visualizou: d.vistoColaborador ? 'Sim' : 'Não' }));
  return { colunas: ['tipo', 'competencia', 'colaborador', 'loja', 'enviadoEm', 'visualizou'], linhas };
}

// 5) Colaboradores e acessos: último acesso, total de acessos, quem nunca entrou
async function relAcessos() {
  const cols = await prisma.colaborador.findMany({ where: { ativo: true }, select: { nome: true, loja: true, cargo: true, ultimoAcesso: true, totalAcessos: true }, orderBy: { nome: 'asc' } });
  const linhas = cols.map((c) => ({ colaborador: c.nome, loja: c.loja || '', cargo: c.cargo || '', jaAcessou: c.totalAcessos > 0 ? 'Sim' : 'Não', ultimoAcesso: dataHora(c.ultimoAcesso), totalAcessos: c.totalAcessos }));
  return { colunas: ['colaborador', 'loja', 'cargo', 'jaAcessou', 'ultimoAcesso', 'totalAcessos'], linhas };
}

// 6) Atualização de dados: quem já atualizou na campanha mais recente
async function relAtualizacaoDados() {
  const campanha = await prisma.campanhaDados.findFirst({ orderBy: { criadoEm: 'desc' } });
  const ativos = await prisma.colaborador.findMany({ where: { ativo: true }, select: { id: true, nome: true, loja: true } });
  const feitos = campanha ? await prisma.atualizacaoDados.findMany({ where: { campanhaId: campanha.id }, select: { colaboradorId: true, criadoEm: true } }) : [];
  const mapa = new Map(feitos.map((f) => [f.colaboradorId, f.criadoEm]));
  const linhas = ativos.map((c) => ({ colaborador: c.nome, loja: c.loja || '', atualizou: mapa.has(c.id) ? 'Sim' : 'Não', quando: dataHora(mapa.get(c.id)) })).sort((a, b) => a.atualizou.localeCompare(b.atualizou) || a.colaborador.localeCompare(b.colaborador));
  return { colunas: ['colaborador', 'loja', 'atualizou', 'quando'], linhas };
}

const RELATORIOS = {
  comunicados: { nome: 'Comunicados (quem leu)', fn: relComunicados },
  solicitacoes: { nome: 'Solicitações (detalhado)', fn: relSolicitacoes },
  solicitacoes_assunto: { nome: 'Solicitações por assunto', fn: relSolicitacoesPorAssunto },
  documentos: { nome: 'Documentos (quem viu)', fn: relDocumentos },
  acessos: { nome: 'Acessos ao portal', fn: relAcessos },
  atualizacao_dados: { nome: 'Atualização de dados', fn: relAtualizacaoDados },
};

async function gerar(chave) {
  const r = RELATORIOS[chave];
  if (!r) return null;
  return { chave, nome: r.nome, ...(await r.fn()) };
}

function paraCsv({ colunas, linhas }) {
  const esc = (v) => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return `"${t.replace(/"/g, '""')}"`; };
  const cab = colunas.map(esc).join(';');
  const corpo = linhas.map((l) => colunas.map((c) => esc(l[c])).join(';')).join('\n');
  return '\ufeff' + cab + '\n' + corpo;   // BOM para o Excel abrir com acento certo
}

module.exports = { RELATORIOS, gerar, paraCsv };
