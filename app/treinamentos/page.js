'use client';
import { useEffect, useState } from 'react';
import NavColaborador from '../components/NavColaborador';
import BotaoVoltar from '../components/BotaoVoltar';

const CORES = {
  aprovado: { fundo: '#e9f6ef', borda: '#bfe3d0', texto: 'var(--success)', rotulo: 'Concluído' },
  refazer: { fundo: '#fdf3e7', borda: '#f0d9b5', texto: 'var(--warning)', rotulo: 'Refazer' },
  pendente: { fundo: '#f4f6f8', borda: 'var(--border)', texto: 'var(--muted)', rotulo: 'A fazer' },
};

function nota(n, maximo) {
  if (typeof n !== 'number') return null;
  const t = Number.isFinite(maximo) && maximo ? maximo : 10;
  return `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de ${t.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

export default function MinhaAcademia() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');

  useEffect(() => {
    fetch('/api/treinamentos')
      .then((r) => r.json())
      .then((j) => (j.erro ? setErro(j.erro) : setDados(j)))
      .catch((e) => setErro(e.message));
  }, []);

  if (erro) return <div><NavColaborador /><BotaoVoltar /><h2>Academia Brewteco</h2><div className="erro">{erro}</div></div>;
  if (!dados) return <div><NavColaborador /><BotaoVoltar /><h2>Academia Brewteco</h2><p style={{ color: 'var(--muted)' }}>Carregando...</p></div>;

  const itens = dados.itens || [];

  return (
    <div>
      <NavColaborador />
      <BotaoVoltar />
      <h2>Academia Brewteco</h2>
      {dados.linkCurso && (
        <div className="card" style={{ marginBottom: 12 }}>
          <b>Curso da Academia</b>
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 10px' }}>
            Conteúdo, aulas e provas ficam aqui.
          </p>
          <a
            href={dados.abrirDentro ? '/treinamentos/curso' : dados.linkCurso}
            {...(dados.abrirDentro ? {} : { target: '_blank', rel: 'noreferrer' })}
            style={{
              display: 'inline-block', background: 'var(--verde)', color: 'white',
              borderRadius: 20, padding: '9px 18px', fontSize: 14, fontWeight: 600, textDecoration: 'none',
            }}>
            Abrir o curso
          </a>
        </div>
      )}

      <div className="card">
          {!dados.instalado || !dados.ativo || itens.length === 0 ? (
            <p style={{ color: 'var(--muted)' }}>
              {dados.instalado && !dados.ativo
                ? 'A Academia Brewteco ainda não foi liberada. Assim que o GGC abrir, seus treinamentos aparecem aqui.'
                : 'Você ainda não tem treinamento na sua trilha. Quando o GGC liberar um módulo para a sua função, ele aparece aqui.'}
            </p>
          ) : (
            <>
              <p style={{ color: 'var(--muted)', fontSize: 14 }}>
                {dados.feitos} de {dados.total} concluído{dados.total !== 1 ? 's' : ''}
                {dados.cargo ? ` · trilha de ${dados.cargo}` : ''}
              </p>

              <div style={{ background: 'var(--border)', borderRadius: 20, height: 8, overflow: 'hidden', marginBottom: 16 }}>
                <div style={{
                  width: `${dados.total ? Math.round((dados.feitos / dados.total) * 100) : 0}%`,
                  background: 'var(--verde)', height: '100%',
                }} />
              </div>

              {itens.map((i) => {
                const c = CORES[i.situacao] || CORES.pendente;
                return (
                  <div key={i.codigo} style={{
                    border: `1px solid ${c.borda}`, background: c.fundo,
                    borderRadius: 10, padding: 12, marginBottom: 10,
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                      <b>{i.nome}</b>
                      <span style={{ color: c.texto, fontWeight: 600, fontSize: 13 }}>{c.rotulo}</span>
                    </div>

                    {i.descricao && <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0' }}>{i.descricao}</p>}

                    {i.situacao !== 'pendente' && (
                      <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
                        Sua nota: <b style={{ color: c.texto }}>{nota(i.ultimaNota, i.maximo)}</b>
                        {i.tentativas > 1 && ` · ${i.tentativas} tentativas (melhor: ${nota(i.melhorNota, i.maximo)})`}
                        {i.ultimaEm && ` · ${new Date(i.ultimaEm).toLocaleDateString('pt-BR')}`}
                      </div>
                    )}

                    {i.link && i.situacao !== 'aprovado' && (
                      <a
                        href={dados.abrirDentro ? `/treinamentos/curso?modulo=${encodeURIComponent(i.codigo)}` : i.link}
                        {...(dados.abrirDentro ? {} : { target: '_blank', rel: 'noreferrer' })}
                        style={{
                          display: 'inline-block', marginTop: 8, background: 'var(--verde)', color: 'white',
                          borderRadius: 20, padding: '8px 16px', fontSize: 14, fontWeight: 600, textDecoration: 'none',
                        }}>
                        {i.situacao === 'refazer' ? 'Refazer o treinamento' : 'Fazer o treinamento'}
                      </a>
                    )}
                  </div>
                );
              })}
            </>
        )}
      </div>
    </div>
  );
}
