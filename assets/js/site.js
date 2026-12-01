/* Durations, easings and distances are read from tokens.css. */
(() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const seen = new Map();
  const token = (n) => { if (!seen.has(n)) seen.set(n, getComputedStyle(root).getPropertyValue(n).trim()); return seen.get(n); };
  const num = (n) => parseFloat(token(n)) || 0;

  /* Hover underlines step aside so only the traveling one shows between pages */
  addEventListener('pageswap', () => root.classList.add('leaving'));
  addEventListener('pageshow', () => root.classList.remove('leaving'));

  /* Top appears once the page has scrolled a little */
  if ('IntersectionObserver' in window) {
    const mark = document.createElement('span');
    mark.className = 'away-mark';
    document.body.append(mark);
    new IntersectionObserver(([e]) => root.classList.toggle('at-top', e.isIntersecting)).observe(mark);
  }

  /* Dance and Admin: photos enter from alternate wings, one count apart. The one with farthest to go
     leads, so gaps open between neighbors instead of closing. */
  const rows = [...document.querySelectorAll('.row')];
  const showAll = () => rows.forEach((r) => r.classList.remove('waiting'));
  const show = (r) => {
    r.classList.remove('waiting');
    setTimeout(() => r.classList.add('settled'), num('--dur-reveal') + r.children.length * num('--stagger') + 100);
  };
  rows.forEach((r, n) => {
    const right = n % 2, last = r.children.length - 1;
    r.style.setProperty('--wing', right ? 1 : -1);
    [...r.children].forEach((c, i) => c.style.setProperty('--i', right ? i : last - i));
  });
  if (rows.length && 'IntersectionObserver' in window && !calm.matches) {
    let alive = false;
    const io = new IntersectionObserver((entries) => {
      alive = true;
      entries.forEach((e) => { if (e.isIntersecting || e.boundingClientRect.bottom < 0) { show(e.target); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px' });
    const below = rows.map((r) => innerHeight > 0 && r.getBoundingClientRect().top > innerHeight); /* read everything first, then write; a page loaded unseen never waits */
    rows.forEach((r, n) => { if (below[n]) { r.classList.add('waiting'); io.observe(r); } else r.classList.add('settled'); });
    setTimeout(() => { if (!alive) showAll(); }, 1500);
    addEventListener('error', showAll);
    addEventListener('beforeprint', showAll);
    calm.addEventListener('change', showAll);
  }

  /* Landing: starbursts drift in canon. Each follows the visitor a little later than the last,
     measured in time, so it looks the same on 60 and 120 Hz screens. Nothing runs at rest. */
  const portrait = document.querySelector('.portrait');
  if (portrait) {
    /* The stars draw on every arrival. A page the browser kept and brings back needs them started again. */
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      root.classList.remove('draw'); void portrait.offsetWidth; root.classList.add('draw');
    });
    const far = num('--drift-scroll'), near = num('--drift-hover'), lag = num('--lag'), count = num('--lag-count');
    const stars = [...portrait.querySelectorAll('.star')].map((el, n) => ({ el, depth: +el.dataset.depth, turn: +el.dataset.turn, tau: lag + n * count, x: 0, y: 0, s: 0 }));
    const aim = { x: 0, y: 0, s: 0 };
    let last = 0, ticking = false;
    const step = (t) => {
      const dt = Math.min(50, t - last || 16); last = t;
      let moving = false;
      stars.forEach((p) => {
        const k = 1 - Math.exp(-dt / p.tau);
        for (const a in aim) { const d = aim[a] - p[a]; if (Math.abs(d) > 0.002) { p[a] += d * k; moving = true; } else p[a] = aim[a]; }
        p.el.style.transform = `translate(${(p.x * near * p.depth).toFixed(2)}px, ${(p.y * near * p.depth - p.s * far * p.depth).toFixed(2)}px) rotate(${((p.s * 9 + p.x * 3) * p.turn).toFixed(2)}deg)`;
      });
      ticking = moving && !calm.matches;
      if (ticking) requestAnimationFrame(step);
    };
    const wake = () => { if (!ticking && !calm.matches) { ticking = true; last = performance.now(); requestAnimationFrame(step); } };
    const rest = () => { aim.x = aim.y = aim.s = 0; stars.forEach((p) => { p.x = p.y = p.s = 0; p.el.style.transform = ''; }); };
    const onScroll = () => { if (portrait.getBoundingClientRect().bottom < -200) return; aim.s = Math.max(-1, Math.min(1, scrollY / innerHeight)); wake(); };
    addEventListener('scroll', onScroll, { passive: true });
    portrait.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const b = portrait.getBoundingClientRect();
      aim.x = ((e.clientX - b.left) / b.width - 0.5) * 2; aim.y = ((e.clientY - b.top) / b.height - 0.5) * 2; wake();
    });
    portrait.addEventListener('pointerleave', () => { aim.x = aim.y = 0; wake(); });
    calm.addEventListener('change', rest);
    if (scrollY) onScroll();
  }

  /* Photo and video viewer. Without it, cards are plain links to the files. */
  const cards = [...document.querySelectorAll('a.card')];
  if (!cards.length || !window.HTMLDialogElement) return;
  const dlg = document.createElement('dialog');
  dlg.className = 'viewer';
  dlg.innerHTML = '<div class="shade"></div><div class="stage"></div><div class="bar"><button class="btn" data-go="-1" type="button">Previous</button><button class="btn" data-go="1" type="button">Next</button><button class="btn" data-close type="button">Close</button></div>';
  document.body.append(dlg);
  const stage = dlg.querySelector('.stage'), shade = dlg.querySelector('.shade');
  const bar = dlg.querySelector('.bar');
  let group = [], at = 0, current = null, closing = false, timer = 0;
  /* A photo opened before its row arrived (by keyboard, or by Next) is simply in place */
  const settle = (c) => { const r = c.closest('.row.waiting'); if (r) { r.classList.remove('waiting'); r.classList.add('settled'); } };
  const isVideo = (c) => c.classList.contains('video');

  const build = (card) => {
    const w = +card.dataset.w, h = +card.dataset.h;
    settle(card);
    const box = stage.getBoundingClientRect(), k = Math.min(box.width / w, box.height / h, isVideo(card) ? 1.5 : 1);
    let el;
    if (isVideo(card)) {
      el = document.createElement('video');
      Object.assign(el, { src: card.href, controls: true, playsInline: true, preload: 'metadata' });
      el.setAttribute('aria-label', card.dataset.label || 'Video');
    } else {
      const thumb = card.querySelector('img');
      el = new Image();
      el.src = thumb.naturalWidth ? thumb.currentSrc : large(card); el.alt = thumb.alt;
      const full = new Image(), img = el;
      full.src = large(card);
      full.decode().then(() => { img.src = full.src; ready(card); }).catch(() => {});
    }
    el.style.width = Math.round(w * k) + 'px'; el.style.height = Math.round(h * k) + 'px';
    stage.append(el);
    dlg.setAttribute('aria-label', isVideo(card) ? 'Video' : 'Photo');
    dlg.querySelectorAll('[data-go]').forEach((b) => { b.hidden = group.length < 2; });
    cards.forEach((c) => c.classList.toggle('lifted', c === card && !isVideo(c)));
    return (current = el);
  };

  /* The large file in the format this browser is already using. The photo itself may not
     have loaded yet (reached by Next or keyboard), so ask whether any photo on the page has. */
  let usesAvif = false;
  const avif = () => usesAvif || (usesAvif = [...document.images].some((i) => i.naturalWidth && /\.avif$/.test(i.currentSrc)));
  const large = (c) => (avif() ? c.href.replace(/\.jpg$/, '.v2.avif') : c.href);
  /* Once a photo is fully shown, fetch the next so Next is instant */
  const ready = (c) => {
    const next = group[(group.indexOf(c) + 1) % group.length];
    if (next && next !== c && !isVideo(next) && !navigator.connection?.saveData) new Image().src = large(next);
  };

  /* Where the photo lives on the page, as a transform from where it is shown */
  const place = (card, el) => {
    const a = card.getBoundingClientRect(), b = el.getBoundingClientRect();
    const k = isVideo(card) ? Math.min(a.width / b.width, a.height / b.height) : a.width / b.width;
    return { transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${Math.max(0.05, k)})`, opacity: isVideo(card) ? 0 : 1 };
  };
  const HOME = { transform: 'none', opacity: 1 };
  const move = (el, frames, dur, ease = '--ease-out') => el.animate(frames, { duration: num(dur), easing: token(ease) || 'ease', fill: 'both' });
  const fade = (el, a, b, dur = '--dur-fade') => move(el, [{ opacity: a }, { opacity: b }], dur, '');
  /* Take over from wherever an interrupted movement had got to */
  const halt = (el) => {
    const c = getComputedStyle(el), from = { transform: c.transform === 'none' ? 'none' : c.transform, opacity: c.opacity };
    el.getAnimations().forEach((a) => a.cancel());
    return from;
  };

  const open = (card) => {
    if (dlg.open) return;
    closing = false;
    group = [...card.closest('.media, .pair').querySelectorAll('a.card')].filter((c) => isVideo(c) === isVideo(card));
    at = group.indexOf(card);
    [shade, bar].forEach(halt);
    dlg.showModal(); root.classList.add('viewing');
    const el = build(card);
    dlg.querySelector('[data-close]').focus({ preventScroll: true });
    if (calm.matches) { fade(el, 0, 1); fade(shade, 0, 1); fade(bar, 0, 1); }
    else {
      move(el, [place(card, el), HOME], '--dur-open');
      fade(shade, 0, 1, '--dur-hover'); fade(bar, 0, 1, '--dur-open');
    }
    if (isVideo(card)) { const p = el.play(); if (p) p.catch(() => {}); }
  };
  const finish = () => {
    clearTimeout(timer);
    if (!root.classList.contains('viewing')) return;
    root.classList.remove('viewing'); closing = false; current = null;
    cards.forEach((c) => c.classList.remove('lifted'));
    stage.replaceChildren(); if (dlg.open) dlg.close();
    [shade, bar].forEach(halt);
    const c = group[at]; if (c) { c.classList.add('landed'); c.addEventListener('pointerleave', () => c.classList.remove('landed'), { once: true }); c.focus({ preventScroll: true }); }
  };
  const close = () => {
    if (closing || !dlg.open) return; closing = true;
    const el = current, card = group[at];
    if (!el || !card) return finish();
    if (el.pause) el.pause();
    stage.querySelectorAll('.going').forEach((g) => g.remove());
    const was = halt(shade).opacity, barWas = halt(bar).opacity;
    const from = halt(el);
    let a;
    if (calm.matches) a = fade(el, from.opacity, 0);
    else { const r = card.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) card.scrollIntoView({ block: 'center', behavior: 'instant' }); /* never move the page if its place is in view */ a = move(el, [from, place(card, el)], '--dur-close'); }
    fade(shade, was, 0, calm.matches ? '--dur-fade' : '--dur-close'); fade(bar, barWas, 0);
    a.onfinish = finish; timer = setTimeout(() => { if (a.playState !== 'paused') finish(); }, num('--dur-close') + 120); /* a fallback, except while someone is inspecting it paused */
  };
  /* Next and previous: one steps out as the other steps in */
  const go = (d) => {
    if (closing) return;
    stage.querySelectorAll('.going').forEach((g) => g.remove());
    const old = current, shift = `${d * num('--step')}px`;
    at = (at + d + group.length) % group.length;
    if (old) {
      const from = halt(old);
      if (old.pause) old.pause();
      old.classList.add('going'); old.setAttribute('aria-hidden', 'true');
      const out = calm.matches ? fade(old, from.opacity, 0) : move(old, [from, { transform: `translateX(${-d * num('--step')}px)`, opacity: 0 }], '--dur-leave', '--ease-in');
      out.onfinish = () => old.remove();
    }
    const el = build(group[at]);
    if (calm.matches) fade(el, 0, 1); else move(el, [{ opacity: 0, transform: `translateX(${shift})` }, HOME], '--dur-page');
  };
  cards.forEach((c) => c.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(c); }));
  dlg.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.go) go(+b.dataset.go);
    else if (b || e.target === stage || e.target === shade || e.target === dlg) close();
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dlg.addEventListener('close', () => { if (!dlg.open) finish(); }); /* however it closed, always clean up */
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.fullscreenElement) { e.preventDefault(); close(); return; } if (group.length < 2 || e.target.tagName === 'VIDEO') return; if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); });
})();
