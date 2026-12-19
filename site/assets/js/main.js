(function () {
  'use strict';

  // Year
  var y = document.getElementById('year');
  if (y) y.textContent = new Date().getFullYear();

  // Sticky nav border
  var nav = document.querySelector('.nav');
  var onScroll = function () { nav && nav.classList.toggle('is-scrolled', window.scrollY > 8); };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu
  var toggle = document.querySelector('.nav__toggle');
  var menu = document.getElementById('mobile-menu');
  if (toggle && menu) {
    var setOpen = function (open) {
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
      menu.hidden = !open;
    };
    toggle.addEventListener('click', function () { setOpen(menu.hidden); });
    menu.addEventListener('click', function (e) { if (e.target.closest('a')) setOpen(false); });
  }

  // Reveal on scroll
  var targets = document.querySelectorAll('.section__head, .card, .step, .hitl__row, .why__item, .faq details, .form, .band__grid');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('is-in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px' });
    targets.forEach(function (el) { el.classList.add('reveal'); io.observe(el); });
  }

  // Contact form (AJAX with graceful fallback to normal POST)
  var form = document.getElementById('contact-form');
  if (!form) return;
  var status = form.querySelector('.form__status');
  var btn = form.querySelector('button[type="submit"]');
  var emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    status.className = 'form__status';
    status.textContent = '';

    var invalid = [];
    ['name', 'email', 'message'].forEach(function (n) {
      var f = form.elements[n];
      var bad = !f.value.trim() || (n === 'email' && !emailRe.test(f.value.trim()));
      f.classList.toggle('is-invalid', bad);
      if (bad) invalid.push(f);
    });
    if (invalid.length) {
      status.classList.add('err');
      status.textContent = 'Please complete your name, a valid email, and a short description.';
      invalid[0].focus();
      return;
    }

    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = 'Sending...';

    fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { 'Accept': 'application/json' }
    })
      .then(function (r) { return r.json().catch(function () { return { ok: r.ok }; }); })
      .then(function (data) {
        if (data && data.ok) {
          form.reset();
          status.classList.add('ok');
          status.textContent = 'Thanks! We received your request and will be in touch shortly.';
        } else {
          throw new Error((data && data.error) || 'Send failed');
        }
      })
      .catch(function () {
        status.classList.add('err');
        status.textContent = 'Something went wrong sending your message. Please try again in a moment.';
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = label;
      });
  });
})();
