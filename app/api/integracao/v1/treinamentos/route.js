const { prisma } = require('../../../../../lib/db');
const { checarChaveAcademia } = require('../../../../../lib/integracao');
const { registrarNota, historicoPorCpf } = require('../../../../../lib/treinamentos');

// Academia Brewteco -> Portal do Colaborador: registra a nota de um módulo.
// A pessoa é identificada pelo CPF, que é a chave usada entre todos os nossos sistemas.
//
//   POST /api/integracao/v1/treinamentos
//   Authorization: Bearer <INTEGRACAO_API_KEY>
//   { "cpf": "12345678900", "modulo": "NIX", "nota": 8.5,
//     "maximo": 10, "aprovado": true, "tentativa": 1, "realizadoEm": "2026-12-28T14:00:00Z" }
async function POST(req) {
  const barrado = checarChaveAcademia(req);
  if (barrado) return barrado;

  let corpo;
  try { corpo = await req.json(); } catch { return Response.json({ erro: 'Corpo inválido.' }, { status: 400 }); }

  const r = await registrarNota(prisma, {
    cpf: corpo.cpf,
    nomeModulo: corpo.nomeModulo,
    cargos: corpo.cargos,
    modulo: corpo.modulo,
    nota: corpo.nota,
    maximo: corpo.maximo,
    aprovado: corpo.aprovado,
    tentativa: corpo.tentativa,
    realizadoEm: corpo.realizadoEm,
    origem: corpo.origem || 'academia',
  });
  if (!r.ok) return Response.json({ erro: r.erro }, { status: 400 });
  return Response.json(r);
}

// Portal do Gestor -> Portal do Colaborador: o que esta pessoa já fez na Academia.
// É o que aparece dentro do cadastro dela no Gestor.
//
//   GET /api/integracao/v1/treinamentos?cpf=12345678900
async function GET(req) {
  const barrado = checarChaveAcademia(req);
  if (barrado) return barrado;

  const cpf = new URL(req.url).searchParams.get('cpf');
  if (!cpf) return Response.json({ erro: 'Informe o cpf.' }, { status: 400 });

  const r = await historicoPorCpf(prisma, cpf);
  if (!r.ok) return Response.json({ erro: r.erro }, { status: 404 });
  return Response.json(r);
}

module.exports = { POST, GET };
