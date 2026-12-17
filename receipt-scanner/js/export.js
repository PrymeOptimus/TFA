// Spreadsheet and accounting-import exports, plus a dependency-free ZIP writer.

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCSV = (rows) => `${rows.map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;

const money = (n) => (n == null || n === '' ? '' : Number(n).toFixed(2));
export const usDate = (iso) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : '');
const describe = (r) => [r.merchant, r.category, r.notes].filter(Boolean).join(' - ');

export function imageName(r) {
  const safe = (r.merchant || 'receipt').replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);
  return `${r.date || 'undated'}_${safe}_${money(r.total) || '0.00'}_${r.id.slice(-6)}.jpg`;
}

// Every field, for Excel / Google Sheets and for your accountant.
export function fullSheet(recs) {
  return toCSV([
    ['Date', 'Merchant', 'Total', 'Subtotal', 'Tax', 'Tip', 'Category', 'Business/Entity',
      'Payment Method', 'Notes', 'Status', 'Receipt File', 'Receipt ID'],
    ...recs.map((r) => [usDate(r.date), r.merchant, money(r.total), money(r.subtotal), money(r.tax),
      money(r.tip), r.category, r.entity, r.payment, r.notes, statusLabel(r.status), imageName(r), r.id]),
  ]);
}

// QuickBooks Online "Upload from file" 3-column format (also accepted by Wave).
// Spending is negative.
export function quickbooksSheet(recs) {
  return toCSV([
    ['Date', 'Description', 'Amount'],
    ...recs.map((r) => [usDate(r.date), describe(r), money(-(r.total || 0))]),
  ]);
}

// Xero bank statement import (precoded template columns).
export function xeroSheet(recs) {
  return toCSV([
    ['*Date', '*Amount', 'Payee', 'Description', 'Reference', 'Check Number'],
    ...recs.map((r) => [usDate(r.date), money(-(r.total || 0)), r.merchant,
      [r.category, r.notes].filter(Boolean).join(' - '), r.entity, '']),
  ]);
}

export function statusLabel(s) {
  return { review: 'Needs review', ready: 'Ready', exported: 'Exported' }[s] || s || '';
}

// ---------- ZIP (stored, no compression; JPEGs are already compressed) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export async function makeZip(files) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

  for (const f of files) {
    const name = enc.encode(f.name);
    const data = f.data instanceof Uint8Array ? f.data
      : typeof f.data === 'string' ? enc.encode(f.data)
        : new Uint8Array(await f.data.arrayBuffer());
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); local.setUint16(10, dosTime, true); local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
    parts.push(local, name, data);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true); cen.setUint16(10, 0, true); cen.setUint16(12, dosTime, true);
    cen.setUint16(14, dosDate, true); cen.setUint32(16, crc, true); cen.setUint32(20, data.length, true);
    cen.setUint32(24, data.length, true); cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(cen, name);
    offset += 30 + name.length + data.length;
  }
  const cenSize = central.reduce((s, p) => s + p.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cenSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
