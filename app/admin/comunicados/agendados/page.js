'use client';
import { useEffect, useState } from 'react';
import BotaoVoltar from '../../../components/BotaoVoltar';

function quandoBR(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function situacao(a) {
  if (a.cancelado) return { texto: 'Cancelado', cor: 'var(--muted)' };
  if (a.enviadoEm) return { texto: `Enviado em ${quandoBR(a.enviadoEm)}`, cor: 'var(--success)' };
  if (a.erro) return { texto: `Falhou: ${a.erro}`, cor: 'var(--danger)' };
  if (new Date(a.agendadoPara).getTime() <= Date.now()) return { texto: 'Vencido — sai na próxima passagem', cor: 'var(--warning)' };
  return { texto: 'Agendado', cor: 'var(--verde)' };
}

export default function ComunicadosAgendados() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState('');

  async function carregar() {
    try {
      const res = await fetch('/api/comunicados/agendados');
      const j = await res.json();
      if (j.erro) { setErro(j.erro); return; }
      setDados(j);
    } catch (e) { setErro(e.message); }
  }

  useEffect(() => { carregar(); }, []);

  async function cancelar(id, assunto) {
    if (!confirm(`Cancelar o comunicado agendado "${assunto}"?`)) return;
    setOcupado(true); setErro(''); setAviso('');
    try {
      const res = await fetch(`/api/comunicados/agendados?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErro(j.erro || 'Não consegui cancelar.');
      else { setAviso('Agendamento cancelado.'); await carregar(); }
    } finally { setOcupado(false); }
  }

  async function publicarAgora() {
    setOcupado(true); setErro(''); setAviso('');
    try {
      const res = await fetch('/api/comunicados/agendados', { method: 'POST' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setErro(j.erro || 'Não consegui publicar.');
      else {
        setAviso(j.publicados ? `${j.publicados} comunicado(s) publicado(s).` : 'Nenhum agendamento venceu ainda.');
        await carregar();
      }
    } finally { setOcupado(false); }
  }

  if (erro && !dados) return <div><BotaoVoltar /><div className="card"><div className="erro">{erro}</div></div></div>;
  if (!dados) return <div><BotaoVoltar /><div className="card">Carregando...</div></div>;

  if (!dados.instalado) {
    return (
      <div>
        <BotaoVoltar />
        <div className="card">
          <h2>Comunicados agendados</h2>
          <p>O agendamento ainda não foi instalado no banco (falta rodar o SQL).</p>
        </div>
      </div>
    );
  }

  const naFila = dados.agendados.filter((a) => !a.enviadoEm && !a.cancelado);

  return (
    <div>
      <BotaoVoltar />
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0 }}>Comunicados agendados</h2>
          <button className="secundario" onClick={publicarAgora} disabled={ocupado}>
            Publicar os vencidos agora
          </button>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)' }}>
          O robô do portal passa de manhã (9h e 10h) e publica o que já venceu. Se precisar que saia na hora,
          use o botão acima.
        </p>

        {aviso && <div style={{ color: 'var(--success)', fontSize: 14, marginBottom: 8 }}>{aviso}</div>}
        {erro && <div className="erro">{erro}</div>}

        {naFila.length === 0 && <p>Nenhum comunicado esperando para sair.</p>}

        {dados.agendados.map((a) => {
          const s = situacao(a);
          return (
            <div key={a.id} style={{ borderTop: '1px solid var(--border)', padding: '10px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {a.assunto}
                    {a.temImagem && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · com imagem</span>}
                    {a.temVideo && <span style={{ color: 'var(--muted)', fontWeight: 400 }}> · com vídeo</span>}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    {quandoBR(a.agendadoPara)} · {a.destinatarios} destinatário(s)
                    {a.criadoPor ? ` · por ${a.criadoPor}` : ''}
                  </div>
                  <div style={{ fontSize: 13, color: s.cor }}>{s.texto}</div>
                </div>
                {!a.enviadoEm && !a.cancelado && (
                  <button className="secundario" onClick={() => cancelar(a.id, a.assunto)} disabled={ocupado}>
                    Cancelar
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
