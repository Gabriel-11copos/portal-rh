import { prisma } from '../../../../lib/db';
import { processarFila } from '../../../../lib/whatsapp';
import { publicarAgendados } from '../../../../lib/comunicados';

// Tempo máximo pra esta rota: precisa caber a espera do intervalo entre uma mensagem e outra.
export const maxDuration = 60;

// Empurra a fila do WhatsApp respeitando o intervalo entre mensagens.
// Existe para um comunicado grande continuar saindo sem ninguém com o painel aberto:
// é só apontar um agendador externo (de 1 em 1 minuto) para cá, mandando
//   Authorization: Bearer <CRON_SECRET>
// Diferente de /api/cron/integracao, aqui só a fila do WhatsApp é tocada — nada mais.
async function handler(req) {
  const auth = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== 'Bearer ' + process.env.CRON_SECRET) {
    return new Response('Unauthorized', { status: 401 });
  }
  // com um agendador externo de minuto em minuto, o comunicado agendado sai na hora marcada
  const agendados = await publicarAgendados(prisma);
  const r = await processarFila(prisma, { limite: 50, orcamentoMs: 45000 });
  return Response.json({ ok: true, agendados, ...r });
}

export const GET = handler;
export const POST = handler;
