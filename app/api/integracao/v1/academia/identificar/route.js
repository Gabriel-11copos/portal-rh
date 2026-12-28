const { prisma } = require('../../../../../../lib/db');
const { checarChaveAcademia } = require('../../../../../../lib/integracao');
const { lerCracha } = require('../../../../../../lib/academiaToken');

// A Academia recebe o colaborador com um crachá na URL (?cracha=...) e pergunta aqui de quem é.
// Assim ninguém precisa digitar CPF de novo, e o CPF não trafega na barra de endereço.
//
//   POST /api/integracao/v1/academia/identificar
//   Authorization: Bearer <chave de integração>
//   { "cracha": "..." }
//
// Resposta: { ok: true, cpf, nome, nomeExibicao, cargo, loja }
async function POST(req) {
  const barrado = checarChaveAcademia(req);
  if (barrado) return barrado;

  let corpo;
  try { corpo = await req.json(); } catch { return Response.json({ erro: 'Corpo inválido.' }, { status: 400 }); }

  const lido = lerCracha(corpo.cracha);
  if (!lido.ok) return Response.json({ erro: lido.erro }, { status: 401 });

  const c = await prisma.colaborador.findUnique({
    where: { matricula: lido.cpf },
    select: { nome: true, nomeSocial: true, cargo: true, loja: true, ativo: true, matricula: true },
  });

  if (!c) return Response.json({ erro: 'CPF não encontrado no portal.' }, { status: 404 });
  if (!c.ativo) return Response.json({ erro: 'Colaborador inativo no portal.' }, { status: 403 });

  return Response.json({
    ok: true,
    cpf: c.matricula,
    nome: c.nome,
    nomeExibicao: c.nomeSocial || c.nome,
    cargo: c.cargo || null,
    loja: c.loja || null,
  });
}

module.exports = { POST };
