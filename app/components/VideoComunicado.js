'use client';

// Mostra o vídeo de um comunicado embutido na tela (player do Google Drive).
// Recebe o link do Drive (o mesmo que o upload devolve) e monta o endereço de "preview",
// que é o que o Drive aceita tocar dentro de um quadro na página.
//
// Observação: o navegador (principalmente no celular) não deixa o vídeo começar com som
// sozinho. A pessoa dá um toque no play — isso é uma trava do navegador, não do portal.

// Aceita link do Google Drive e do YouTube, em qualquer um dos formatos que as duas usam.
export function previewDeVideo(link) {
  const s = String(link || '').trim();
  if (!s) return null;

  // --- YouTube ---
  // youtu.be/ID · youtube.com/watch?v=ID · /embed/ID · /shorts/ID · /live/ID
  const yt =
    s.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) ||
    s.match(/[?&]v=([A-Za-z0-9_-]{11})/) ||
    s.match(/youtube\.com\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})/);
  if (yt && /youtu\.?be/.test(s)) {
    // nocookie: não deixa rastro de publicidade no navegador do colaborador antes de ele dar play
    return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`;
  }

  // --- Google Drive ---
  // .../d/CODIGO/... ou ?id=CODIGO
  const dr = s.match(/\/d\/([A-Za-z0-9_-]{10,})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  if (dr && /drive\.google|docs\.google/.test(s)) {
    return `https://drive.google.com/file/d/${dr[1]}/preview`;
  }

  return null;
}

// nome antigo, mantido para não quebrar nada que ainda chame assim
export const previewDoDrive = previewDeVideo;

export default function VideoComunicado({ link }) {
  const src = previewDeVideo(link);
  if (!src) return null;
  return (
    <div
      style={{
        position: 'relative',
        paddingTop: '56.25%',          // proporção 16:9
        borderRadius: 10,
        overflow: 'hidden',
        background: '#000',
        margin: '10px 0',
      }}
    >
      <iframe
        src={src}
        title="Vídeo do comunicado"
        allow="autoplay; fullscreen"
        allowFullScreen
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
      />
    </div>
  );
}
