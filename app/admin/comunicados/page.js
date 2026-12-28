'use client';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import UploadAnexo from '../../components/UploadAnexo';
import BotaoVoltar from '../../components/BotaoVoltar';
import VideoComunicado, { previewDeVideo } from '../../components/VideoComunicado';

// tira acento, deixa minúsculo e junta espaços — pra comparar nomes sem tropeçar em acento/maiúscula
function normaliza(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

export default function EnviarComunicado() {
  const router = useRouter();
  const [colaboradores, setColaboradores] = useState([]);
  const [busca, setBusca] = useState('');
  const [lojaFiltro, setLojaFiltro] = useState('');
  const [selecionados, setSelecionados] = useState(new Set());
  const [listaTexto, setListaTexto] = useState('');
  const [abrirLista, setAbrirLista] = useState(false);
  const [resultadoLista, setResultadoLista] = useState(null);
  const [assunto, setAssunto] = useState('');
  const [texto, setTexto] = useState('');
  const [link, setLink] = useState('');
  const [tipo, setTipo] = useState('normal');      // normal | video | imagem
  const [videoUrl, setVideoUrl] = useState('');
  const [videoNome, setVideoNome] = useState('');
  const [imagemUrl, setImagemUrl] = useState('');
  const [imagemNome, setImagemNome] = useState('');
  const [erroImagem, setErroImagem] = useState('');
  const [subindoImagem, setSubindoImagem] = useState(false);
  const [agendar, setAgendar] = useState(false);
  const [quando, setQuando] = useState('');
  const [anexos, setAnexos] = useState([]);
  const [enviado, setEnviado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  useEffect(() => {
    fetch('/api/colaboradores').then((r) => r.json()).then((lista) => setColaboradores(lista.filter((c) => c.ativo)));
  }, []);

  const lojas = useMemo(
    () => [...new Set(colaboradores.map((c) => c.loja))].sort(),
    [colaboradores]
  );

  const filtrados = useMemo(() => {
    const alvo = normaliza(busca);
    const digitos = busca.replace(/\D/g, '');
    return colaboradores.filter((c) => {
      // busca sempre pelo nome de CADASTRO (não pelo nome social) ou pelo CPF/matrícula
      const batePorNome = !alvo || normaliza(c.nome).includes(alvo);
      const batePorCpf = digitos.length >= 3 && String(c.matricula || '').includes(digitos);
      const bateBusca = !busca || batePorNome || batePorCpf;
      const bateLoja = !lojaFiltro || c.loja === lojaFiltro;
      return bateBusca && bateLoja;
    });
  }, [colaboradores, busca, lojaFiltro]);

  // Recebe uma lista colada (um nome ou CPF por linha) e marca quem casar com o CADASTRO.
  function processarLista() {
    const linhas = listaTexto.split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
    const novo = new Set(selecionados);
    const naoEncontrados = [];
    const ambiguos = [];
    let marcados = 0;
    for (const linha of linhas) {
      const digitos = linha.replace(/\D/g, '');
      const pareceCpf = digitos.length >= 5 && !/[a-zA-ZÀ-ÿ]/.test(linha);
      let achados = [];
      if (pareceCpf) {
        achados = colaboradores.filter((c) => String(c.matricula || '').replace(/\D/g, '') === digitos);
      } else {
        const alvo = normaliza(linha);
        achados = colaboradores.filter((c) => normaliza(c.nome) === alvo);
        if (achados.length === 0 && alvo.length >= 3) {
          achados = colaboradores.filter((c) => normaliza(c.nome).includes(alvo));
        }
      }
      if (achados.length === 1) { novo.add(achados[0].id); marcados++; }
      else if (achados.length === 0) naoEncontrados.push(linha);
      else ambiguos.push({ linha, ops: achados });
    }
    setSelecionados(novo);
    setResultadoLista({ total: linhas.length, marcados, naoEncontrados, ambiguos });
  }

  function aoSubirArquivoLista(e) {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    const leitor = new FileReader();
    leitor.onload = () => {
      let txt = String(leitor.result || '');
      // CSV/planilha: usa só a 1ª coluna de cada linha (geralmente o nome)
      if (/\.csv$/i.test(f.name)) {
        txt = txt.split(/\r?\n/).map((l) => l.split(/[,;\t]/)[0]).join('\n');
      }
      setListaTexto(txt.trim());
      setResultadoLista(null);
    };
    leitor.readAsText(f, 'utf-8');
    e.target.value = '';
  }

  function alternar(id) {
    const novo = new Set(selecionados);
    if (novo.has(id)) novo.delete(id); else novo.add(id);
    setSelecionados(novo);
  }

  function selecionarTodosFiltrados() {
    const novo = new Set(selecionados);
    filtrados.forEach((c) => novo.add(c.id));
    setSelecionados(novo);
  }

  function limparSelecao() {
    setSelecionados(new Set());
  }

  async function enviar(e) {
    e.preventDefault();
    setErro('');
    if (selecionados.size === 0) {
      setErro('Selecione pelo menos um colaborador.');
      return;
    }
    if (tipo === 'video' && !videoUrl) {
      setErro('Suba o vídeo do comunicado (ou troque para comunicado normal).');
      return;
    }
    if (tipo === 'imagem' && !imagemUrl) {
      setErro('Suba a imagem do comunicado (ou troque para comunicado normal).');
      return;
    }
    if (agendar && !quando) {
      setErro('Escolha a data e a hora do agendamento.');
      return;
    }
    if (agendar && new Date(quando).getTime() <= Date.now()) {
      setErro('A data do agendamento precisa ser no futuro.');
      return;
    }
    setEnviando(true);
    const res = await fetch('/api/comunicados', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        colaboradorIds: [...selecionados], assunto, texto, anexos, link,
        videoUrl: tipo === 'video' ? videoUrl : null,
        imagemUrl: tipo === 'imagem' ? imagemUrl : null,
        agendadoPara: agendar && quando ? new Date(quando).toISOString() : null,
      }),
    });
    const data = await res.json().catch(() => null);
    setEnviando(false);
    if (res.ok && data && !data.erro) {
      setEnviado(data.agendado ? 'agendado' : 'enviado');
    } else {
      setErro((data && data.erro) || 'Erro ao enviar.');
    }
  }

  // A imagem fica guardada no próprio portal (protegida por login), não num link público.
  async function subirImagem(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setErroImagem('');
    setSubindoImagem(true);
    try {
      const form = new FormData();
      form.append('arquivo', f);
      const res = await fetch('/api/guias/midia', { method: 'POST', body: form });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.erro) {
        setErroImagem((data && data.erro) || 'Não consegui enviar a imagem.');
        return;
      }
      if (data.classe && data.classe !== 'imagem') {
        setErroImagem('Esse arquivo não é uma imagem. Use jpg, png, webp ou gif.');
        return;
      }
      setImagemUrl(`/api/guias/midia/${data.id}`);
      setImagemNome(data.nome || f.name);
    } catch (err) {
      setErroImagem(err.message || 'Não consegui enviar a imagem.');
    } finally {
      setSubindoImagem(false);
    }
  }

  if (enviado) {
    const agendou = enviado === 'agendado';
    return (
      <div className="card">
        <h2>
          {agendou
            ? `Comunicado agendado para ${selecionados.size} colaborador(es)!`
            : `Comunicado enviado para ${selecionados.size} colaborador(es)!`}
        </h2>
        {agendou && (
          <p style={{ fontSize: 14, color: 'var(--muted)' }}>
            Ele fica guardado e sai na primeira passagem do robô depois da hora marcada.
            Dá para conferir ou cancelar em <b>Ver agendados</b>.
          </p>
        )}
        <button onClick={() => router.push('/admin')}>Voltar ao painel</button>
      </div>
    );
  }

  return (
    <div>
      <BotaoVoltar />
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>Enviar comunicado</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="secundario" onClick={() => router.push('/admin/comunicados/agendados')}>
              Ver agendados
            </button>
            <button className="secundario" onClick={() => router.push('/admin/comunicados/historico')}>
              Ver histórico
            </button>
          </div>
        </div>
        <form onSubmit={enviar}>
        <label>Assunto</label>
        <input value={assunto} onChange={(e) => setAssunto(e.target.value)} required />

        <label>Mensagem</label>
        <textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} required />

        <label style={{ marginTop: 12 }}>Tipo de comunicado</label>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          {[['normal', 'Comunicado normal'], ['imagem', 'Com imagem'], ['video', 'Com vídeo']].map(([v, r]) => (
            <button
              key={v}
              type="button"
              className={tipo === v ? '' : 'secundario'}
              onClick={() => setTipo(v)}
              style={{ flex: '1 1 30%' }}
            >
              {r}
            </button>
          ))}
        </div>

        {tipo === 'imagem' && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 12, background: 'var(--verde-pastel, #f6f6f6)' }}>
            <p style={{ fontSize: 13, marginTop: 0 }}>
              A imagem <b>aparece junto da mensagem</b> assim que o colaborador entra no portal — ele não precisa clicar em link nenhum.
              Use jpg, png, webp ou gif, até 4 MB.
            </p>
            <input type="file" accept="image/*" onChange={subirImagem} disabled={subindoImagem} />
            {subindoImagem && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Enviando a imagem...</div>}
            {erroImagem && <div style={{ fontSize: 13, color: 'var(--danger)' }}>{erroImagem}</div>}
            {imagemUrl && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 13, color: 'var(--success)' }}>✓ Imagem pronta: {imagemNome}</div>
                <img src={imagemUrl} alt="Prévia da imagem" style={{ width: '100%', maxWidth: 320, borderRadius: 10, display: 'block', marginTop: 6 }} />
              </div>
            )}
          </div>
        )}

        {tipo === 'video' && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 12, background: 'var(--verde-pastel, #f6f6f6)' }}>
            <p style={{ fontSize: 13, marginTop: 0 }}>O vídeo <b>abre sozinho</b> quando o colaborador entra no portal.</p>

            <label style={{ fontSize: 13 }}>Cole o link do YouTube ou do Google Drive</label>
            <input
              value={videoUrl}
              onChange={(e) => { setVideoUrl(e.target.value); setVideoNome(''); }}
              placeholder="https://youtu.be/..."
            />

            <p style={{ fontSize: 12, color: 'var(--muted)', margin: '8px 0 4px' }}>ou suba o arquivo (MP4 de preferência):</p>
            <UploadAnexo
              label="Vídeo do comunicado"
              onUploaded={(a) => { setVideoUrl(a.link); setVideoNome(a.nomeArquivo); }}
            />

            {videoUrl && (previewDeVideo(videoUrl)
              ? <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 13, color: 'var(--success)' }}>
                    ✓ Vídeo pronto{videoNome ? `: ${videoNome}` : ''} — veja como vai aparecer:
                  </div>
                  <div style={{ maxWidth: 360 }}><VideoComunicado link={videoUrl} /></div>
                </div>
              : <div style={{ fontSize: 13, color: 'var(--danger)', marginTop: 6 }}>
                  Não reconheci esse link. Use um endereço do YouTube ou do Google Drive.
                </div>
            )}
          </div>
        )}

        <label>Link (opcional) — ex.: uma pesquisa, um site</label>
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://forms.gle/..." />
        <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: -4 }}>
          {tipo !== 'normal'
            ? <>Com vídeo ou imagem, o link vira um <b>botão dentro do portal</b> — o aviso do WhatsApp leva a pessoa para lá.</>
            : <>Quando você põe um link aqui, ele vai <b>direto no WhatsApp</b> do colaborador — ele clica e responde sem entrar no portal.</>}
        </p>

        <UploadAnexo onUploaded={(a) => setAnexos([...anexos, a])} />
        {anexos.map((a, i) => <div key={i} style={{ fontSize: 13, color: 'var(--success)' }}>✓ {a.nomeArquivo}</div>)}

        <label style={{ marginTop: 16 }}>Destinatários ({selecionados.size} selecionado{selecionados.size !== 1 ? 's' : ''})</label>

        <button type="button" className="secundario" onClick={() => setAbrirLista((v) => !v)} style={{ marginBottom: 8 }}>
          {abrirLista ? 'Fechar lista colada' : 'Colar lista de nomes'}
        </button>

        {abrirLista && (
          <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, marginBottom: 12 }}>
            <p style={{ fontSize: 13, marginTop: 0 }}>
              Cole um <b>nome por linha</b> (ou CPF por linha). O portal procura pelo <b>nome que está no cadastro</b> e marca na lista abaixo. Pode colar direto de uma coluna do Excel.
            </p>
            <textarea
              rows={5}
              value={listaTexto}
              onChange={(e) => setListaTexto(e.target.value)}
              placeholder={'João da Silva\nMaria Souza\n12345678900'}
              style={{ marginBottom: 8 }}
            />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="button" onClick={processarLista}>Buscar e marcar</button>
              <label className="secundario" style={{ display: 'inline-block', padding: '10px 18px', borderRadius: 20, cursor: 'pointer', fontSize: 14, fontWeight: 600 }}>
                Subir arquivo (.txt/.csv)
                <input type="file" accept=".txt,.csv,text/plain" onChange={aoSubirArquivoLista} style={{ display: 'none' }} />
              </label>
            </div>

            {resultadoLista && (
              <div style={{ marginTop: 10, fontSize: 13 }}>
                <div style={{ color: 'var(--success)', fontWeight: 600 }}>
                  ✓ {resultadoLista.marcados} de {resultadoLista.total} marcado(s).
                </div>
                {resultadoLista.naoEncontrados.length > 0 && (
                  <div style={{ marginTop: 6, color: 'var(--danger)' }}>
                    <b>Não encontrados ({resultadoLista.naoEncontrados.length}):</b> {resultadoLista.naoEncontrados.join(', ')}
                    <div style={{ color: 'var(--muted)' }}>Confira a grafia, ou pode ser alguém inativo. Dá pra marcar na mão na lista abaixo.</div>
                  </div>
                )}
                {resultadoLista.ambiguos.length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    <b>Mais de um com esse nome — escolha qual:</b>
                    {resultadoLista.ambiguos.map((a, i) => (
                      <div key={i} style={{ margin: '4px 0' }}>
                        <span style={{ color: 'var(--muted)' }}>{a.linha}:</span>{' '}
                        {a.ops.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            className="secundario"
                            onClick={() => setSelecionados((prev) => new Set(prev).add(o.id))}
                            style={{ padding: '4px 10px', fontSize: 12, marginRight: 6 }}
                          >
                            {o.nome} · {o.loja} {selecionados.has(o.id) ? '✓' : '+'}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input placeholder="Buscar por nome ou CPF..." value={busca} onChange={(e) => setBusca(e.target.value)} style={{ marginBottom: 0 }} />
          <select value={lojaFiltro} onChange={(e) => setLojaFiltro(e.target.value)} style={{ marginBottom: 0, maxWidth: 220 }}>
            <option value="">Todas as lojas</option>
            {lojas.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </div>

        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <button type="button" className="secundario" onClick={selecionarTodosFiltrados}>
            Selecionar todos os filtrados ({filtrados.length})
          </button>
          <button type="button" className="secundario" onClick={limparSelecao}>Limpar seleção</button>
        </div>

        <div style={{ maxHeight: 280, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 10, padding: 8, marginBottom: 12 }}>
          {filtrados.map((c) => (
            <label key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 4px', fontSize: 14, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={selecionados.has(c.id)}
                onChange={() => alternar(c.id)}
                style={{ width: 'auto', margin: 0 }}
              />
              <span>
                {c.nome}
                {c.nomeSocial && normaliza(c.nomeSocial) !== normaliza(c.nome) && (
                  <span style={{ color: 'var(--muted)' }}> · recebe como {c.nomeSocial}</span>
                )}
                <span style={{ color: 'var(--muted)' }}> · {c.loja}</span>
              </span>
            </label>
          ))}
          {filtrados.length === 0 && <p style={{ fontSize: 13, color: 'var(--muted)' }}>Nenhum colaborador encontrado.</p>}
        </div>

        <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12, margin: '14px 0' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: agendar ? 8 : 0 }}>
            <input type="checkbox" checked={agendar} onChange={(e) => setAgendar(e.target.checked)} />
            <span>Agendar para depois</span>
          </label>
          {agendar && (
            <>
              <input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
              <p style={{ fontSize: 12, color: 'var(--muted)', margin: 0 }}>
                O robô do portal passa <b>todo dia de manhã (9h e 10h)</b> e publica o que já venceu. Então marque
                para <b>antes das 9h</b> do dia que você quer. Para sair na hora exata, é preciso o agendador externo.
              </p>
            </>
          )}
        </div>

        {erro && <div className="erro">{erro}</div>}

        <button type="submit" disabled={enviando}>
          {enviando ? (agendar ? 'Agendando...' : 'Enviando...') : (agendar ? 'Agendar comunicado' : 'Enviar comunicado')}
        </button>
      </form>
      </div>
    </div>
  );
}
