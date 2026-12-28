const { prisma } = require('../../../../../lib/db');
const { checarChaveAcademia } = require('../../../../../lib/integracao');

// A base de gente, para a Academia (ou outro sistema) criar os acessos sem planilha.
//
// Nunca sai senha daqui: o portal guarda só o hash, que não volta a ser senha.
// Quem precisar de login próprio cria a senha do seu lado.
//
//   GET /api/integracao/v1/colaboradores
//   GET /api/integracao/v1/colaboradores?loja=Gávea
//   GET /api/integracao/v1/colaboradores?incluirInativos=1
//
// Cabeçalho: Authorization: Bearer <chave de integração>

async function GET(req) {
  const barrado = checarChaveAcademia(req);
  if (barrado) return barrado;

  const url = new URL(req.url);
  const loja = (url.searchParams.get('loja') || '').trim();
  const incluirInativos = url.searchParams.get('incluirInativos') === '1';

  const where = {};
  if (!incluirInativos) where.ativo = true;
  if (loja) where.loja = { contains: loja, mode: 'insensitive' };

  const lista = await prisma.colaborador.findMany({
    where,
    orderBy: [{ loja: 'asc' }, { nome: 'asc' }],
    select: {
      matricula: true,   // é o CPF, só dígitos — a chave que liga os dois sistemas
      nome: true,
      nomeSocial: true,
      cargo: true,
      loja: true,
      ativo: true,
    },
  });

  return Response.json({
    total: lista.length,
    geradoEm: new Date().toISOString(),
    colaboradores: lista.map((c) => ({
      cpf: c.matricula,
      nome: c.nome,                        // o nome de cadastro, que é o que vale em sistema
      nomeExibicao: c.nomeSocial || c.nome, // como a pessoa prefere ser chamada
      cargo: c.cargo || null,
      loja: c.loja || null,
      ativo: c.ativo,
    })),
  });
}

module.exports = { GET };
