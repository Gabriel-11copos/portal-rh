'use client';
import { useEffect, useState } from 'react';
import BotaoVoltar from '../../../components/BotaoVoltar';

// Relatório de acompanhamento da Academia: quem está devendo o quê, por onde cobrar.
// Fica em /admin/treinamentos/relatorio, então a permissão de /admin/treinamentos já vale aqui.

const CORTES = [
  { id: 'casa', titulo: 'Por casa', campo: 'loja', rotulo: 'Casa' },
  { id: 'pessoa', titulo: 'Por pessoa', campo: null, rotulo: 'Pessoa' },
  { id: 'funcao', titulo: 'Por função', campo: 'cargo', rotulo: 'Função' },
  { id: 'modulo', titulo: 'Por treinamento', campo: 'modulo', rotulo: 'Treinamento' },
];

function Numero({ valor, rotulo, cor }) {
  return (
    <div style={{ flex: 1, minWidth: 110, textAlign: 'center', padding: '10px 6px' }}>
      <div style={{ fontSize: 26, fontWeight: 700, color: cor || 'var(--texto)' }}>{valor}</div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{rotulo}</div>
    </div>
  );
}

function Barra({ pct }) {
  return (
    <div style={{ background: 'var(--border)', borderRadius: 20, height: 8, overflow: 'hidden', minWidth: 70 }}>
      <div style={{ width: `${pct}%`, background: pct >= 80 ? 'var(--success)' : pct >= 50 ? 'var(--warning)' : 'var(--danger)', height: '100%' }} />
    </div>
  );
}

