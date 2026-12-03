'use client';
import { useEffect, useState } from 'react';
import BotaoVoltar from '../../components/BotaoVoltar';

export default function Relatorios() {
  const [lista, setLista] = useState([]);
  const [escolhido, setEscolhido] = useState('');
  const [dados, setDados] = useState(null);
  const [busca, setBusca] = useState('');
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    fetch('/api/relatorios').then((r) => r.json()).then((j) => setLista(j.relatorios || [])).catch(() => setErro('Não foi possível carregar.'));
  }, []);

  async function abrir(chave) {
    setEscolhido(chave); setDados(null); setErro(''); setBusca(''); setCarregando(true);
    try {
      const r = await fetch(`/api/relatorios?rel=${chave}`);
      const j = await r.json();
      if (!r.ok) { setErro(j.erro || 'Não foi possível gerar.'); return; }
      setDados(j);
    } catch { setErro('Sem conexão.'); } finally { setCarregando(false); }
  }

  const linhasFiltradas = dados ? dados.linhas.filter((l) => !busca || dados.colunas.some((c) => String(l[c] || '').toLowerCase().includes(busca.toLowerCase()))) : [];

  return (
    <div className="container">
      <BotaoVoltar />
      <h1>📊 Relatórios</h1>
      <p style={{ color: 'var(--muted)' }}>Escolha um relatório. Você pode filtrar na tela e baixar a planilha.</p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        {lista.map((r) => (
          <button key={r.chave} type="button" className={escolhido === r.chave ? '' : 'secundario'} onClick={() => abrir(r.chave)} style={{ padding: '8px 14px' }}>{r.nome}</button>
        ))}
      </div>

      {erro && <div className="erro">{erro}</div>}
      {carregando && <p>Gerando…</p>}

      {dados && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <div><b>{dados.nome}</b> <span style={{ color: 'var(--muted)', fontSize: 13 }}>· {dados.linhas.length} linha(s)</span></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Filtrar na tela..." style={{ minWidth: 180 }} />
              <a href={`/api/relatorios?rel=${escolhido}&formato=csv`} style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '8px 14px', background: 'var(--verde, #075E54)', color: '#fff', borderRadius: 8, fontSize: 14 }}>⬇️ Baixar planilha</a>
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr>{dados.colunas.map((c) => <th key={c} style={{ textAlign: 'left', padding: '6px 8px', borderBottom: '2px solid var(--border)', whiteSpace: 'nowrap', textTransform: 'capitalize' }}>{c.replace(/([A-Z])/g, ' $1')}</th>)}</tr>
              </thead>
              <tbody>
                {linhasFiltradas.slice(0, 500).map((l, i) => (
                  <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                    {dados.colunas.map((c) => <td key={c} style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>{String(l[c] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {linhasFiltradas.length > 500 && <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Mostrando as primeiras 500 linhas. Baixe a planilha para ver todas.</p>}
          {linhasFiltradas.length === 0 && <p style={{ color: 'var(--muted)' }}>Nenhuma linha.</p>}
        </div>
      )}
    </div>
  );
}
