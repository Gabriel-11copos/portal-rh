// Criação de comunicados — um lugar só.
// Tanto o envio na hora quanto o agendado passam por aqui, para os dois nunca
// se comportarem diferente (um ganhar um campo novo e o outro esquecer).

const crypto = require('crypto');
const { enviarEmail } = require('./email');
const { notificarLote } = require('./whatsapp');

const ehHttp = (v) => !!v && /^https?:\/\//.test(String(v).trim());

// A imagem fica guardada no próprio portal (/api/guias/midia/<id>), protegida por login.
const ehImagemDoPortal = (v) => !!v && /^\/api\/guias\/midia\/[A-Za-z0-9_-]+$/.test(String(v).trim());

function limparCampos({ assunto, texto, link, videoUrl, imagemUrl }) {
  return {
    assunto: String(assunto || '').trim(),
    texto: String(texto || '').trim(),
    link: ehHttp(link) ? String(link).trim() : null,
    videoUrl: ehHttp(videoUrl) ? String(videoUrl).trim() : null,
    imagemUrl: ehImagemDoPortal(imagemUrl) ? String(imagemUrl).trim() : null,
  };
}

// Cria o comunicado para cada destinatário, manda o e-mail e põe o aviso de WhatsApp na fila.
async function criarComunicados(prisma, dados) {
  const campos = limparCampos(dados);
  const ids = Array.isArray(dados.colaboradorIds) ? dados.colaboradorIds.filter(Boolean) : [];
  if (!campos.assunto || !campos.texto) return { ok: false, erro: 'Falta o assunto ou a mensagem.' };
  if (ids.length === 0) return { ok: false, erro: 'Nenhum destinatário.' };

  const loteId = crypto.randomUUID();
  const destinatarios = await prisma.colaborador.findMany({ where: { id: { in: ids } } });
  if (destinatarios.length === 0) return { ok: false, erro: 'Nenhum destinatário encontrado no cadastro.' };

  const anexos = Array.isArray(dados.anexos) ? dados.anexos : [];
  const avisosWhatsapp = [];

  for (const colaborador of destinatarios) {
    const criado = await prisma.comunicado.create({
      data: {
        loteId,
        colaboradorId: colaborador.id,
        assunto: campos.assunto,
        texto: campos.texto,
        link: campos.link,
        videoUrl: campos.videoUrl,
        imagemUrl: campos.imagemUrl,
        anexos: {
          create: anexos
            .filter((a) => a && a.link)
            .map((a) => ({ linkDrive: a.link, nomeArquivo: a.nomeArquivo, enviadoPor: 'rh' })),
        },
      },
    });

    await enviarEmail(
      colaborador.email,
      `Comunicado do GGC: ${campos.assunto}`,
      `<p>Olá ${colaborador.nome},</p><p>${campos.texto}</p><p>Acesse o portal para ver os detalhes.</p>`
    );

    // Com vídeo ou imagem, o aviso leva para o PORTAL (é lá que a pessoa vê), não para o link externo.
    const noPortal = !!campos.videoUrl || !!campos.imagemUrl;
    const linkWhats = noPortal ? null : campos.link;
    avisosWhatsapp.push({
      evento: 'comunicado.novo',
      chave: `comunicado:${criado.id}`,
      colaborador,
      dados: { assunto: campos.assunto, link: linkWhats, corpo: linkWhats ? campos.texto : null },
    });
  }

  await notificarLote(prisma, avisosWhatsapp);
  return { ok: true, enviados: destinatarios.length };
}

// ---------- agendamento ----------

const temTabelaAgendados = (prisma) => !!(prisma && prisma.comunicadoAgendado);

// Publica os comunicados agendados cuja hora já passou. Seguro de chamar várias vezes:
// marca como enviado antes de criar, então um mesmo agendamento não sai em dobro.
async function publicarAgendados(prisma, { limite = 5 } = {}) {
  if (!temTabelaAgendados(prisma)) return { publicados: 0, falhas: 0 };
  try {
    const devidos = await prisma.comunicadoAgendado.findMany({
      where: { enviadoEm: null, cancelado: false, agendadoPara: { lte: new Date() } },
      orderBy: { agendadoPara: 'asc' },
      take: limite,
    });
    let publicados = 0;
    let falhas = 0;

    for (const ag of devidos) {
      // reserva: só uma execução publica este agendamento
      const reservou = await prisma.comunicadoAgendado.updateMany({
        where: { id: ag.id, enviadoEm: null, cancelado: false },
        data: { enviadoEm: new Date() },
      });
      if (reservou.count === 0) continue;

      try {
        const r = await criarComunicados(prisma, {
          colaboradorIds: Array.isArray(ag.colaboradorIds) ? ag.colaboradorIds : [],
          assunto: ag.assunto,
          texto: ag.texto,
          link: ag.link,
          videoUrl: ag.videoUrl,
          imagemUrl: ag.imagemUrl,
          anexos: Array.isArray(ag.anexos) ? ag.anexos : [],
        });
        if (r.ok) {
          publicados += 1;
          await prisma.comunicadoAgendado.update({ where: { id: ag.id }, data: { erro: null } });
        } else {
          falhas += 1;
          // devolve para a fila, com o motivo, para o GGC ver e resolver
          await prisma.comunicadoAgendado.update({ where: { id: ag.id }, data: { enviadoEm: null, erro: r.erro || 'Não foi possível publicar.' } });
        }
      } catch (err) {
        falhas += 1;
        await prisma.comunicadoAgendado.update({
          where: { id: ag.id },
          data: { enviadoEm: null, erro: String((err && err.message) || 'Erro ao publicar.').slice(0, 300) },
        });
      }
    }
    return { publicados, falhas };
  } catch (err) {
    // tabela ainda não instalada ou banco fora do ar: não derruba quem chamou
    if (!(err && (err.code === 'P2021' || /does not exist/i.test(String(err.message))))) {
      console.error('Erro ao publicar comunicados agendados:', err && err.code);
    }
    return { publicados: 0, falhas: 0 };
  }
}

module.exports = { criarComunicados, publicarAgendados, limparCampos, temTabelaAgendados };
