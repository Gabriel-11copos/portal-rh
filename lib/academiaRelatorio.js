const { moduloValePara, resumirTentativas } = require('./treinamentos');

// Relatório de acompanhamento da Academia.
//
// A base de tudo é uma linha por (pessoa × módulo que ela precisa fazer). Os cortes
// por casa, por função, por módulo e por pessoa são só maneiras de somar essas linhas.

const DIA = 24 * 60 * 60 * 1000;
const PRAZO_PADRAO = 30;

// Quando o módulo passou a valer PARA ESTA PESSOA.
//
// Não é a mesma data para todo mundo: quem foi admitido depois de o curso entrar no ar
// começa a contar da admissão, senão entraria na empresa já em atraso.
function passouAValer(modulo, colaborador) {
  const doModulo = modulo.liberadoEm ? new Date(modulo.liberadoEm).getTime() : null;
  const daPessoa = colaborador.dataAdmissao ? new Date(colaborador.dataAdmissao).getTime() : null;
  if (!doModulo && !daPessoa) return null;
  if (!doModulo) return daPessoa;
  if (!daPessoa) return doModulo;
  return Math.max(doModulo, daPessoa);
}

function prazoDe(modulo, colaborador, agora) {
  const inicio = passouAValer(modulo, colaborador);
  const dias = Number.isFinite(Number(modulo.prazoDias)) && modulo.prazoDias ? Number(modulo.prazoDias) : PRAZO_PADRAO;
  if (!inicio) return { vence: null, diasRestantes: null, atrasado: false };
  const vence = inicio + dias * DIA;
  return {
    vence: new Date(vence),
    diasRestantes: Math.ceil((vence - agora) / DIA),
    atrasado: vence < agora,
  };
}

// Monta a base: uma linha por pessoa e módulo.
async function montarLinhas(prisma, { agora = Date.now() } = {}) {
  const [pessoas, modulos] = await Promise.all([
    prisma.colaborador.findMany({
      where: { ativo: true },
      select: { id: true, nome: true, nomeSocial: true, matricula: true, cargo: true, loja: true, dataAdmissao: true },
      orderBy: [{ loja: 'asc' }, { nome: 'asc' }],
    }),
    prisma.treinamentoModulo.findMany({ where: { ativo: true }, orderBy: [{ ordem: 'asc' }, { nome: 'asc' }] }),
  ]);

  if (modulos.length === 0) return { linhas: [], pessoas, modulos };

  const notas = await prisma.treinamentoNota.findMany({
    where: { moduloId: { in: modulos.map((m) => m.id) } },
  });

  // agrupa as notas uma vez só, para não varrer a lista inteira por pessoa
  const porChave = new Map();
  for (const n of notas) {
    const k = `${n.colaboradorId}|${n.moduloId}`;
    if (!porChave.has(k)) porChave.set(k, []);
    porChave.get(k).push(n);
  }

  const linhas = [];
  for (const p of pessoas) {
    for (const m of modulos) {
      if (!moduloValePara(m, p.cargo, p.matricula)) continue;

      const minhas = porChave.get(`${p.id}|${m.id}`) || [];
      const resumo = resumirTentativas(minhas) || {};   // devolve null quando a pessoa nunca fez
      const prazo = prazoDe(m, p, agora);

      const situacao = resumo.aprovado ? 'concluido' : (minhas.length ? 'refazer' : 'pendente');

      linhas.push({
        colaboradorId: p.id,
        cpf: p.matricula,
        nome: p.nome,
        nomeExibicao: p.nomeSocial || p.nome,
        cargo: p.cargo || '',
        loja: p.loja || '',
        moduloCodigo: m.codigo,
        moduloNome: m.nome,
        situacao,
        tentativas: minhas.length,
        ultimaNota: resumo.ultimaNota ?? null,
        melhorNota: resumo.melhorNota ?? null,
        ultimaEm: resumo.ultimaEm || null,
        venceEm: prazo.vence,
        diasRestantes: prazo.diasRestantes,
        // quem já concluiu não está atrasado, mesmo tendo passado da data
        atrasado: situacao !== 'concluido' && prazo.atrasado,
      });
    }
  }

  return { linhas, pessoas, modulos };
}

const vazio = () => ({ total: 0, concluidos: 0, refazer: 0, pendentes: 0, atrasados: 0 });

function somar(acc, l) {
  acc.total++;
  if (l.situacao === 'concluido') acc.concluidos++;
  else if (l.situacao === 'refazer') acc.refazer++;
  else acc.pendentes++;
  if (l.atrasado) acc.atrasados++;
  return acc;
}

const porcento = (parte, todo) => (todo ? Math.round((parte / todo) * 100) : 0);

// Agrupa as linhas por um campo qualquer (loja, cargo, módulo...).
function agrupar(linhas, campo, rotulo) {
  const mapa = new Map();
  for (const l of linhas) {
    const chave = l[campo] || '(sem informação)';
    if (!mapa.has(chave)) mapa.set(chave, { [rotulo]: chave, ...vazio() });
    somar(mapa.get(chave), l);
  }
  return [...mapa.values()]
    .map((g) => ({ ...g, concluidoPct: porcento(g.concluidos, g.total) }))
    .sort((a, b) => b.atrasados - a.atrasados || a.concluidoPct - b.concluidoPct);
}

// Por pessoa: uma linha por colaborador, somando os módulos dele.
function agruparPorPessoa(linhas) {
  const mapa = new Map();
  for (const l of linhas) {
    if (!mapa.has(l.cpf)) {
      mapa.set(l.cpf, {
        cpf: l.cpf, nome: l.nome, cargo: l.cargo, loja: l.loja,
        ...vazio(), faltando: [],
      });
    }
    const p = mapa.get(l.cpf);
    somar(p, l);
    if (l.situacao !== 'concluido') p.faltando.push(l.moduloNome);
  }
  return [...mapa.values()]
    .map((p) => ({ ...p, concluidoPct: porcento(p.concluidos, p.total) }))
    .sort((a, b) => b.atrasados - a.atrasados || b.pendentes - a.pendentes || a.nome.localeCompare(b.nome, 'pt-BR'));
}

async function montarRelatorio(prisma, opcoes = {}) {
  const { linhas, modulos } = await montarLinhas(prisma, opcoes);

  const geral = linhas.reduce(somar, vazio());

  return {
    geradoEm: new Date(),
    temModulos: modulos.length > 0,
    geral: { ...geral, concluidoPct: porcento(geral.concluidos, geral.total) },
    porCasa: agrupar(linhas, 'loja', 'loja'),
    porFuncao: agrupar(linhas, 'cargo', 'cargo'),
    porModulo: agrupar(linhas, 'moduloNome', 'modulo'),
    porPessoa: agruparPorPessoa(linhas),
    linhas,
  };
}

module.exports = { montarRelatorio, montarLinhas, prazoDe, passouAValer, PRAZO_PADRAO };