export default function RelatorioAcademia() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [corte, setCorte] = useState('casa');
  const [soPendentes, setSoPendentes] = useState(true);

  useEffect(() => {
    fetch('/api/academia-relatorio')
      .then((r) => r.json())
      .then((j) => (j.erro ? setErro(j.erro) : setDados(j)))
      .catch((e) => setErro(e.message));
  }, []);

  if (erro) return <div><BotaoVoltar /><h2>Acompanhamento da Academia</h2><div className="erro">{erro}</div></div>;
  if (!dados) return <div><BotaoVoltar /><h2>Acompanhamento da Academia</h2><p style={{ color: 'var(--muted)' }}>Montando...</p></div>;

  if (!dados.instalado || !dados.temModulos) {
    return (
      <div><BotaoVoltar /><h2>Acompanhamento da Academia</h2>
        <div className="card"><p>Ainda não há treinamento ligado. Quando houver, o acompanhamento aparece aqui.</p></div>
      </div>
    );
  }

  const g = dados.geral;
  const lista = corte === 'casa' ? dados.porCasa : corte === 'funcao' ? dados.porFuncao : corte === 'modulo' ? dados.porModulo : [];
  const def = CORTES.find((c) => c.id === corte);

  const pessoas = (dados.porPessoa || []).filter((p) => !soPendentes || p.total > p.concluidos);

  return (
    <div>
      <BotaoVoltar />
      <h2 style={{ marginBottom: 2 }}>Acompanhamento da Academia</h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 0 }}>
        Situação em {new Date(dados.geradoEm).toLocaleString('pt-BR')}
      </p>

      <div className="card">
        <div style={{ display: 'flex', flexWrap: 'wrap' }}>
          <Numero valor={g.total} rotulo="treinamentos a fazer" />
          <Numero valor={g.concluidos} rotulo="concluídos" cor="var(--success)" />
          <Numero valor={g.refazer} rotulo="precisam refazer" cor="var(--warning)" />
          <Numero valor={g.pendentes} rotulo="não começaram" cor="var(--muted)" />
          <Numero valor={g.atrasados} rotulo="fora do prazo" cor="var(--danger)" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
          <Barra pct={g.concluidoPct} />
          <b style={{ fontSize: 14 }}>{g.concluidoPct}% concluído</b>
        </div>
      </div>

      <div className="card">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {CORTES.map((c) => (
            <button key={c.id} className={corte === c.id ? '' : 'secundario'} onClick={() => setCorte(c.id)}>
              {c.titulo}
            </button>
          ))}
          <a href="/api/academia-relatorio?formato=xlsx" className="secundario"
            style={{ marginLeft: 'auto', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', padding: '8px 14px' }}>
            Baixar tudo em Excel
          </a>
        </div>

        {corte === 'pessoa' ? (
          <>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginBottom: 8 }}>
              <input type="checkbox" checked={soPendentes} onChange={(e) => setSoPendentes(e.target.checked)} />
              Mostrar só quem tem pendência
            </label>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border)' }}>
                    <th style={{ padding: 6 }}>Pessoa</th>
                    <th style={{ padding: 6 }}>Casa</th>
                    <th style={{ padding: 6 }}>Função</th>
                    <th style={{ padding: 6 }}>Falta fazer</th>
                    <th style={{ padding: 6, textAlign: 'center' }}>Fora do prazo</th>
                  </tr>
                </thead>
                <tbody>
                  {pessoas.map((p) => (
                    <tr key={p.cpf} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: 6 }}>{p.nome}</td>
                      <td style={{ padding: 6 }}>{p.loja}</td>
                      <td style={{ padding: 6, color: 'var(--muted)' }}>{p.cargo}</td>
                      <td style={{ padding: 6 }}>{p.faltando.join(', ') || <span style={{ color: 'var(--success)' }}>nada</span>}</td>
                      <td style={{ padding: 6, textAlign: 'center', color: p.atrasados ? 'var(--danger)' : 'var(--muted)' }}>
                        {p.atrasados || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pessoas.length === 0 && <p style={{ color: 'var(--success)' }}>Ninguém com pendência.</p>}
          </>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--border)' }}>
                  <th style={{ padding: 6 }}>{def.rotulo}</th>
                  <th style={{ padding: 6, textAlign: 'center' }}>A fazer</th>
                  <th style={{ padding: 6, textAlign: 'center' }}>Concluídos</th>
                  <th style={{ padding: 6, textAlign: 'center' }}>Refazer</th>
                  <th style={{ padding: 6, textAlign: 'center' }}>Fora do prazo</th>
                  <th style={{ padding: 6, minWidth: 120 }}>Andamento</th>
                  {corte === 'casa' && <th style={{ padding: 6 }} />}
                </tr>
              </thead>
              <tbody>
                {lista.map((item) => (
                  <tr key={item[def.campo]} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: 6, fontWeight: 600 }}>{item[def.campo]}</td>
                    <td style={{ padding: 6, textAlign: 'center' }}>{item.total}</td>
                    <td style={{ padding: 6, textAlign: 'center', color: 'var(--success)' }}>{item.concluidos}</td>
                    <td style={{ padding: 6, textAlign: 'center', color: 'var(--warning)' }}>{item.refazer}</td>
                    <td style={{ padding: 6, textAlign: 'center', color: item.atrasados ? 'var(--danger)' : 'var(--muted)' }}>
                      {item.atrasados || '—'}
                    </td>
                    <td style={{ padding: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <Barra pct={item.concluidoPct} />
                        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{item.concluidoPct}%</span>
                      </div>
                    </td>
                    {corte === 'casa' && (
                      <td style={{ padding: 6 }}>
                        <a href={`/api/academia-relatorio?formato=xlsx&loja=${encodeURIComponent(item.loja)}`}
                          style={{ fontSize: 13 }}>
                          Excel da casa
                        </a>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p style={{ fontSize: 12, color: 'var(--muted)' }}>
        O prazo conta por pessoa: 30 dias a partir de quando o treinamento passou a valer para ela,
        ou da admissão, o que vier depois. Quem já concluiu nunca aparece como fora do prazo.
      </p>
    </div>
  );
}
