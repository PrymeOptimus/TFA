// Turns raw OCR text from a receipt into structured fields.
// Pure functions only, so they can be unit-tested in Node.

const MONTHS = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};

// Amount like 1,234.56 / 1234.56 / $12.34 / 12,34 (OCR often swaps . and ,)
const AMOUNT_RE = /(?<![\d.,])-?\$?\s?(\d{1,3}(?:,\d{3})+|\d+)\s?[.,]\s?(\d{2})(?![\d%])/g;

export function amountsIn(line) {
  const out = [];
  for (const m of line.matchAll(AMOUNT_RE)) {
    const whole = m[1].replace(/,/g, '');
    const v = parseFloat(`${whole}.${m[2]}`);
    if (!Number.isNaN(v)) out.push(v);
  }
  return out;
}

function lastAmount(lines, i) {
  const own = amountsIn(lines[i]);
  if (own.length) return own[own.length - 1];
  // Label and value sometimes land on separate OCR lines.
  if (i + 1 < lines.length) {
    const next = amountsIn(lines[i + 1]);
    if (next.length && !/[a-z]{4,}/i.test(lines[i + 1].replace(/usd/i, ''))) return next[next.length - 1];
  }
  return null;
}

function validDate(y, m, d) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function findDate(text) {
  const t = text.replace(/[Oo](?=\d)/g, '0');
  let m;
  // 2026-12-17
  if ((m = t.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/))) {
    const r = validDate(+m[1], +m[2], +m[3]); if (r) return r;
  }
  // 12/17/2026, 12-17-26, 12.17.2026 (US month-first)
  for (const mm of t.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)) {
    const r = validDate(+mm[3], +mm[1], +mm[2]) || validDate(+mm[3], +mm[2], +mm[1]);
    if (r) return r;
  }
  // Dec 17, 2026 / December 17 2026
  if ((m = t.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4}|\d{2})\b/i))) {
    const r = validDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]); if (r) return r;
  }
  // 17 Dec 2026
  if ((m = t.match(/\b(\d{1,2})[\s-]+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?[\s-]+(\d{4}|\d{2})\b/i))) {
    const r = validDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]); if (r) return r;
  }
  return '';
}

