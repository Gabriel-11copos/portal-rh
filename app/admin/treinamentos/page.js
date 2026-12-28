'use client';
import { useEffect, useState } from 'react';
import BotaoVoltar from '../../components/BotaoVoltar';

function Check({ ok, sim, nao }) {
  return (
    <div style={{ color: ok ? 'var(--success)' : 'var(--danger)' }}>
      {ok ? '\u2713' : '\u2717'} {ok ? sim : nao}
    </div>
  );
}

export default function AdminTreinamentos() {
  const [dados, setDados] = useState(null);
  const [erro, setErro] = useState('');
  const [aberto, setAberto] = useState(null);      // módulo com a lista de pessoas aberta
  const [detalhe, setDetalhe] = useState(null);
  const [editando, setEditando] = useState(null);  // módulo em edição
  const [form, setForm] = useState({});
  const [salvando, setSalvando] = useState(false);
  const [mudandoChave, setMudandoChave] = useState(false);
  const [criando, setCriando] = useState(false);
  const [abrirNovo, setAbrirNovo] = useState(false);
  const [curso, setCurso] = useState({ linkCurso: '', abrirDentro: false, linkCursos: '' });
  const [puxando, setPuxando] = useState(false);
  const [resultadoPuxar, setResultadoPuxar] = useState(null);
  const [salvandoCurso, setSalvandoCurso] = useState(false);
  const [okCurso, setOkCurso] = useState('');
  const [diag, setDiag] = useState(null);
  const [testando, setTestando] = useState(false);
  const [novo, setNovo] = useState({ codigo: '', nome: '', cargos: '', link: '', notaMinima: '', ordem: '', seloCodigo: '' });

  async function carregar() {
    try {
      const r = await fetch('/api/treinamentos-admin');
      const j = await r.json();
      if (j.erro) setErro(j.erro); else setDados(j);
    } catch (e) { setErro(e.message); }
  }
  useEffect(() => { carregar(); }, []);

  async function tirarOuDevolver(codigo, cpf, acao, nome) {
    if (acao === 'tirar' && !confirm(`Tirar ${nome} deste treinamento?\n\nEla some da trilha e sai da conta de pendentes.`)) return;
    const r = await fetch('/api/treinamentos-admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acao, codigo, cpf }),
    });
    const j = await r.json();
    if (j.erro) { setErro(j.erro); return; }
    await verPessoas(codigo);
    await carregar();
  }

  async function verPessoas(codigo) {
    if (aberto === codigo) { setAberto(null); setDetalhe(null); return; }
    setAberto(codigo); setDetalhe(null);
    const r = await fetch(`/api/treinamentos-admin?modulo=${encodeURIComponent(codigo)}`);
    const j = await r.json();
    setDetalhe(j.erro ? { erro: j.erro } : j);
  }

  function abrirEdicao(m) {
    setEditando(m.codigo);
    setForm({
      nome: m.nome, descricao: m.descricao || '', link: m.link || '',
      cargos: (m.cargos || []).join(', '),
      notaMinima: m.notaMinima == null ? '' : String(m.notaMinima),
      ordem: String(m.ordem || 0), ativo: m.ativo, seloCodigo: m.seloCodigo || '',
      prazoDias: m.prazoDias == null ? '' : String(m.prazoDias),
      excecoes: (m.excecoes || []).join(', '),
    });
  }

  async function salvar(codigo) {
    setSalvando(true); setErro('');
    try {
      const r = await fetch('/api/treinamentos-admin', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          codigo,
          nome: form.nome,
          descricao: form.descricao,
          link: form.link,
          cargos: form.cargos.split(',').map((c) => c.trim()).filter(Boolean),
          notaMinima: form.notaMinima,
          ordem: form.ordem,
          ativo: form.ativo,
          seloCodigo: form.seloCodigo,
          excecoes: form.excecoes,
          prazoDias: form.prazoDias,
        }),
      });
      const j = await r.json();
      if (j.erro) setErro(j.erro);
      else { setEditando(null); await carregar(); }
    } finally { setSalvando(false); }
  }

  async function puxarDaAcademia() {
    setPuxando(true); setResultadoPuxar(null); setErro('');
    try {
      const r = await fetch('/api/treinamentos-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'puxar' }),
      });
      const j = await r.json();
      setResultadoPuxar(j);
      if (!j.erro) await carregar();
    } catch (e) { setResultadoPuxar({ erro: e.message }); }
    finally { setPuxando(false); }
  }

  async function testarIntegracao() {
    setTestando(true); setDiag(null);
    try {
      const r = await fetch('/api/treinamentos-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'diagnostico' }),
      });
      setDiag(await r.json());
    } catch (e) { setDiag({ erro: e.message }); }
    finally { setTestando(false); }
  }

  async function salvarCurso() {
    setSalvandoCurso(true); setErro(''); setOkCurso('');
    try {
      const r = await fetch('/api/treinamentos-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acao: 'curso', ...curso }),
      });
      const j = await r.json();
      if (j.erro) setErro(j.erro);
      else { setOkCurso('Link salvo.'); await carregar(); setTimeout(() => setOkCurso(''), 3000); }
    } finally { setSalvandoCurso(false); }
  }

  async function criarNovo() {
    if (!novo.codigo.trim()) { setErro('Informe o código do módulo.'); return; }
    setCriando(true); setErro('');
    try {
      const r = await fetch('/api/treinamentos-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'criar',
          ...novo,
          cargos: novo.cargos.split(',').map((c) => c.trim()).filter(Boolean),
        }),
      });
      const j = await r.json();
      if (j.erro) setErro(j.erro);
      else {
        setNovo({ codigo: '', nome: '', cargos: '', link: '', notaMinima: '', ordem: '', seloCodigo: '' });
        setAbrirNovo(false);
        await carregar();
      }
    } finally { setCriando(false); }
  }

  if (erro && !dados) return <div><BotaoVoltar /><h2>Academia Brewteco</h2><div className="erro">{erro}</div></div>;
  if (!dados) return <div><BotaoVoltar /><h2>Academia Brewteco</h2><p style={{ color: 'var(--muted)' }}>Carregando...</p></div>;

  async function alternarAtiva(ativo) {
    if (ativo && !confirm('Liberar a Academia Brewteco? A caixinha vai aparecer para todos os colaboradores que tiverem módulo na trilha.')) return;
    setMudandoChave(true); setErro('');
    try {
      const r = await fetch('/api/treinamentos-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ativo }),
      });
      const j = await r.json();
      if (j.erro) setErro(j.erro); else await carregar();
    } finally { setMudandoChave(false); }
  }

  if (!dados.instalado) {
    return (
      <div>
        <BotaoVoltar />
        <h2>Academia Brewteco</h2>
        <div className="card"><p>A Academia ainda não foi instalada no banco (falta rodar o SQL).</p></div>
      </div>
    );
  }

  return (
    <div>
      <BotaoVoltar />
      <h2>Academia Brewteco</h2>
      <p style={{ color: 'var(--muted)', fontSize: 14 }}>
        Os módulos e as notas vêm da Academia Brewteco. Aqui você acompanha quem já fez e ajusta
        para quais <b>funções</b> cada módulo vale.
      </p>
      {erro && <div className="erro">{erro}</div>}

      <div className="card" style={{ borderLeft: `4px solid ${dados.ativo ? 'var(--success)' : 'var(--warning)'}` }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <b>{dados.ativo ? 'Liberada para os colaboradores' : 'Ainda não liberada'}</b>
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {dados.ativo
                ? (dados.linkCurso
                    ? 'Com o link do curso salvo, a caixinha aparece para TODOS os colaboradores ativos.'
                    : 'A caixinha da Academia aparece para quem tem módulo na trilha.')
                : 'Só você enxerga esta tela. Prepare os módulos e as funções, e libere quando quiser.'}
            </div>
          </div>
          <button
            className={dados.ativo ? 'secundario' : ''}
            onClick={() => alternarAtiva(!dados.ativo)}
            disabled={mudandoChave}
          >
            {mudandoChave ? 'Aguarde...' : dados.ativo ? 'Desligar' : 'Liberar para a casa'}
          </button>
        </div>
      </div>

      <div className="card">
        <b>Link do curso</b>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 8px' }}>
          O endereço da Academia. Aparece como um botão na trilha do colaborador, e ele chega lá
          já identificado — não precisa digitar o CPF de novo.
        </p>

        <input value={curso.linkCurso} placeholder="https://script.google.com/macros/s/.../exec"
          onChange={(e) => setCurso({ ...curso, linkCurso: e.target.value })} />

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <input type="checkbox" checked={curso.abrirDentro}
            onChange={(e) => setCurso({ ...curso, abrirDentro: e.target.checked })} />
          Abrir dentro do portal, sem sair da tela
        </label>
        <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 0 26px' }}>
          Para isto funcionar, a Academia precisa permitir ser aberta por dentro de outro site.
          Se ficar em branco, desmarque aqui que ela volta a abrir em uma aba nova.
        </p>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <button onClick={salvarCurso} disabled={salvandoCurso}>
            {salvandoCurso ? 'Salvando...' : 'Salvar link'}
          </button>
          {okCurso && <span style={{ color: 'var(--success)', fontSize: 13 }}>{okCurso}</span>}
        </div>
      </div>

      {(dados.modulos || []).some((m) => !m.ativo) && (
        <div className="card" style={{ borderLeft: '4px solid var(--warning)' }}>
          <b>Tem módulo esperando você</b>
          <p style={{ fontSize: 13, margin: '4px 0 0' }}>
            {(dados.modulos || []).filter((m) => !m.ativo).map((m) => m.nome || m.codigo).join(', ')}
            {' '}— está desligado, então não aparece para ninguém. Se chegou da Academia,
            ajuste o nome e as <b>funções</b> antes de ligar: módulo sem função vale para a casa inteira.
          </p>
        </div>
      )}

      <div className="card">
        <b>Cursos da Academia</b>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 8px' }}>
          O portal pergunta à Academia quais cursos existem e cria aqui os que faltam, com nome e funções.
          Isso acontece sozinho uma vez por dia — o botão é para quando você não quer esperar.
          Módulo que já está aqui nunca é alterado.
        </p>

        <label style={{ fontSize: 13 }}>Endereço da lista (deixe vazio para usar o link do curso com ?acao=cursos)</label>
        <input value={curso.linkCursos} placeholder="(usar o padrão)"
          onChange={(e) => setCurso({ ...curso, linkCursos: e.target.value })} />
        <p style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 8px' }}>
          Salve pelo botão "Salvar link" acima depois de mexer aqui.
        </p>

        <button className="secundario" onClick={puxarDaAcademia} disabled={puxando}>
          {puxando ? 'Puxando...' : 'Puxar cursos agora'}
        </button>
        {dados.puxadoEm && (
          <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 10 }}>
            última vez: {new Date(dados.puxadoEm).toLocaleString('pt-BR')}
          </span>
        )}

        {resultadoPuxar && (resultadoPuxar.erro
          ? <div className="erro" style={{ marginTop: 10 }}>{resultadoPuxar.erro}</div>
          : <div style={{ marginTop: 10, fontSize: 14 }}>
              {resultadoPuxar.criados.length === 0
                ? <span style={{ color: 'var(--muted)' }}>
                    Nenhum curso novo. A Academia tem {resultadoPuxar.total} e todos já estão aqui.
                  </span>
                : <span style={{ color: 'var(--success)' }}>
                    {resultadoPuxar.criados.length} curso{resultadoPuxar.criados.length > 1 ? 's' : ''} novo
                    {resultadoPuxar.criados.length > 1 ? 's' : ''}: {resultadoPuxar.criados.join(', ')}
                  </span>}
              {resultadoPuxar.semFuncao && resultadoPuxar.semFuncao.length > 0 && (
                <div style={{ color: 'var(--warning)', marginTop: 4 }}>
                  Sem função definida, então ficaram desligados: {resultadoPuxar.semFuncao.join(', ')} —
                  ajuste as funções e ligue.
                </div>
              )}
            </div>
        )}
      </div>

      <div className="card">
        <b>Testar a integração</b>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 8px' }}>
          Confere se está tudo de pé do nosso lado. Nenhuma chave é mostrada aqui.
        </p>
        <button className="secundario" onClick={testarIntegracao} disabled={testando}>
          {testando ? 'Testando...' : 'Testar agora'}
        </button>

        {diag && (diag.erro
          ? <div className="erro" style={{ marginTop: 10 }}>{diag.erro}</div>
          : <div style={{ marginTop: 10, fontSize: 14, lineHeight: 1.9 }}>
              <Check ok={diag.chaveAcademia} sim="Chave da Academia configurada"
                nao="Falta criar ACADEMIA_API_KEY no Vercel (ou falta o redeploy)" />
              <Check ok={diag.chavePrincipal} sim="Chave de integração configurada"
                nao="Falta INTEGRACAO_API_KEY — sem ela o crachá não é gerado" />
              <Check ok={diag.crachaOk} sim="Crachá sendo gerado e lido corretamente"
                nao="O crachá não está funcionando" />
              <Check ok={diag.temLink} sim="Link do curso salvo"
                nao="Cole o link da Academia no campo acima" />
              <Check ok={diag.liberada} sim="Academia liberada para a casa"
                nao="Ainda não liberada — a caixinha não aparece para o colaborador" />

              {diag.chaveAcademia && diag.chavePrincipal && diag.crachaOk && diag.temLink && diag.liberada && (
                <p style={{ color: 'var(--success)', fontWeight: 600, marginTop: 8 }}>
                  Está tudo pronto do nosso lado. Se ainda não funcionar, é do lado da Academia.
                </p>
              )}
            </div>
        )}
      </div>

      <div className="card">
        <b>Acompanhamento</b>
        <p style={{ fontSize: 13, color: 'var(--muted)', margin: '4px 0 8px' }}>
          Quem está devendo o quê, por casa, por pessoa, por função e por treinamento — com o prazo
          de cada um. Dá para baixar em Excel para mandar ao gestor.
        </p>
        <a href="/admin/treinamentos/relatorio" className="secundario"
          style={{ textDecoration: 'none', display: 'inline-block', padding: '8px 14px' }}>
          Abrir o acompanhamento
        </a>
      </div>

      <div style={{ marginBottom: 12 }}>
        <button className="secundario" onClick={() => setAbrirNovo((v) => !v)}>
          {abrirNovo ? 'Fechar' : 'Criar módulo'}
        </button>
      </div>

      {abrirNovo && (
        <div className="card">
          <b>Novo módulo</b>
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>
            Use isto para montar a trilha antes de a Academia mandar nota. O <b>código</b> precisa ser
            igual ao que a Academia vai enviar — se bater, a nota cai neste módulo em vez de criar um novo.
          </p>

          <label>Código (como a Academia chama)</label>
          <input value={novo.codigo} onChange={(e) => setNovo({ ...novo, codigo: e.target.value })} placeholder="NIX" />

          <label>Nome que o colaborador vê</label>
          <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Operação do NIX" />

          <label>Funções que precisam fazer</label>
          <input value={novo.cargos} onChange={(e) => setNovo({ ...novo, cargos: e.target.value })}
            placeholder="bartender, garçom — vazio = todo mundo" />

          <label>Link para fazer o treinamento</label>
          <input value={novo.link} onChange={(e) => setNovo({ ...novo, link: e.target.value })} placeholder="https://..." />

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 110 }}>
              <label>Nota de corte</label>
              <input value={novo.notaMinima} onChange={(e) => setNovo({ ...novo, notaMinima: e.target.value })} placeholder="7" />
            </div>
            <div style={{ flex: 1, minWidth: 110 }}>
              <label>Prazo (dias)</label>
              <input value={form.prazoDias || ''} placeholder="30"
                onChange={(e) => setForm({ ...form, prazoDias: e.target.value })} />
            </div>
            <div style={{ flex: 1, minWidth: 110 }}>
              <label>Ordem na trilha</label>
              <input value={novo.ordem} onChange={(e) => setNovo({ ...novo, ordem: e.target.value })} placeholder="1" />
            </div>
          </div>

          <label>Selo ao concluir (opcional)</label>
          <select value={novo.seloCodigo} onChange={(e) => setNovo({ ...novo, seloCodigo: e.target.value })}>
            <option value="">Nenhum</option>
            {(dados.selos || []).map((s) => <option key={s.codigo} value={s.codigo}>{s.nome}</option>)}
          </select>

          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button onClick={criarNovo} disabled={criando}>{criando ? 'Criando...' : 'Criar módulo'}</button>
            <button className="secundario" onClick={() => setAbrirNovo(false)}>Cancelar</button>
          </div>
        </div>
      )}

      {dados.modulos.length === 0 && (
        <div className="card">
          <p>
            Nenhum módulo ainda. Quando a Academia mandar a primeira nota, o módulo aparece aqui sozinho:
            já ligado e com as funções certas se ela disser para quem é o curso, ou <b>desligado</b>,
            esperando você ajustar as funções, se ela não disser.
          </p>
        </div>
      )}

      {dados.modulos.map((m) => (
        <div key={m.codigo} className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <b>{m.nome}</b>
              <span style={{ color: 'var(--muted)', fontSize: 13 }}> · código {m.codigo}</span>
              {!m.ativo && <span style={{ color: 'var(--muted)', fontSize: 13 }}> · desligado</span>}
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                {m.cargos.length ? `Funções: ${m.cargos.join(', ')}` : 'Vale para todas as funções'}
                {m.notaMinima != null && ` · nota de corte ${m.notaMinima}`}
                {m.seloCodigo && ` · dá o selo ${(dados.selos || []).find((s) => s.codigo === m.seloCodigo)?.nome || m.seloCodigo}`}
                {(m.excecoes || []).length > 0 && ` · ${m.excecoes.length} pessoa${m.excecoes.length > 1 ? 's' : ''} fora`}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
              <button className="secundario" onClick={() => abrirEdicao(m)}>Ajustar</button>
              <button className="secundario" onClick={() => verPessoas(m.codigo)}>
                {aberto === m.codigo ? 'Fechar' : 'Ver pessoas'}
              </button>
            </div>
          </div>

          {m.precisaAjuste && (
            <div style={{ fontSize: 13, color: 'var(--warning)', marginTop: 6 }}>
              Este módulo foi criado automaticamente pela Academia. Vale dar um nome e dizer as funções.
            </div>
          )}

          <div style={{ display: 'flex', gap: 16, marginTop: 8, flexWrap: 'wrap', fontSize: 14 }}>
            <span><b>{m.alvo}</b> precisam fazer</span>
            <span style={{ color: 'var(--success)' }}><b>{m.aprovados}</b> concluíram</span>
            <span style={{ color: 'var(--warning)' }}><b>{m.tentaram - m.aprovados}</b> precisam refazer</span>
            <span style={{ color: 'var(--muted)' }}><b>{m.pendentes}</b> nem começaram</span>
          </div>

          {aberto === m.codigo && (
            <div style={{ marginTop: 12 }}>
              {!detalhe && <p style={{ color: 'var(--muted)' }}>Carregando...</p>}
              {detalhe && detalhe.erro && <div className="erro">{detalhe.erro}</div>}
              {detalhe && detalhe.linhas && (
                <>
                  <a href={`/api/treinamentos-admin?modulo=${encodeURIComponent(m.codigo)}&formato=csv`}
                    style={{ fontSize: 14 }}>Baixar planilha</a>
                  <div style={{ overflowX: 'auto', marginTop: 8 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr>
                          {['Colaborador', 'Casa', 'Função', 'Situação', 'Nota', 'Tent.', ''].map((h) => (
                            <th key={h} style={{ textAlign: 'left', borderBottom: '1px solid var(--border)', padding: 6 }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {detalhe.linhas.map((l, i) => (
                          <tr key={i}>
                            <td style={{ padding: 6, borderBottom: '1px solid var(--border)' }}>{l.nome}</td>
                            <td style={{ padding: 6, borderBottom: '1px solid var(--border)' }}>{l.loja}</td>
                            <td style={{ padding: 6, borderBottom: '1px solid var(--border)' }}>{l.cargo}</td>
                            <td style={{
                              padding: 6, borderBottom: '1px solid var(--border)',
                              color: l.situacao === 'Aprovado' ? 'var(--success)' : l.situacao === 'Refazer' ? 'var(--warning)' : 'var(--muted)',
                            }}>{l.situacao}</td>
                            <td style={{ padding: 6, borderBottom: '1px solid var(--border)' }}>{l.ultimaNota === '' ? '—' : l.ultimaNota}</td>
                            <td style={{ padding: 6, borderBottom: '1px solid var(--border)' }}>{l.tentativas || '—'}</td>
                            <td style={{ padding: 6, borderBottom: '1px solid var(--border)' }}>
                              <button className="secundario" style={{ fontSize: 12, padding: '3px 10px' }}
                                onClick={() => tirarOuDevolver(m.codigo, l.cpf, 'tirar', l.nome)}>
                                Tirar
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {(detalhe.foraDoModulo || []).length > 0 && (
                    <div style={{ marginTop: 12, padding: 10, background: 'var(--fundo2, #fafafa)', borderRadius: 8 }}>
                      <b style={{ fontSize: 13 }}>Tiradas deste treinamento</b>
                      {detalhe.foraDoModulo.map((p) => (
                        <div key={p.cpf} style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, fontSize: 13 }}>
                          <span style={{ flex: 1 }}>
                            {p.nome || `CPF ${p.cpf}`}
                            {p.loja && <span style={{ color: 'var(--muted)' }}> · {p.loja} · {p.cargo}</span>}
                            {!p.nome && <span style={{ color: 'var(--muted)' }}> (não está mais ativa)</span>}
                          </span>
                          <button className="secundario" style={{ fontSize: 12, padding: '3px 10px' }}
                            onClick={() => tirarOuDevolver(m.codigo, p.cpf, 'devolver', p.nome || p.cpf)}>
                            Devolver
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {editando === m.codigo && (
            <div style={{ marginTop: 12, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              <label>Nome do módulo</label>
              <input value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />

              <label>Descrição (opcional)</label>
              <input value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} />

              <label>Link para fazer o treinamento</label>
              <input value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://..." />

              <label>Funções que precisam fazer</label>
              <input value={form.cargos} onChange={(e) => setForm({ ...form, cargos: e.target.value })}
                placeholder="bartender, garçom — vazio = todo mundo" />
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: -4 }}>
                Separe por vírgula. Basta o começo da função: <b>bartender</b> já pega “BARTENDER I” e “BARTENDER II”.
                Deixe vazio para valer para todas as funções.
              </p>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 120 }}>
                  <label>Nota de corte</label>
                  <input value={form.notaMinima} onChange={(e) => setForm({ ...form, notaMinima: e.target.value })} placeholder="ex.: 7" />
                </div>
                <div style={{ flex: 1, minWidth: 120 }}>
                  <label>Ordem na trilha</label>
                  <input value={form.ordem} onChange={(e) => setForm({ ...form, ordem: e.target.value })} />
                </div>
              </div>

              <label>Tirar pessoas deste módulo (opcional)</label>
              <input value={form.excecoes || ''} placeholder="CPF, separados por vírgula"
                onChange={(e) => setForm({ ...form, excecoes: e.target.value })} />
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: -4 }}>
                Para quem tem o cargo mas não exerce a função. Essas pessoas somem da trilha
                e saem da conta de pendentes.
              </p>

              <label>Selo ao concluir (opcional)</label>
              <select value={form.seloCodigo || ''} onChange={(e) => setForm({ ...form, seloCodigo: e.target.value })}>
                <option value="">Nenhum</option>
                {(dados.selos || []).map((s) => <option key={s.codigo} value={s.codigo}>{s.nome}</option>)}
              </select>
              <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: -4 }}>
                Quem for aprovado ganha este selo automaticamente, uma vez só.
              </p>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={!!form.ativo} onChange={(e) => setForm({ ...form, ativo: e.target.checked })} />
                <span>Módulo ativo (aparece para os colaboradores)</span>
              </label>

              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <button onClick={() => salvar(m.codigo)} disabled={salvando}>{salvando ? 'Salvando...' : 'Salvar'}</button>
                <button className="secundario" onClick={() => setEditando(null)}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
