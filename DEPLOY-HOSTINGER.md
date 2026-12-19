# Deploying agenticinnovations.io on Hostinger

> **Status: backup only.** The live site is built on Systeme.io; see `systeme-io/README.md`. Use this guide only if you move the site back to Hostinger hosting.

Everything in `site/` goes into the domain's `public_html/` folder. It is a static site with one PHP file (`contact.php`) for the contact form. It works on any Hostinger Web/Cloud hosting plan.

## 1. Before you upload (5 min)
1. **hPanel → Emails**: create the mailbox `no-reply@agenticinnovations.io` (it sends the form) and the inbox `hello@agenticinnovations.io` (it receives leads), or use any inbox you already have.
2. Edit the top of `site/contact.php`:
   - `$TO`: the inbox that receives leads
   - `$FROM`: a mailbox on your domain

## 2. Upload: pick one method

### Option A: File Manager (fastest)
1. hPanel → **Websites → Manage → File Manager** → open `public_html/`.
2. Delete Hostinger's default `default.php` / `index.php` if present.
3. Upload `agenticinnovations-site.zip`, right-click → **Extract** into `public_html/`.
4. Confirm `index.html`, `.htaccess` and `assets/` sit directly in `public_html/` (not in a subfolder).
   *Hidden files:* turn on "Show hidden files" in File Manager settings to see `.htaccess`.

### Option B: Git auto-deploy (best for ongoing edits)
Hostinger's Git deploy copies the **whole repo** into the target folder, so move the site to its own repo first:
1. Create a repo (e.g. `agenticinnovations-site`) whose root holds the contents of `site/`.
2. hPanel → **Advanced → Git** → add the repo URL and branch, install path empty (= `public_html`).
3. Copy the webhook URL Hostinger gives you into GitHub → Repo → Settings → Webhooks so each push redeploys.

## 3. Domain and SSL
1. If the domain is registered elsewhere, point its nameservers to Hostinger (`ns1.dns-parking.com`, `ns2.dns-parking.com`), or add an A record to the IP shown in hPanel.
2. hPanel → **Security → SSL** → install the free SSL. `.htaccess` then forces HTTPS and redirects `www` to the bare domain.

## 4. Go-live checklist
- [ ] `https://agenticinnovations.io` loads with a padlock; `http://` and `www.` redirect
- [ ] Submit the contact form, confirm the email arrives (check spam the first time)
- [ ] Visit `/does-not-exist` and confirm the custom 404 page
- [ ] Share the URL in a text or Slack message and confirm the preview card image shows
- [ ] Submit `https://agenticinnovations.io/sitemap.xml` in Google Search Console
- [ ] Review `privacy.html` with counsel before relying on it

## File map
| File | Purpose |
|---|---|
| `index.html` | Homepage (all sections) |
| `contact.php` | Form handler: validation, honeypot spam trap, 30-second rate limit, header-injection guard |
| `.htaccess` | HTTPS/www redirects, security headers, compression, caching, custom 404 |
| `thanks.html`, `404.html`, `privacy.html` | Supporting pages |
| `robots.txt`, `sitemap.xml` | SEO |
| `assets/` | CSS, JS, favicon, social share image |
