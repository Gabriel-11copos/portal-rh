'use client';

// Mostra o vídeo de um comunicado embutido na tela (player do Google Drive).
// Recebe o link do Drive (o mesmo que o upload devolve) e monta o endereço de "preview",
// que é o que o Drive aceita tocar dentro de um quadro na página.
//
// Observação: o navegador (principalmente no celular) não deixa o vídeo começar com som
// sozinho. A pessoa dá um toque no play — isso é uma trava do navegador, não do portal.

export function previewDoDrive(link) {
  const s = String(link || '');
  // pega o código do arquivo em qualquer formato de link do Drive (.../d/CODIGO/... ou ?id=CODIGO)
  const m = s.match(/\/d\/([A-Za-z0-9_-]{10,})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,})/);
  return m ? `https://drive.google.com/file/d/${m[1]}/preview` : null;
}

export default function VideoComunicado({ link }) {
  const src = previewDoDrive(link);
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
