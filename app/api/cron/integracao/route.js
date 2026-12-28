const { processarPendentes } = require('../../../../lib/integracao');
const { prisma } = require('../../../../lib/db');
const { processarFila: processarFilaWhatsapp } = require('../../../../lib/whatsapp');
const { publicarAgendados } = require('../../../../lib/comunicados');
const { puxarCursos } = require('../../../../lib/treinamentos');

// Chamada uma vez por dia pelo Vercel Cron (vercel.json): tenta de novo os avisos que ficaram na fila.
// (Além disso, a fila é tentada a cada novo aviso e a cada chamada do Portal do Gestor.)
async function handler(req) {
  const auth = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== 'Bearer ' + process.env.CRON_SECRET) {
    return new Response('Unauthorized', { status: 401 });
  }
  const r = await processarPendentes(50);
  const agendados = await publicarAgendados(prisma);
  const whatsapp = await processarFilaWhatsapp(prisma, { limite: 200, orcamentoMs: 8000 });

  // Pega os cursos novos da Academia. Se a Academia estiver fora do ar, segue a vida:
  // é só mais uma tentativa amanhã, e nada aqui depende disso para funcionar.
  let academia = null;
  try { academia = await puxarCursos(prisma); } catch { academia = { ok: false, erro: 'falhou' }; }

  return Response.json({ ...r, agendados, whatsapp, academia });
}

module.exports = { GET: handler, POST: handler };
