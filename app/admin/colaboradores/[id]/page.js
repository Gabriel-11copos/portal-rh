'use client';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Avatar from '../../../components/Avatar';
import BotaoVoltar from '../../../components/BotaoVoltar';

const dataBR = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const dataHora = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : 'Nunca acessou');

export default function PerfilColaborador() {
  const { id } = useParams();
  const [p, setP] = useState(null);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState({});

  async function carregar() {
    setErro('');
    try {
      const r = await fetch(`/api/colaboradores/${id}/perfil`);
      const j = await r.json();
      if (!r.ok) { setErro(j.erro || 'Não foi possível carregar.'); return; }
      setP(j);
      const c = j.colaborador;
      setForm({ nome: c.nome || '', nomeSocial: c.nomeSocial || '', email: c.email || '', cargo: c.cargo || '', loja: c.loja || '', matricula: c.matricula || '', dataNascimento: c.dataNascimento ? c.dataNascimento.slice(0, 10) : '', telefone: j.contato?.telefone || '', whatsappAtivo: j.contato ? j.contato.whatsappAtivo : true });
    } catch { setErro('Sem conexão.'); }
  }
  useEffect(() => { if (id) carregar(); }, [id]);

  async function alternarAtivo() {
    const acao = c.ativo ? 'inativar' : 'reativar';
    if (!window.confirm(`Tem certeza que deseja ${acao} ${c.nomeSocial || c.nome}?`)) return;
    setErro(''); setAviso('');
    try {
      const r = await fetch(`/api/colaboradores/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ativo: !c.ativo }) });
      const j = await r.json();
      if (!r.ok) { setErro(j.erro || 'Não foi possível.'); return; }
      setAviso(c.ativo ? 'Colaborador inativado.' : 'Colaborador reativado.'); carregar();
    } catch { setErro('Sem conexão.'); }
  }
  async function salvar() {
    setErro(''); setAviso('');
    try {
      const r = await fetch(`/api/colaboradores/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const j = await r.json();
      if (!r.ok) { setErro(j.erro || 'Não foi possível salvar.'); return; }
      setAviso('Dados atualizados.'); setEditando(false); carregar();
    } catch { setErro('Sem conexão.'); }
  }

  if (erro && !p) return <div className="container"><BotaoVoltar /><div className="erro">{erro}</div></div>;
  if (!p) return <div className="container"><BotaoVoltar /><p>Carregando…</p></div>;
  const c = p.colaborador;

  return (
    <div className="container">
      <BotaoVoltar />
      {erro && <div className="erro">{erro}</div>}
      {aviso && <div style={{ background: '#E3F1E6', color: '#075E54', padding: 10, borderRadius: 8, margin: '8px 0' }}>{aviso}</div>}

      {/* Cabeçalho com foto */}
      <div className="card" style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <Avatar fotoUrl={c.fotoUrl} nome={c.nomeSocial || c.nome} size={72} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 style={{ margin: 0, fontSize: 22 }}>{c.nomeSocial || c.nome}</h1>
          <div style={{ color: 'var(--muted)', fontSize: 14 }}>{c.cargo || 'Sem cargo'} · {c.loja || 'Sem loja'}</div>
          <div style={{ marginTop: 4 }}>
            {c.ativo ? <span className="badge" style={{ background: 'var(--verde,#075E54)', color: '#fff' }}>Ativo</span> : <span className="badge encerrada">Inativo</span>}
            {p.contato?.confirmado && <span className="badge" style={{ background: '#25D366', color: '#fff', marginLeft: 6 }}>WhatsApp ✓</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" onClick={() => setEditando(!editando)}>{editando ? 'Cancelar' : 'Editar dados'}</button>
          <button type="button" className="secundario" onClick={alternarAtivo}>{c.ativo ? 'Inativar' : 'Reativar'}</button>
        </div>
      </div>

      {/* Dados / edição */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Dados</h3>
        {editando ? (
          <div style={{ display: 'grid', gap: 10 }}>
            <div><label>Nome</label><input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></div>
            <div><label>Nome social</label><input value={form.nomeSocial} onChange={(e) => setForm({ ...form, nomeSocial: e.target.value })} /></div>
            <div><label>E-mail</label><input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label>Cargo</label><input value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} /></div>
            <div><label>Loja</label><input value={form.loja} onChange={(e) => setForm({ ...form, loja: e.target.value })} /></div>
            <div><label>CPF / matrícula</label><input value={form.matricula} onChange={(e) => setForm({ ...form, matricula: e.target.value })} /></div>
            <div><label>Nascimento</label><input type="date" value={form.dataNascimento} onChange={(e) => setForm({ ...form, dataNascimento: e.target.value })} /></div>
            <div><label>Telefone (WhatsApp)</label><input value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} placeholder="(21) 99999-9999" /></div>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 400 }}><input type="checkbox" checked={form.whatsappAtivo} onChange={(e) => setForm({ ...form, whatsappAtivo: e.target.checked })} style={{ width: 'auto', margin: 0 }} />Recebe avisos por WhatsApp</label>
            <button type="button" onClick={salvar}>Salvar</button>
          </div>
        ) : (
          <table style={{ width: '100%', fontSize: 14, borderCollapse: 'collapse' }}>
            <tbody>
              {[['Nome', c.nome], ['Nome social', c.nomeSocial || '—'], ['E-mail', c.email || '—'], ['CPF / matrícula', c.matricula], ['Cargo', c.cargo || '—'], ['Loja', c.loja || '—'], ['Nascimento', dataBR(c.dataNascimento)], ['Admissão', dataBR(c.dataAdmissao)], ['Telefone (WhatsApp)', p.contato?.telefone || '—']].map(([k, v]) => (
                <tr key={k} style={{ borderBottom: '1px solid var(--border)' }}><td style={{ padding: '6px 8px', color: 'var(--muted)', width: 160 }}>{k}</td><td style={{ padding: '6px 8px' }}>{v}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Resumo rápido */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '4px 0' }}>
        {[['🪙 Moedas', p.moedas], ['🏅 Selos', p.selos.length], ['✍️ Solicitações', p.resumo.solicitacoes], ['📄 Documentos', p.resumo.documentos], ['🔑 Acessos', p.acessos.total]].map(([k, v]) => (
          <div key={k} className="card" style={{ flex: '1 1 120px', textAlign: 'center', margin: 0 }}>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{v}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{k}</div>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 13, color: 'var(--muted)', margin: '2px 0 10px' }}>Último acesso: {dataHora(p.acessos.ultimoAcesso)}</p>

      {/* Selos e emblemas */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>🏅 Selos e emblemas</h3>
        {p.selos.length === 0 && <p style={{ color: 'var(--muted)' }}>Nenhum selo ainda.</p>}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {p.selos.map((s) => (
            <div key={s.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 10, minWidth: 140, textAlign: 'center' }}>
              <div style={{ fontSize: 28 }}>{s.emoji}</div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{s.nome}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{s.periodoRef || dataBR(s.data)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Histórico */}
      {p.historico.length > 0 && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Histórico</h3>
          {p.historico.map((h) => (
            <div key={h.id} style={{ fontSize: 13, padding: '4px 0', borderBottom: '1px solid var(--border)' }}>
              <b>{h.tipo}</b> {h.de && `de ${h.de}`} {h.para && `para ${h.para}`} <span style={{ color: 'var(--muted)' }}>· {dataBR(h.data)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
