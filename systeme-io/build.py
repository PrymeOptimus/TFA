#!/usr/bin/env python3
"""Build paste-ready Systeme.io Raw HTML blocks from site/.

Systeme.io rules this respects: no <html>/<head>/<body>/<footer>/<meta>/<title>/<link>
tags inside Raw HTML; all CSS is scoped under .ai-site so it can't clash with the
editor's own styles. Run: python3 systeme-io/build.py
"""
import re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITE, OUT = ROOT / "site", ROOT / "systeme-io" / "blocks"
OUT.mkdir(parents=True, exist_ok=True)

# ---------- CSS: scope every selector under .ai-site ----------
css = (SITE / "assets/css/styles.css").read_text()
css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
DROP = (".skip", ".page", ".reveal", "html", ".hp", ".form")

def scope_sel(sel):
    sel = sel.strip()
    if sel in (":root", "body"):
        return ".ai-site"
    if sel.startswith("*"):
        return ".ai-site " + sel + ", .ai-site"
    return ".ai-site " + sel

def scope(block):
    out, i = [], 0
    while i < len(block):
        j = block.find("{", i)
        if j == -1:
            break
        head = block[i:j].strip()
        if head.startswith("@media"):
            depth, k = 1, j + 1
            while depth:
                depth += {"{": 1, "}": -1}.get(block[k], 0); k += 1
            out.append(head + " {" + scope(block[j + 1:k - 1]) + "}")
            i = k; continue
        if head.startswith("@keyframes"):
            depth, k = 1, j + 1
            while depth:
                depth += {"{": 1, "}": -1}.get(block[k], 0); k += 1
            out.append(block[i:k].strip()); i = k; continue
        k = block.find("}", j)
        body = block[j + 1:k].strip()
        sels = [s for s in head.split(",") if s.strip()]
        if not any(s.strip().startswith(DROP) for s in sels):
            out.append(", ".join(scope_sel(s) for s in sels) + " { " + body + " }")
        i = k + 1
    return "\n".join(out)

scoped = scope(css)
# The nav sits inside a Systeme.io block, where position:sticky cannot work: make it static.
scoped = scoped.replace("position: sticky; top: 0; z-index: 50;", "position: relative; z-index: 5;")
extra = """
.ai-site { font-family: var(--sans); font-size: 17px; line-height: 1.6; color: var(--text); background: var(--bg); -webkit-font-smoothing: antialiased; }
.ai-site h1, .ai-site h2, .ai-site h3 { color: var(--text); font-family: var(--sans); }
.ai-site p { line-height: 1.6; }
.ai-site .contact--sio .contact__grid { grid-template-columns: 1fr; text-align: center; max-width: 760px; margin: 0 auto; }
.ai-site .contact--sio .contact__list { justify-items: center; }
.ai-site .contact--sio { padding-bottom: 32px; }
@media (max-width: 640px) { .ai-site { font-size: 16px; } }
"""
FONTS = "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap');"

# ---------- HTML: split index.html into sections ----------
html = (SITE / "index.html").read_text()

def grab(start_pat, end_tag):
    s = re.search(start_pat, html).start()
    e = html.index(end_tag, s) + len(end_tag)
    return html[s:e]

def wrap(inner):
    return '<div class="ai-site">\n' + inner.strip() + "\n</div>\n"

nav = grab(r'<header class="nav"', "</header>").replace("<header", "<div").replace("</header>", "</div>")
hero = grab(r'<section class="hero"', "</section>")
band = grab(r'<section class="band"', "</section>")
services = grab(r'<section class="section" id="services"', "</section>")
process = grab(r'<section class="section section--alt" id="process"', "</section>")
human = grab(r'<section class="section" id="human"', "</section>")
usecases = grab(r'<section class="section section--alt" id="use-cases"', "</section>")
why = grab(r'<section class="section" id="why"', "</section>")
faq = grab(r'<section class="section section--alt" id="faq"', "</section>")
contact = grab(r'<section class="section contact" id="contact"', "</section>")
footer = grab(r'<footer class="footer"', "</footer>").replace("<footer", "<div").replace("</footer>", "</div>")
footer = footer.replace('href="/privacy.html"', 'href="/privacy"')

# Contact: keep the intro only; the Systeme.io native form goes directly below this block.
contact = re.sub(r'<form.*?</form>', '', contact, flags=re.S)
contact = contact.replace('class="section contact"', 'class="section contact contact--sio"')
contact = contact.replace("Tell us a little about your business and the tasks eating up your team's time. We will follow up to schedule a discovery call.",
                          "Tell us a little about your business and the tasks eating up your team's time. Fill out the form below and we will follow up to schedule a discovery call.")

SCRIPT = """<script>
(function(){
  var r=document.querySelectorAll('.ai-site');
  document.querySelectorAll('.ai-site #year').forEach(function(y){y.textContent=new Date().getFullYear();});
  var t=document.querySelector('.ai-site .nav__toggle'), m=document.getElementById('mobile-menu');
  if(!t||!m) return;
  function set(o){t.setAttribute('aria-expanded',String(o));t.setAttribute('aria-label',o?'Close menu':'Open menu');m.hidden=!o;}
  t.addEventListener('click',function(){set(m.hidden);});
  m.addEventListener('click',function(e){if(e.target.closest('a'))set(false);});
})();
</script>
"""

blocks = [
    ("00-styles", "<style>\n" + FONTS + "\n" + scoped + "\n" + extra + "</style>\n"),
    ("01-nav-hero", wrap(nav + "\n" + hero)),
    ("02-problem", wrap(band)),
    ("03-services", wrap(services)),
    ("04-how-it-works", wrap(process)),
    ("05-human-in-the-loop", wrap(human)),
    ("06-use-cases", wrap(usecases)),
    ("07-why-us", wrap(why)),
    ("08-faq", wrap(faq)),
    ("09-contact-intro", wrap(contact)),
    ("10-footer-and-script", wrap(footer) + SCRIPT),
]
for name, content in blocks:
    (OUT / f"{name}.html").write_text(content)

# Thank-you and privacy pages
def inner_main(fname):
    t = (SITE / fname).read_text()
    m = re.search(r'<div class="wrap">(.*?)</div>\s*</main>', t, re.S).group(1)
    return wrap('<section class="section"><div class="wrap" style="max-width:760px">' + m + "</div></section>")
(OUT / "thank-you-page.html").write_text(blocks[0][1] + inner_main("thanks.html"))
(OUT / "privacy-page.html").write_text(blocks[0][1] + inner_main("privacy.html") + wrap(footer))

# Local preview of the full homepage, with a stand-in where the native form goes
form_stub = '<div style="max-width:560px;margin:0 auto 96px;padding:28px;border:2px dashed #5B8CFF;border-radius:16px;color:#9AA4B5;text-align:center;font-family:Inter,sans-serif">Systeme.io native form element goes here</div>'
preview = "".join(c for n, c in blocks[:10]) + '<div style="background:#0B0F17">' + form_stub + "</div>" + blocks[10][1]
(ROOT / "systeme-io" / "preview.html").write_text("<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Preview</title><style>body{margin:0;background:#fff}</style></head><body>" + preview + "</body></html>")

for p in sorted(OUT.iterdir()):
    print(f"{p.name:32} {p.stat().st_size:>6} bytes")
