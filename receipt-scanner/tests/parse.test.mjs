import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReceipt, findDate, amountsIn } from '../js/parse.js';

test('gas station receipt', () => {
  const r = parseReceipt(`RACETRAC #512
2345 Eisenhower Pkwy
Macon, GA 31206
(478) 555-0199
12/14/2026 07:42 AM
UNLEADED 11.204 G @ 2.899
FUEL TOTAL 32.48
SUBTOTAL 32.48
TAX 0.00
TOTAL $32.48
VISA ************4417
APPROVED`);
  assert.equal(r.merchant, 'RACETRAC 512');
  assert.equal(r.date, '2026-12-14');
  assert.equal(r.total, 32.48);
  assert.equal(r.tax, 0);
  assert.equal(r.payment, 'Visa ••4417');
  assert.equal(r.category, 'Auto & Fuel');
});

test('office supply receipt with subtotal, tax, change', () => {
  const r = parseReceipt(`Office Depot
Store 2241
www.officedepot.com
Dec 3, 2026
PRINTER PAPER 3PK     24.99
TONER BLACK          89.99
SUBTOTAL            114.98
SALES TAX 8%          9.20
TOTAL               124.18
CASH TENDERED       140.00
CHANGE DUE           15.82`);
  assert.equal(r.merchant, 'Office Depot');
  assert.equal(r.date, '2026-12-03');
  assert.equal(r.subtotal, 114.98);
  assert.equal(r.tax, 9.2);
  assert.equal(r.total, 124.18);
  assert.equal(r.payment, 'Cash');
  assert.equal(r.category, 'Office Supplies');
});

test('restaurant with tip and amount on next line, OCR comma decimals', () => {
  const r = parseReceipt(`THE ROOKERY
543 Cherry St
Macon GA
Server: Tasha   Table 12
11-30-26 8:15PM
2 Burger 28,00
Subtotal 28,00
Tax 2,24
Tip 6.00
Amount Due
36.24
MASTERCARD XXXX1234`);
  assert.equal(r.merchant, 'THE ROOKERY');
  assert.equal(r.date, '2026-11-30');
  assert.equal(r.total, 36.24);
  assert.equal(r.tip, 6);
  assert.equal(r.payment, 'Mastercard ••1234');
});

test('grand total beats total; total savings ignored', () => {
  const r = parseReceipt(`Walmart
Save money. Live better.
ITEMS SOLD 4
TOTAL SAVINGS 99.00
TOTAL 50.00
FEE 2.00
GRAND TOTAL 52.00
2026-01-05`);
  assert.equal(r.total, 52);
  assert.equal(r.date, '2026-01-05');
  assert.equal(r.category, 'Supplies & Materials');
});

test('dates and amounts helpers', () => {
  assert.equal(findDate('17 Dec 2026'), '2026-12-17');
  assert.equal(findDate('13/02/2026'), '2026-02-13');
  assert.equal(findDate('no date'), '');
  assert.deepEqual(amountsIn('1,234.56 and $7.10 and 15%'), [1234.56, 7.1]);
});

test('rejoins label and amount columns split by OCR', () => {
  const r = parseReceipt(`OFFICE DEPOT
12/09/2026
54.99
89.99
COPY PAPER 10RM
BLACK TONER
151.47
10.60
162.07
SUBTOTAL
SALES TAX 7%
TOTAL
VISA`);
  assert.equal(r.subtotal, 151.47);
  assert.equal(r.tax, 10.6);
  assert.equal(r.total, 162.07);
});
