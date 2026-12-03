const { prisma } = require('../../../../lib/db');
const { conferirSenha, criarSessaoColaborador } = require('../../../../lib/auth');

async function POST(req) {
  const { matricula, senha } = await req.json();
  const cpfLimpo = matricula.replace(/\D/g, '');

  const colaborador = await prisma.colaborador.findUnique({ where: { matricula: cpfLimpo } });
  if (!colaborador) {
    return Response.json({ erro: 'Matrícula ou senha inválida.' }, { status: 401 });
  }

  const senhaOk = await conferirSenha(senha, colaborador.senhaHash);
  if (!senhaOk) {
    return Response.json({ erro: 'Matrícula ou senha inválida.' }, { status: 401 });
  }

  // Quem foi inativado (saiu da empresa) não consegue mais entrar.
  if (!colaborador.ativo) {
    return Response.json({ erro: 'Acesso desativado. Procure o GGC.' }, { status: 403 });
  }

  // registra o acesso (para os relatórios do GGC)
  try {
    await prisma.colaborador.update({ where: { id: colaborador.id }, data: { ultimoAcesso: new Date(), totalAcessos: { increment: 1 } } });
  } catch { /* não bloqueia o login se o registro falhar */ }

  criarSessaoColaborador(colaborador);
  return Response.json({ ok: true });
}

module.exports = { POST };
