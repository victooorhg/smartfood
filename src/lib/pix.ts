/**
 * Pix "copia e cola" / QR Code estático (BR Code, padrão EMV-MPM do Banco Central).
 * Gera o código com valor fixo. A confirmação do pagamento é SEMPRE manual.
 */
function tlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  if (value.length > 99) throw new Error(`Campo ${id} muito longo`);
  return `${id}${len}${value}`;
}

/** CRC16-CCITT-FALSE (polinômio 0x1021, valor inicial 0xFFFF) */
export function crc16(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Remove acentos e caracteres fora do conjunto aceito pelo BR Code. */
export function sanitizePixText(s: string, max: number): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 .,\-/]/g, '').trim().slice(0, max);
}

export interface PixParams { key: string; name: string; city: string; amountCents?: number | null; txid?: string; description?: string }

/**
 * Normaliza a chave: telefone deve começar com +55 (ex.: +5585999998888);
 * CPF/CNPJ viram só dígitos; e-mail e chave aleatória ficam como estão.
 */
export function normalizePixKey(key: string): string {
  const k = key.trim();
  if (k.startsWith('+')) return `+${k.replace(/\D/g, '')}`;
  if (/^[\d.\-/ ]+$/.test(k)) return k.replace(/\D/g, '');
  if (k.includes('@')) return k.toLowerCase();
  return k;
}

export function buildPixPayload(p: PixParams): string {
  const key = normalizePixKey(p.key);
  if (!key) throw new Error('Chave Pix não configurada');
  const name = sanitizePixText(p.name || 'SMARTFOOD', 25) || 'SMARTFOOD';
  const city = sanitizePixText(p.city || 'FORTALEZA', 15) || 'FORTALEZA';
  // Pix estático: o identificador da transação é sempre "***". Vários bancos recebedores tratam um
  // txid diferente como cobrança dinâmica não registrada e recusam ou devolvem o pagamento.
  // O pedido é identificado pelo valor e pelo horário; a confirmação é manual.
  const txid = '***';
  let mai = tlv('00', 'br.gov.bcb.pix') + tlv('01', key);
  if (p.description) mai += tlv('02', sanitizePixText(p.description, 40));
  let payload = tlv('00', '01') + tlv('26', mai) + tlv('52', '0000') + tlv('53', '986');
  if (p.amountCents && p.amountCents > 0) payload += tlv('54', (p.amountCents / 100).toFixed(2));
  payload += tlv('58', 'BR') + tlv('59', name) + tlv('60', city) + tlv('62', tlv('05', txid));
  payload += '6304';
  return payload + crc16(payload);
}
