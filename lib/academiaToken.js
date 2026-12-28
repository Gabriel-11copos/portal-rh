const crypto = require('crypto');

// Crachá temporário da Academia.
//
// Quando o colaborador abre o curso pelo portal, ele já entrou com CPF e senha aqui.
// Seria ruim pedir o CPF de novo — e pior ainda mandar o CPF na URL, que fica no
// histórico do navegador e nos logs de quem hospeda a Academia.
//
// Então o portal entrega um crachá assinado. A Academia não consegue ler o que está
// dentro: ela devolve o crachá para o portal e pergunta "de quem é?". Como a assinatura
// é feita com a chave de integração, ninguém de fora consegue fabricar um.

const VALIDADE_MIN = 180; // 3 horas: tempo de sobra para assistir e fazer a prova

function segredo() {
  const base = process.env.INTEGRACAO_API_KEY;
  if (!base) return null;
  // Deriva uma chave só para isto, para não usar a chave de integração crua como assinatura
  return crypto.createHmac('sha256', base).update('academia-cracha-v1').digest();
}

const paraUrl = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const daUrl = (txt) => Buffer.from(String(txt).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

function assinar(corpo, chave) {
  return paraUrl(crypto.createHmac('sha256', chave).update(corpo).digest());
}

// Gera o crachá de um colaborador. Devolve null se a integração não estiver configurada.
function gerarCracha(cpf) {
  const chave = segredo();
  const limpo = String(cpf || '').replace(/\D/g, '');
  if (!chave || limpo.length !== 11) return null;
  const expira = Date.now() + VALIDADE_MIN * 60 * 1000;
  const corpo = paraUrl(`${limpo}.${expira}`);
  return `${corpo}.${assinar(corpo, chave)}`;
}

// Lê o crachá. Só devolve o CPF se a assinatura bater e o prazo não tiver passado.
function lerCracha(cracha) {
  const chave = segredo();
  if (!chave) return { ok: false, erro: 'Integração não configurada.' };

  const partes = String(cracha || '').split('.');
  if (partes.length !== 2) return { ok: false, erro: 'Crachá inválido.' };

  const [corpo, assinatura] = partes;
  const esperada = assinar(corpo, chave);

  // Comparação em tempo constante, para não dar pista de quanto a assinatura chegou perto
  const a = Buffer.from(assinatura);
  const b = Buffer.from(esperada);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, erro: 'Crachá inválido.' };
  }

  let cpf, expira;
  try {
    [cpf, expira] = daUrl(corpo).toString('utf8').split('.');
  } catch {
    return { ok: false, erro: 'Crachá inválido.' };
  }

  if (!/^\d{11}$/.test(String(cpf || ''))) return { ok: false, erro: 'Crachá inválido.' };
  if (!Number.isFinite(Number(expira)) || Number(expira) < Date.now()) {
    return { ok: false, erro: 'Crachá vencido. Abra o curso de novo pelo portal.' };
  }

  return { ok: true, cpf };
}

module.exports = { gerarCracha, lerCracha, VALIDADE_MIN };
