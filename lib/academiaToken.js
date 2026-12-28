const crypto = require('crypto');

// Crachá temporário da Academia.
//
// Quando o colaborador abre o curso pelo portal, ele já entrou com CPF e senha aqui.
// Seria ruim pedir o CPF de novo — e pior ainda mandar o CPF na URL, que fica no
// histórico do navegador e nos logs de quem hospeda a Academia.
//
// Então o portal entrega um crachá cifrado. Quem olhar a URL não consegue ler o CPF,
// e quem tentar fabricar ou alterar um crachá é barrado: o AES-GCM cifra e autentica
// na mesma operação, então qualquer byte trocado faz a leitura falhar.
//
// A Academia não precisa saber nada disso: ela só devolve o crachá para o portal
// e pergunta de quem é.

const VALIDADE_MIN = 180; // 3 horas: tempo de sobra para assistir e fazer a prova
const TAM_IV = 12;        // tamanho padrão do nonce do GCM
const TAM_TAG = 16;       // tamanho da etiqueta de autenticação do GCM

function chave() {
  const base = process.env.INTEGRACAO_API_KEY;
  if (!base) return null;
  // Deriva 32 bytes só para isto, para não usar a chave de integração crua como chave de cifra
  return crypto.createHmac('sha256', base).update('academia-cracha-v2').digest();
}

const paraUrl = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const daUrl = (txt) => Buffer.from(String(txt).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// Gera o crachá de um colaborador. Devolve null se a integração não estiver configurada.
function gerarCracha(cpf) {
  const k = chave();
  const limpo = String(cpf || '').replace(/\D/g, '');
  if (!k || limpo.length !== 11) return null;

  const expira = Date.now() + VALIDADE_MIN * 60 * 1000;
  const iv = crypto.randomBytes(TAM_IV);
  const cifra = crypto.createCipheriv('aes-256-gcm', k, iv);
  const corpo = Buffer.concat([cifra.update(`${limpo}.${expira}`, 'utf8'), cifra.final()]);

  return paraUrl(Buffer.concat([iv, cifra.getAuthTag(), corpo]));
}

// Lê o crachá. Só devolve o CPF se o crachá for autêntico e o prazo não tiver passado.
function lerCracha(cracha) {
  const k = chave();
  if (!k) return { ok: false, erro: 'Integração não configurada.' };

  let bruto;
  try { bruto = daUrl(cracha); } catch { return { ok: false, erro: 'Crachá inválido.' }; }
  if (!bruto || bruto.length <= TAM_IV + TAM_TAG) return { ok: false, erro: 'Crachá inválido.' };

  let aberto;
  try {
    const decifra = crypto.createDecipheriv('aes-256-gcm', k, bruto.subarray(0, TAM_IV));
    decifra.setAuthTag(bruto.subarray(TAM_IV, TAM_IV + TAM_TAG));
    aberto = Buffer.concat([decifra.update(bruto.subarray(TAM_IV + TAM_TAG)), decifra.final()]).toString('utf8');
  } catch {
    // byte trocado, chave diferente ou crachá inventado: o GCM recusa aqui
    return { ok: false, erro: 'Crachá inválido.' };
  }

  const [cpf, expira] = aberto.split('.');
  if (!/^\d{11}$/.test(String(cpf || ''))) return { ok: false, erro: 'Crachá inválido.' };
  if (!Number.isFinite(Number(expira)) || Number(expira) < Date.now()) {
    return { ok: false, erro: 'Crachá vencido. Abra o curso de novo pelo portal.' };
  }

  return { ok: true, cpf };
}

module.exports = { gerarCracha, lerCracha, VALIDADE_MIN };
