'use client';
import { useEffect, useState } from 'react';
import NavColaborador from '../../components/NavColaborador';

// O curso aberto dentro do portal.
//
// A página NÃO aceita endereço pela URL: ela pergunta à API qual é o link.
// Se aceitasse, qualquer um poderia abrir um site de fora por dentro do portal.
// Pela URL vem no máximo o código do módulo, e o link correspondente vem do banco.

export default function Curso() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [modulo, setModulo] = useState('');
  const [demorou, setDemorou] = useState(false);

  useEffect(() => {
    try {
      setModulo(new URLSearchParams(window.location.search).get('modulo') || '');
    } catch { setModulo(''); }

    fetch('/api/treinamentos')
      .then((r) => r.json())
      .then((j) => (j.erro ? setErro(j.erro) : setDados(j)))
      .catch((e) => setErro(e.message));
  }, []);

  // Se em 6 segundos nada apareceu, provavelmente a Academia está recusando ser embutida
  useEffect(() => {
    const t = setTimeout(() => setDemorou(true), 6000);
    return () => clearTimeout(t);
  }, []);

  if (erro) {
    return (
      <div><NavColaborador />
        <h2>Academia Brewteco</h2>
        <div className="erro">{erro}</div>
      </div>
    );
  }

  if (!dados) {
    return (
      <div><NavColaborador />
        <h2>Academia Brewteco</h2>
        <p style={{ color: 'var(--muted)' }}>Abrindo o curso...</p>
      </div>
    );
  }

  const item = modulo ? (dados.itens || []).find((i) => i.codigo === modulo) : null;
  const link = item ? item.link : dados.linkCurso;
  const titulo = item ? item.nome : 'Academia Brewteco';

  if (!link) {
    return (
      <div><NavColaborador />
        <h2>Academia Brewteco</h2>
        <div className="card">
          <p>O curso ainda não foi liberado aqui.</p>
          <a href="/treinamentos" className="secundario">Voltar para a minha trilha</a>
        </div>
      </div>
    );
  }

  return (
    <div>
      <NavColaborador />

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0 }}>{titulo}</h2>
        <a href="/treinamentos" style={{ fontSize: 14, color: 'var(--muted)' }}>← minha trilha</a>
      </div>

      <div style={{
        marginTop: 10, border: '1px solid var(--border)', borderRadius: 10,
        overflow: 'hidden', background: '#fff',
      }}>
        <iframe
          src={link}
          title={titulo}
          style={{ width: '100%', height: '75vh', minHeight: 420, border: 0, display: 'block' }}
          allow="fullscreen; autoplay"
        />
      </div>

      {demorou && (
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 8 }}>
          Não carregou?{' '}
          <a href={link} target="_blank" rel="noreferrer" style={{ fontWeight: 600 }}>
            Abrir o curso em uma aba nova
          </a>
        </p>
      )}
    </div>
  );
}