const NOT_MERCHANT = /(\d{3}[\s.-]\d{3}[\s.-]\d{4})|www\.|https?:|\.com\b|\b(st|street|ave|avenue|rd|road|blvd|hwy|highway|suite|ste|dr|drive|ln|lane|pkwy|parkway|ct)\b\.?|\b(receipt|invoice|welcome|thank|store\s*#|tel|phone|fax|cashier|register|order|date|time|ga|fl|al|tn|sc|nc)\b|\b\d{5}(-\d{4})?\b/i;

export function findMerchant(lines) {
  for (const raw of lines.slice(0, 8)) {
    const line = raw.replace(/[^\w&'.\- ]/g, ' ').replace(/\s+/g, ' ').trim();
    const letters = (line.match(/[a-z]/gi) || []).length;
    if (letters < 3 || letters / line.length < 0.6) continue;
    if (NOT_MERCHANT.test(raw) || findDate(raw) || amountsIn(raw).length) continue;
    return line.length > 40 ? line.slice(0, 40).trim() : line;
  }
  return '';
}

const TOTAL_RULES = [
  { re: /grand\s*total/i, score: 5 },
  { re: /(amount|balance|total)\s*(due|paid|charged)/i, score: 4 },
  { re: /\btotal\b/i, score: 3 },
  { re: /\b(amount|amt)\b/i, score: 1 },
];
const NOT_TOTAL = /sub\s*-?\s*total|total\s*(tax|savings?|saved|discount|items?|qty|quantity|points)|items?\s*sold|change\s*due|\bchange\b|tendered|you\s*saved|tip\s*suggest|\d+%/i;

export function findTotal(lines) {
  let best = null;
  lines.forEach((line, i) => {
    if (NOT_TOTAL.test(line)) return;
    const rule = TOTAL_RULES.find((r) => r.re.test(line));
    if (!rule) return;
    const v = lastAmount(lines, i);
    if (v == null || v <= 0) return;
    if (!best || rule.score > best.score || (rule.score === best.score && v > best.value)) {
      best = { score: rule.score, value: v };
    }
  });
  if (best) return best.value;
  // Fallback: the largest amount that is not change or tendered cash.
  const all = lines.filter((l) => !/change|tender|cash\s*$/i.test(l)).flatMap(amountsIn);
  return all.length ? Math.max(...all) : null;
}

export function findLabeled(lines, re, exclude) {
  for (let i = 0; i < lines.length; i++) {
    if (re.test(lines[i]) && !(exclude && exclude.test(lines[i]))) {
      const v = lastAmount(lines, i);
      if (v != null) return v;
    }
  }
  return null;
}

export function findPayment(text) {
  const t = text.toUpperCase();
  const brands = [
    [/\bVISA\b/, 'Visa'], [/MASTER\s?CARD|\bMC\b/, 'Mastercard'],
    [/AMEX|AMERICAN\s*EXPRESS/, 'Amex'], [/DISCOVER/, 'Discover'],
    [/APPLE\s*PAY/, 'Apple Pay'], [/GOOGLE\s*PAY/, 'Google Pay'],
    [/\bDEBIT\b/, 'Debit'], [/\bCHECK\b|\bCHEQUE\b/, 'Check'], [/\bCASH\b/, 'Cash'],
  ];
  const hit = brands.find(([re]) => re.test(t));
  const last4 = t.match(/(?:\*{2,}|X{2,}|#{2,}|ENDING\s*(?:IN)?|ACCT\s*#?:?)\s*(\d{4})\b/);
  const parts = [];
  if (hit) parts.push(hit[1]);
  if (last4) parts.push(`••${last4[1]}`);
  return parts.join(' ');
}

const CATEGORY_HINTS = [
  [/shell|chevron|exxon|mobil|\bbp\b|racetrac|race trac|quiktrip|\bqt\b|circle k|speedway|marathon|valero|sunoco|citgo|gulf|murphy|pilot|love'?s|wawa|kangaroo|fuel|gasoline|unleaded|diesel/i, 'Auto & Fuel'],
  [/office depot|officemax|staples|paper|toner|ink\b/i, 'Office Supplies'],
  [/home depot|lowe'?s|menards|ace hardware|hardware|lumber|sherwin|floor & decor/i, 'Repairs & Maintenance'],
  [/mcdonald|chick-?fil|starbucks|dunkin|wendy|burger|taco|chipotle|subway|panera|pizza|grill|cafe|coffee|restaurant|kitchen|diner|bistro|bbq|wings|steak|sushi|bar\b|tavern|doordash|uber\s*eats|grubhub|gratuity|\btip\b/i, 'Meals'],
  [/usps|postal|\bups\b|fedex|dhl|postage/i, 'Postage & Shipping'],
  [/delta|southwest|american airlines|united airlines|hotel|marriott|hilton|hyatt|holiday inn|airbnb|uber|lyft|parking|toll/i, 'Travel'],
  [/at&t|verizon|t-mobile|comcast|xfinity|spectrum|georgia power|electric|water|utility|clearwave/i, 'Utilities & Phone'],
  [/adobe|microsoft|google \*|google cloud|google workspace|apple\.com|zoom|software|subscription|janeapp|jane app|mailchimp|canva/i, 'Software & Subscriptions'],
  [/walgreens|cvs|medical|henry schein|mckesson|chiro|therapy|clinic|pharmacy/i, 'Medical Supplies'],
  [/vistaprint|facebook|\bmeta\b|\bads\b|advertis|print|signs?\b|banner/i, 'Advertising & Marketing'],
  [/walmart|target|costco|sam'?s club|amazon|dollar|bj'?s/i, 'Supplies & Materials'],
];

export function guessCategory(merchant, text = '') {
  // Merchant name is the strongest signal; fall back to the whole receipt.
  for (const src of [merchant, text]) {
    const hit = src && CATEGORY_HINTS.find(([re]) => re.test(src));
    if (hit) return hit[1];
  }
  return '';
}

const AMOUNT_ONLY = /^[-$\s]*\d[\d,]*\s?[.,]\s?\d{2}\s*$/;
const isLabelOnly = (l) => /[a-z]{2,}/i.test(l) && !amountsIn(l).length;

// OCR sometimes reads a receipt as two columns: all the labels, then all the
// amounts. When a run of N amount-only lines sits next to N label-only lines,
// pair them back up into "LABEL 12.34" rows.
export function rejoinColumns(lines) {
  const out = [...lines];
  for (let i = 0; i < out.length; i++) {
    let k = 0;
    while (i + k < out.length && AMOUNT_ONLY.test(out[i + k])) k++;
    if (k < 2) continue;
    const after = out.slice(i + k, i + 2 * k);
    const before = out.slice(Math.max(0, i - k), i);
    if (after.length === k && after.every(isLabelOnly)) {
      const merged = after.map((l, j) => `${l} ${out[i + j].trim()}`);
      out.splice(i, 2 * k, ...merged);
      i += k - 1;
    } else if (before.length === k && before.every(isLabelOnly)) {
      const merged = before.map((l, j) => `${l} ${out[i + j].trim()}`);
      out.splice(i - k, 2 * k, ...merged);
      i -= 1;
    } else {
      i += k - 1;
    }
  }
  return out;
}

export function parseReceipt(text) {
  const lines = rejoinColumns(text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  const merchant = findMerchant(lines);
  const total = findTotal(lines);
  const tax = findLabeled(lines, /\b(sales\s*)?tax\b|\bhst\b|\bgst\b|\bvat\b/i, /tax\s*(id|exempt|able)|pre-?tax|before\s*tax|total\s*before/i);
  const tip = findLabeled(lines, /\btip\b|gratuity/i, /suggest|%/i);
  const subtotal = findLabeled(lines, /sub\s*-?\s*total/i);
  return {
    merchant,
    date: findDate(text),
    total,
    subtotal,
    tax,
    tip,
    payment: findPayment(text),
    category: guessCategory(merchant, text),
  };
}
