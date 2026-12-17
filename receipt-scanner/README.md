# Receipt Scanner

A phone app for iPhone and Android that photographs receipts, reads them, and organizes them into a spreadsheet you can import into QuickBooks, Xero, Wave, Excel or Google Sheets.

It is an installable web app (PWA). It installs from the browser, needs no app store, and runs offline once installed.

## What it does

| Step | How |
|---|---|
| **Scan** | Tap the orange **Scan** button and photograph the receipt. You can also upload several existing photos at once. |
| **Auto-read** | On-device OCR fills in the merchant, date, total, tax, tip, payment method and a suggested category. |
| **Review** | Check the fields, then pick a **Business/Entity** and **Category**. Add a note on the purpose. Tap **Save**, or **Save & scan next** to process a stack quickly. |
| **Learn** | It remembers each merchant's category and business, so repeat vendors fill in automatically. |
| **Organize** | Receipts are grouped by month with totals, and you can search and filter by business and status. Statuses are *Needs review*, *Ready* and *Exported*. It also warns about duplicates. |
| **Export** | See the export formats below. Each export can cover a date range or a single business. It can also mark the receipts it exported, so nothing gets entered twice. |
| **Manual entry** | The **Copy** chips copy the date, merchant, amount, category or the whole row, ready to paste into any accounting website. |

### Export formats

| Button | File | Use it for |
|---|---|---|
| Spreadsheet | CSV, every field | Excel, Google Sheets (File → Import), or your bookkeeper |
| Receipts ZIP | Photos + CSV | Year-end and audit backup; photo filenames match the spreadsheet rows |
| QuickBooks / Wave | `Date, Description, Amount` CSV (expenses negative) | QuickBooks Online → Banking → Upload from file; Wave → Transactions → Upload a bank statement |
| Xero | Xero bank statement CSV | Xero → Bank account → Import a statement |

Tip: export one business at a time when each entity has its own books.

## Privacy

- Receipt photos and data are stored **only on the phone** (in the browser's IndexedDB storage). Nothing is uploaded anywhere.
- OCR runs on the device using a self-hosted copy of [Tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0), with no third-party servers involved.
- Because the data is only on the phone, use **Export → Download backup** regularly. Save the backup to iCloud Drive, Google Drive or email. **Restore backup** moves everything to a new phone.

## Install on a phone

The app has to be served over HTTPS. This repo deploys it to GitHub Pages with `.github/workflows/deploy-receipt-scanner.yml` whenever `main` changes. The workflow runs the parser tests first.

One-time setup: **Repo Settings → Pages → Build and deployment → Source: GitHub Actions**.

Address: `https://prymeoptimus.github.io/TFA/`

- **iPhone (Safari):** open the address → **Share** → **Add to Home Screen**
- **Android (Chrome):** open the address → tap **Install app** in the header (or ⋮ → **Install app**)

After it is installed, it opens full-screen like a native app and works with no signal.

## Customize

Under **Settings** you can edit:

- **Businesses/Entities**: prefilled with Total Fuze, D2D Properties, Lois Taylor Institute, Campaign HD 143 and Personal
- **Categories**: rename them to match your chart of accounts, so imports map cleanly
- **Default business** for new receipts

## Develop

```bash
cd receipt-scanner
python3 -m http.server 8000      # then open http://localhost:8000
node --test tests/parse.test.mjs # parser unit tests
```

Plain HTML, CSS and JS modules, with no build step.

| File | Role |
|---|---|
| `js/app.js` | UI and flows |
| `js/parse.js` | OCR text → fields (unit-tested) |
| `js/ocr.js` | Tesseract wrapper and image cleanup |
| `js/db.js` | IndexedDB storage |
| `js/export.js` | CSV formats and ZIP writer |
| `sw.js` | Offline cache |
| `vendor/tesseract/` | OCR engine (tesseract.js 7, LSTM cores, English `best_int` model) |

If you change app files, bump `VERSION` in `sw.js` so installed phones pick up the update.

## Known limits

- OCR accuracy depends on the photo. Use a flat receipt, good light and fill the frame. Faded thermal paper may need manual fixes, and every scan lands in *Needs review* for that reason.
- Exports are files you import; there is no direct live sync into QuickBooks or Xero. That needs OAuth app registration with each provider and a small backend, which is a possible phase 2.
- iOS can clear website storage for sites that are not installed. **Install to the Home Screen** and keep backups.
