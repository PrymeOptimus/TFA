# AgenticInnovations.io on Systeme.io

Systeme.io's public API only handles contacts, tags and custom fields. It cannot create pages, so the site is assembled in the Systeme.io editor from paste-ready **Raw HTML** blocks in `blocks/`. Every block follows Systeme.io's rules: no `<html>`, `<head>`, `<body>`, `<footer>`, `<meta>`, `<title>` or `<link>` tags. All styling is scoped under `.ai-site`, so it won't clash with the editor's own styles.

The contact form uses **Systeme.io's native form element**, so leads land straight in your Systeme.io contacts and can trigger tags, emails and automations. That replaces `contact.php` from the Hostinger version.

Time: about 30–45 minutes.

---

## 1. Create the website
1. **Websites → Create** (or **Funnels → Create** with goal "Build audience"). Pick a **blank** template.
2. Name the homepage `Home`.

## 2. Build the homepage
For **each block, in order**:
1. Add a new **Section**. In section settings: **width = full width**, **padding = 0** on all sides, **background = #0B0F17**.
2. Inside it, add a **Raw HTML** element and paste the whole file contents.

| # | File | Notes |
|---|---|---|
| 1 | `00-styles.html` | Page styles. It renders nothing visible, which is expected. It must be the **first** block. |
| 2 | `01-nav-hero.html` | Top menu and hero |
| 3 | `02-problem.html` | |
| 4 | `03-services.html` | |
| 5 | `04-how-it-works.html` | |
| 6 | `05-human-in-the-loop.html` | |
| 7 | `06-use-cases.html` | |
| 8 | `07-why-us.html` | |
| 9 | `08-faq.html` | |
| 10 | `09-contact-intro.html` | Contact headline |
| 11 | **Native Form element** | See step 3 |
| 12 | `10-footer-and-script.html` | Footer and the mobile-menu script. Keep it **last**. |

Tip: you can put blocks 2–9 in one section if you prefer, but keep `00-styles` above everything.

## 3. The contact form (native)
In a full-width section, background `#0B0F17`, padding top 0 / bottom 96px, add a **Form** element directly under block 10:
- Fields: **First name** (required), **Email** (required), **Phone number**, and a custom field **"What repetitive work would you like to hand off?"** (create it under *Contacts → Custom fields*, type *textarea*).
- Max width about 560px, centered.
- Field background `#0B0F17`, border `#2A3242`, text `#E8ECF3`, corner radius 10px.
- Button: text **Request a discovery call**, background `#5B8CFF`, text white, radius 999px (fully rounded), full width.
- On submit: **redirect to the Thank-you page** (step 4).
- Optional automation: add tag `discovery-call-request` and send yourself a notification email (*Automations → Rules*).

Every "Book a discovery call" button already links to `#contact`, so all of them scroll to this form.

## 4. Extra pages
| Page | Slug | Content |
|---|---|---|
| Thank you | `thank-you` | One full-width section, padding 0, Raw HTML with `thank-you-page.html` |
| Privacy | `privacy` | One full-width section, padding 0, Raw HTML with `privacy-page.html` (the footer links to `/privacy`) |

## 5. Page settings (SEO panel)
Set these in each page's settings. Raw HTML can't hold meta tags.
- **Title:** `Agentic Innovations | AI Agents That Do the Repetitive Work`
- **Description:** `Agentic Innovations designs, builds, and supports AI agents that take on the repetitive work in your business and bring your people in when it matters.`
- **Social image:** upload `../site/assets/img/og-image.png` (1200×630)
- **Favicon:** upload the favicon (convert `../site/assets/img/favicon.svg` to a 512×512 PNG if Systeme.io requires PNG)

## 6. Custom domain (agenticinnovations.io → Systeme.io)
This is the live host. Follow Systeme.io's own guide for Hostinger-managed domains: https://help.systeme.io/article/4262-how-to-connect-your-hostinger-domain-to-systeme-io

1. **Systeme.io:** profile picture → *Settings → Custom domain → Add domain*. Enter `www.agenticinnovations.io`. Systeme.io shows **two CNAME records** that are unique to your domain. Copy them exactly.
2. **Hostinger hPanel → Domains → agenticinnovations.io → DNS / Nameservers → DNS records:**
   - First add the **CAA records** listed in the Systeme.io Hostinger guide. They let Systeme.io issue your SSL certificate.
   - Add the two CNAME records from step 1.
   - Delete the existing **A records** for `@` and `www` that point to Hostinger hosting. They conflict with Systeme.io.
   - Follow the guide's instructions for the bare domain (`agenticinnovations.io` without www) so it reaches the site too.
   - **Do NOT touch MX, SPF/TXT or DKIM records.** Those run your email. Deleting them breaks your inbox.
3. Back in Systeme.io, wait for the domain to show as verified. DNS can take **24–48 hours**. Then assign the website to the domain.
4. Stuck? Systeme.io support will connect the domain for you at no charge: https://systeme.io/free-dns-setup

After the switch, the Hostinger version in `site/` is not served. Keep it as a backup, and cancel the Hostinger web hosting plan only if you don't use it for anything else (domain registration and email can stay at Hostinger).

## 7. Go-live checklist
- [ ] Preview on desktop **and** mobile; tap the menu icon on mobile
- [ ] Submit the form; confirm the contact appears in Systeme.io and you land on `/thank-you`
- [ ] Every "Book a discovery call" button scrolls to the form
- [ ] Footer "Privacy" opens `/privacy`
- [ ] Share the URL in a text message and check the preview card

## Editing later
Change copy in `../site/index.html` (the single source), then run:

```bash
python3 systeme-io/build.py
```

Re-paste only the blocks that changed. `preview.html` shows the assembled homepage locally.
