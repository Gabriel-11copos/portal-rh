const { prisma } = require('../../../../lib/db');
const { getSessaoRH } = require('../../../../lib/auth');
const { temTabelaAgendados, publicarAgendados } = require('../../../../lib/comunicados');

// Lista os comunicados que estão agendados (e os que já saíram, para histórico curto).
async function GET() {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  if (!temTabelaAgendados(prisma)) return Response.json({ instalado: false, agendados: [] });
  try {
    const agendados = await prisma.comunicadoAgendado.findMany({
      orderBy: { agendadoPara: 'asc' },
      take: 50,
    });
    return Response.json({
      instalado: true,
      agendados: agendados.map((a) => ({
        id: a.id,
        assunto: a.assunto,
        agendadoPara: a.agendadoPara,
        destinatarios: Array.isArray(a.colaboradorIds) ? a.colaboradorIds.length : 0,
        temImagem: !!a.imagemUrl,
        temVideo: !!a.videoUrl,
        enviadoEm: a.enviadoEm,
        cancelado: a.cancelado,
        erro: a.erro,
        criadoPor: a.criadoPor,
      })),
    });
  } catch (err) {
    console.error('Erro ao listar comunicados agendados:', err && err.code);
    return Response.json({ instalado: false, agendados: [] });
  }
}

// Cancela um agendamento que ainda não saiu.
async function DELETE(req) {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  if (!temTabelaAgendados(prisma)) return Response.json({ erro: 'Agendamento não instalado.' }, { status: 503 });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ erro: 'Faltou o id.' }, { status: 400 });
  const r = await prisma.comunicadoAgendado.updateMany({
    where: { id, enviadoEm: null, cancelado: false },
    data: { cancelado: true },
  });
  if (r.count === 0) return Response.json({ erro: 'Esse agendamento já saiu ou já foi cancelado.' }, { status: 409 });
  return Response.json({ ok: true });
}

// Empurra na mão os que já venceram — útil para o GGC não esperar o robô.
async function POST() {
  if (!getSessaoRH()) return Response.json({ erro: 'Não autenticado.' }, { status: 401 });
  const r = await publicarAgendados(prisma, { limite: 5 });
  return Response.json({ ok: true, ...r });
}

module.exports = { GET, DELETE, POST };
