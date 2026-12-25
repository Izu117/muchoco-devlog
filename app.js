(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  var MEDIA_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/;
  var ID_RE = /^[a-z0-9][a-z0-9-]*$/i;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    stage: $('entry-stage'),
    layout: $('entry-layout'),
    heroStage: $('hero-stage'),
    archive: $('archive-section'),
    archiveBtn: $('archive-btn'),
    archiveBtnCount: $('archive-btn-count'),
    archiveHeading: $('archive-heading'),
    archiveCount: $('archive-count'),
    grid: $('archive-grid'),
    state: $('state-panel'),
    stateTitle: $('state-title'),
    stateText: $('state-text'),
    stateReload: $('state-reload'),
    heroFrame: $('hero-frame'),
    heroZoom: $('hero-zoom'),
    heroZoomBtn: $('hero-zoom-btn'),
    heroImg: $('hero-img'),
    heroFb: $('hero-fallback'),
    heroNote: $('hero-note'),
    heroOpen: $('hero-open'),
    extra: $('entry-extra'),
    extraFrame: $('extra-frame'),
    extraImg: $('extra-img'),
    extraFb: $('extra-fallback'),
    extraCaption: $('extra-caption-text'),
    extraOpen: $('extra-open'),
    prev: $('prev-btn'),
    next: $('next-btn'),
    daySelect: $('day-select'),
    topCounter: $('top-counter'),
    footerPrev: $('footer-prev-btn'),
    footerNext: $('footer-next-btn'),
    footerCounter: $('footer-counter'),
    dayBadge: $('day-badge'),
    dayLabel: $('day-label'),
    date: $('entry-date'),
    version: $('entry-version'),
    title: $('entry-title'),
    summary: $('entry-summary'),
    changesBox: $('changes-box'),
    changes: $('entry-changes'),
    tocAside: $('toc-aside'),
    tocNav: $('toc-nav'),
    hlSection: $('highlights-section'),
    hlCount: $('highlights-count'),
    hlList: $('highlights-list'),
    minorSection: $('minor-section'),
    minorDetails: $('minor-details'),
    minorCount: $('minor-count'),
    minorList: $('minor-list'),
    qBox: $('entry-question-box'),
    q: $('entry-question'),
    home: $('home'), // absent on a cached older page
    copyBtn: $('copy-btn'),
    copyLabel: $('copy-label'),
    copyIcon: $('copy-icon'),
    copyStatus: $('copy-status'),
    video: $('video-link'),
    download: $('download-link'),
    brand: $('brand-link'),
    skip: $('skip-link'),
    lb: $('lightbox'),
    lbImg: $('lightbox-img'),
    lbTitle: $('lightbox-title'),
    lbCaption: $('lightbox-caption'),
    lbCounter: $('lightbox-counter'),
    lbPrev: $('lightbox-prev'),
    lbNext: $('lightbox-next'),
    lbOpen: $('lightbox-open'),
    lbClose: $('lightbox-close')
  };

  var entries = [];
  var cards = [];
  var hlCards = [];
  var tocLinks = [];
  var galleryItems = [];
  var lbIndex = 0;
  var lbReqSeq = 0;
  var lbTrigger = null;
  var lbFb = node('div', 'lightbox-fallback');
  lbFb.setAttribute('role', 'alert');
  lbFb.hidden = true;
  if (el.lbImg && el.lbImg.parentNode) {
    el.lbImg.parentNode.insertBefore(lbFb, el.lbImg.nextSibling);
  }
  var current = -1;
  var renderToken = 0;
  var imgReqSeq = 0;
  var pendingFocus = false;
  var videoObserver = null;
  var tocObserver = null;
  var dayCopy = null;

  /* ---------- helpers ---------- */
  var rootEl = document.documentElement;
  // Effects are on for every visitor (Owner decision, 2026-12-25). ?fx=lite gives a still page, used by QA.
  rootEl.dataset.fx = /[?&]fx=lite\b/.test(window.location.search) ? 'lite' : 'full';
  function reduceMotion() { return rootEl.dataset.fx !== 'full'; }
  function scrollBehavior() { return reduceMotion() ? 'auto' : 'smooth'; }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }

  function formatDate(s) {
    if (typeof s !== 'string' || !DATE_RE.test(s)) return null;
    var p = s.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    var t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return MONTHS[m - 1] + ' ' + d + ', ' + y;
  }
  function formatTime(sec) {
    if (!isFinite(sec) || sec < 0) return '0:00';
    var whole = Math.floor(sec);
    var m = Math.floor(whole / 60);
    var s = whole % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function plain(note) { return str(note).replace(/^Build [^·]+(· |$)/, ''); }
  function posInt(v) {
    return typeof v === 'number' && isFinite(v) && v > 0 && Math.floor(v) === v ? v : null;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayLabel(day) { return posInt(day) ? 'Day ' + pad2(day) : ''; }
  function safeMedia(v) {
    if (typeof v !== 'string' || !MEDIA_RE.test(v) || v.indexOf('..') !== -1 || v.indexOf('//') !== -1) return null;
    return './' + v;
  }
  function safeId(v) { return typeof v === 'string' && ID_RE.test(v) ? v : null; }
  function safeVideoUrl(v) {
    var t = str(v);
    if (!/^https:\/\//i.test(t)) return null;
    try {
      var u = new URL(t);
      return u.protocol === 'https:' ? u.href : null;
    } catch (e) { return null; }
  }
  function canonicalUrl(hashValue) {
    var base = new URL('./', window.location.href);
    base.search = '';
    base.hash = hashValue ? '#' + hashValue : '';
    return base.href;
  }

  function icon(name, cls) {
    var s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('class', cls || 'ic');
    s.setAttribute('aria-hidden', 'true');
    s.setAttribute('focusable', 'false');
    var u = document.createElementNS(SVG_NS, 'use');
    u.setAttribute('href', '#i-' + name);
    s.appendChild(u);
    return s;
  }
  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function hideLink(link) {
    link.removeAttribute('href');
    link.hidden = true;
  }
  function makeCaptionLink(label) {
    var a = node('a', 'caption-link');
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.append(icon('external'), node('span', null, label));
    return a;
  }

  /* ---------- images ---------- */
  function fillFallback(fb, alt, msg) {
    fb.replaceChildren(icon('image-off'), node('span', 'fb-title', msg));
    if (alt) fb.appendChild(node('span', 'fb-alt', alt));
  }
  function loadImage(img, fb, item, link, msg) {
    var reqId = String(++imgReqSeq);
    img.dataset.reqId = reqId;
    var src = safeMedia(item.image);
    img.dataset.entryDate = item.date;
    img.onload = function () {
      if (img.dataset.reqId !== reqId) return;
      img.hidden = false;
      fb.hidden = true;
    };
    fb.hidden = true;
    img.hidden = false;
    function fail() {
      if (img.dataset.reqId !== reqId) return;
      if (link) hideLink(link);
      img.hidden = true;
      fillFallback(fb, item.alt, msg || 'Image unavailable right now');
      fb.hidden = false;
    }
    img.onerror = fail;
    if (!src) { img.removeAttribute('src'); fail(); return; }
    if (link) {
      link.href = src;
      link.hidden = false;
    }
    img.alt = item.alt;
    img.src = src;
    if (img.complete && img.naturalWidth === 0) fail();
  }

  /* ---------- data ---------- */
  function normalizeHighlight(h) {
    if (!h || typeof h !== 'object') return null;
    var id = safeId(h.id);
    var title = str(h.title);
    if (!id || !title) return null;
    var bullets = Array.isArray(h.bullets) ? h.bullets.filter(function (b) {
      return typeof b === 'string' && b.trim();
    }).map(function (b) { return b.trim(); }) : [];
    return {
      id: id,
      version: str(h.version),
      label: str(h.label),
      title: title,
      text: str(h.text),
      bullets: bullets,
      caveat: str(h.caveat),
      featured: h.featured === true || h.wide === true,
      technical: h.technical === true,
      mediaNote: str(h.mediaNote),
      image: h.image,
      video: typeof h.video === 'string' && h.video.trim() ? h.video : null,
      poster: h.poster,
      width: posInt(h.width),
      height: posInt(h.height),
      alt: str(h.alt)
    };
  }

  // Optional hero extra: one figure that slips away on hover. Box is x, y, w, h in percent.
  function normalizeDecoy(d) {
    if (!d || typeof d !== 'object' || !safeMedia(d.cutout) || !safeMedia(d.empty)) return null;
    if (!Array.isArray(d.box) || d.box.length !== 4) return null;
    if (!d.box.every(function (n) { return typeof n === 'number' && n >= 0 && n <= 100; })) return null;
    return { cutout: d.cutout, empty: d.empty, box: d.box };
  }

  function normalize(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    if (!formatDate(raw.date) || !str(raw.title)) return null;
    var extra = raw.extra;
    var seen = new Set();
    var highlights = Array.isArray(raw.highlights) ? raw.highlights.map(normalizeHighlight).filter(function (h) {
      if (!h || seen.has(h.id)) return false;
      seen.add(h.id);
      return true;
    }) : [];
    var minor = Array.isArray(raw.minor) ? raw.minor.map(function (m) {
      if (!m || typeof m !== 'object' || !str(m.text)) return null;
      return { version: str(m.version), text: str(m.text) };
    }).filter(Boolean) : [];
    return {
      index: index,
      day: (typeof raw.day === 'number' && isFinite(raw.day)) ? raw.day : null,
      date: raw.date,
      version: str(raw.version),
      heroVersion: str(raw.heroVersion),
      heroCaption: str(raw.heroCaption),
      title: str(raw.title),
      summary: str(raw.summary),
      image: raw.image,
      width: posInt(raw.width),
      height: posInt(raw.height),
      alt: str(raw.alt),
      decoy: normalizeDecoy(raw.decoy),
      changes: Array.isArray(raw.changes) ? raw.changes.filter(function (c) {
        return typeof c === 'string' && c.trim();
      }).map(function (c) { return c.trim(); }) : [],
      highlights: highlights,
      minor: minor,
      question: str(raw.question),
      video: safeVideoUrl(raw.video),
      download: safeVideoUrl(raw.download),
      extra: extra && typeof extra === 'object' && !Array.isArray(extra) && Object.keys(extra).length > 0 ? {
        image: extra.image, width: posInt(extra.width), height: posInt(extra.height),
        alt: str(extra.alt), caption: str(extra.caption)
      } : null
    };
  }

  function dayNum(e) { return e.day == null ? -Infinity : e.day; }

  function prepare(list) {
    var byDate = new Map();
    var dups = new Set();
    list.forEach(function (raw, i) {
      var e = normalize(raw, i);
      if (!e) return;
      var prev = byDate.get(e.date);
      if (prev) {
        dups.add(e.date);
        var better = dayNum(e) > dayNum(prev) || (dayNum(e) === dayNum(prev) && e.index > prev.index);
        if (better) byDate.set(e.date, e);
      } else {
        byDate.set(e.date, e);
      }
    });
    var out = Array.from(byDate.values()).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return dayNum(b) - dayNum(a);
    });
    return { entries: out, dups: Array.from(dups).sort().reverse() };
  }

  /* ---------- notices ---------- */
  function notice(name) { return document.querySelector('[data-notice="' + name + '"]'); }
  function showNotice(name, text) {
    var n = notice(name);
    n.querySelector('p').textContent = text;
    n.hidden = false;
  }
  function hideNotice(name) { notice(name).hidden = true; }
  Array.prototype.forEach.call(document.querySelectorAll('.notice-close'), function (b) {
    b.addEventListener('click', function () { b.parentNode.hidden = true; });
  });

  /* ---------- copy ---------- */
  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.readOnly = true;
    ta.setAttribute('aria-hidden', 'true');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function attachCopy(btn, labelEl, useEl, statusEl, idleLabel, hashFn, okText, isInlineFlag) {
    var timer = null;
    function idle() {
      clearTimeout(timer);
      timer = null;
      btn.removeAttribute('data-copied');
      if (labelEl) {
        if (isInlineFlag) labelEl.removeAttribute('data-visible');
        else labelEl.textContent = idleLabel;
      }
      useEl.setAttribute('href', '#i-link');
    }
    btn.addEventListener('click', function () {
      var token = renderToken;
      var hash = hashFn();
      if (!hash) return;
      var url = canonicalUrl(hash);
      clearTimeout(timer);
      copyText(url).then(function (ok) {
        if (token !== renderToken) return;
        if (ok) {
          btn.setAttribute('data-copied', 'true');
          if (labelEl) {
            if (isInlineFlag) {
              labelEl.textContent = 'Copied';
              labelEl.setAttribute('data-visible', 'true');
            } else {
              labelEl.textContent = 'Copied';
            }
          }
          useEl.setAttribute('href', '#i-check');
          if (statusEl) statusEl.textContent = okText;
          timer = setTimeout(idle, 2000);
        } else {
          idle();
          if (statusEl) statusEl.textContent = 'Copy unavailable — link: ' + url;
        }
      });
    });
    return { reset: function () { idle(); if (statusEl) statusEl.textContent = ''; } };
  }

  /* ---------- motion ---------- */
  var EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
  function inView(r) { return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight; }
  function boxTo(from, to) {
    return 'translate(' + (from.left - to.left) + 'px,' + (from.top - to.top) + 'px) scale(' +
      (from.width / to.width) + ',' + (from.height / to.height) + ')';
  }
  // Grow the full view out of the picture that was clicked, and shrink it back on close.
  function zoomFrom(frame) {
    if (reduceMotion() || !frame || !el.lbImg.animate) return;
    var from = frame.getBoundingClientRect(), to = el.lbImg.getBoundingClientRect();
    if (!inView(from) || !to.width || !to.height || !el.lbImg.complete) return;
    el.lbImg.animate([{ transformOrigin: '0 0', transform: boxTo(from, to) }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: 460, easing: EASE });
  }
  function zoomBack(item) {
    if (reduceMotion() || !item || !item.frame || el.lbImg.hidden || !el.lbImg.animate) return;
    var from = el.lbImg.getBoundingClientRect(), to = item.frame.getBoundingClientRect();
    if (!inView(to) || !from.width) return;
    Array.prototype.forEach.call(document.querySelectorAll('.zoom-ghost'), function (g) { g.remove(); });
    var ghost = node('div', 'zoom-ghost');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.cssText = 'background-image:url("./' + item.src + '");left:' + to.left + 'px;top:' + to.top + 'px;width:' + to.width + 'px;height:' + to.height + 'px';
    document.body.appendChild(ghost);
    var done = function () { ghost.remove(); };
    ghost.animate([{ transform: boxTo(from, to) }, { transform: 'none' }], { duration: 380, easing: EASE }).finished.then(done, done);
  }

  var decoy = null;
  function setDecoy(d) {
    if (decoy) { decoy.box.remove(); decoy = null; }
    if (!d) return;
    var box = node('div', 'decoy');
    box.setAttribute('aria-hidden', 'true');
    ['left', 'top', 'width', 'height'].forEach(function (k, i) { box.style[k] = d.box[i] + '%'; });
    var layers = [d.empty, d.cutout, d.cutout, d.cutout].map(function (src) {
      var layer = node('span');
      layer.style.backgroundImage = 'url("./' + src + '")';
      box.appendChild(layer);
      return layer;
    });
    el.heroFrame.appendChild(box);
    var mine = decoy = { box: box, empty: layers[0], ghosts: layers.slice(1), gone: false, ready: false };
    Promise.all([d.empty, d.cutout].map(function (src) {
      var im = new Image();
      im.src = src;
      return im.decode();
    })).then(function () { mine.ready = true; }, function () { /* stays a plain picture */ });
  }
  function moveDecoy(gone) {
    var d = decoy;
    if (!d || d.gone === gone || !d.empty.animate || el.heroImg.hidden) return;
    if (gone && (reduceMotion() || !d.ready)) return;
    d.gone = gone;
    var now = getComputedStyle(d.empty).opacity;
    d.empty.getAnimations().forEach(function (a) { a.cancel(); });
    d.empty.animate([{ opacity: now }, { opacity: gone ? 1 : 0 }],
      { duration: gone ? 90 : 160, delay: gone ? 0 : 260, fill: 'both', easing: 'linear' });
    d.ghosts.forEach(function (g, i) {
      var away = { opacity: 0, transform: ['translateX(-46%) skewX(9deg)', 'translateY(-7%) scale(1.07)', 'translateX(46%) skewX(-9deg)'][i], filter: 'blur(3px)' };
      var here = { opacity: [0.75, 1, 0.75][i], transform: 'none', filter: 'blur(0px)' };
      g.getAnimations().forEach(function (a) { a.cancel(); });
      g.animate(gone ? [here, away] : [away, here], { duration: gone ? 720 : 420, easing: EASE });
    });
  }
  el.heroFrame.addEventListener('pointerenter', function (ev) { if (ev.pointerType === 'mouse') moveDecoy(true); });
  el.heroFrame.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') moveDecoy(false); });
  // Touch screens have no hover, so the trick plays once on its own.
  function hintDecoy(token) {
    if (!decoy || (window.matchMedia && window.matchMedia('(hover: hover)').matches)) return;
    setTimeout(function () { if (token === renderToken) moveDecoy(true); }, 700);
    setTimeout(function () { if (token === renderToken) moveDecoy(false); }, 1900);
  }

  function splitTitle(token) {
    var text = el.title.textContent;
    var inner = [];
    var frag = document.createDocumentFragment();
    text.split(' ').forEach(function (word, i) {
      if (i) frag.appendChild(document.createTextNode(' '));
      var clip = node('span', 'title-clip');
      var w = node('span', 'title-word', word);
      clip.appendChild(w);
      frag.appendChild(clip);
      inner.push(w);
    });
    el.title.replaceChildren(frag);
    var last = null;
    inner.forEach(function (w, i) {
      last = w.animate([{ transform: 'translateY(112%) rotate(5deg)' }, { transform: 'none' }],
        { duration: 760, delay: 80 + i * 60, easing: EASE, fill: 'backwards' });
    });
    var restore = function () { if (token === renderToken) el.title.textContent = text; };
    if (last) last.finished.then(restore, restore);
  }
  function playIntro() {
    if (reduceMotion() || !el.heroFrame.animate || current < 0) return;
    var token = renderToken;
    splitTitle(token);
    [el.title.nextElementSibling, el.summary, el.changesBox].forEach(function (n, i) {
      n.animate([{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }],
        { duration: 620, delay: 300 + i * 90, easing: EASE, fill: 'backwards' });
    });
    var curtain = [
      el.heroFrame.animate([{ clipPath: 'inset(0 9% 100% 9% round 12px)' }, { clipPath: 'inset(0 0 0 0 round 12px)', offset: 0.8 }, { clipPath: 'inset(-70px -70px -90px -70px round 12px)' }],
        { duration: 1150, delay: 160, easing: EASE, fill: 'backwards' }),
      el.heroImg.animate([{ transform: 'scale(1.14)' }, { transform: 'none' }], { duration: 1350, delay: 160, easing: EASE, fill: 'backwards' })
    ];
    curtain.forEach(function (a) { a.pause(); });
    Promise.race([el.heroImg.decode().catch(function () {}), new Promise(function (r) { setTimeout(r, 700); })])
      .then(function () { curtain.forEach(function (a) { a.play(); }); });
    hintDecoy(token);
  }

  // Pictures lean toward the pointer inside their own frame; the card itself never moves.
  if (window.matchMedia && window.matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointermove', function (ev) {
      if (reduceMotion() || !ev.target.closest) return;
      var card = ev.target.closest('.archive-card, .hl-media .frame-zoom-btn');
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--px', ((0.5 - (ev.clientX - r.left) / r.width) * 3).toFixed(2) + '%');
      card.style.setProperty('--py', ((0.5 - (ev.clientY - r.top) / r.height) * 3).toFixed(2) + '%');
    }, { passive: true });
  }

  /* ---------- lightbox ---------- */
  function openLightbox(idx, trigger) {
    if (!galleryItems.length) return;
    lbIndex = Math.max(0, Math.min(galleryItems.length - 1, idx));
    lbTrigger = trigger || document.activeElement;
    updateLightbox();
    document.body.classList.add('lightbox-open');
    if (typeof el.lb.showModal === 'function') {
      if (!el.lb.open) el.lb.showModal();
    } else {
      el.lb.setAttribute('open', '');
    }
    el.lbClose.focus({ preventScroll: true });
    zoomFrom(galleryItems[lbIndex].frame);
  }

  function closeLightbox() {
    if (!el.lb.open) return;
    zoomBack(galleryItems[lbIndex]);
    if (typeof el.lb.close === 'function') el.lb.close();
    else el.lb.removeAttribute('open');
  }

  function stepLightbox(delta) {
    if (galleryItems.length <= 1) return;
    lbIndex = (lbIndex + delta + galleryItems.length) % galleryItems.length;
    updateLightbox();
    if (!reduceMotion() && el.lbImg.animate) {
      el.lbImg.animate([{ opacity: 0.2, transform: 'translateX(' + (delta > 0 ? 48 : -48) + 'px)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: EASE });
    }
  }

  function showLbFallback(item) {
    hideLink(el.lbOpen);
    el.lbImg.hidden = true;
    fillFallback(lbFb, item && item.alt ? item.alt : '', 'Image unavailable right now');
    lbFb.hidden = false;
  }

  function updateLightbox() {
    var item = galleryItems[lbIndex];
    if (!item) return;
    var reqId = String(++lbReqSeq);
    el.lbImg.dataset.lbReqId = reqId;
    lbFb.hidden = true;
    el.lbImg.hidden = false;
    el.lbImg.onload = function () {
      if (el.lbImg.dataset.lbReqId !== reqId) return;
      el.lbImg.hidden = false;
      lbFb.hidden = true;
    };
    el.lbImg.onerror = function () {
      if (el.lbImg.dataset.lbReqId !== reqId) return;
      showLbFallback(item);
    };
    el.lbImg.alt = item.alt;
    el.lbOpen.hidden = false;
    el.lbOpen.href = item.src;
    el.lbImg.src = item.src;
    if (el.lbImg.complete && el.lbImg.naturalWidth === 0) showLbFallback(item);
    el.lbTitle.textContent = item.title;
    el.lbCaption.textContent = item.caption;
    el.lbCounter.textContent = (lbIndex + 1) + ' / ' + galleryItems.length;
    var single = galleryItems.length <= 1;
    el.lbPrev.hidden = single;
    el.lbNext.hidden = single;
  }

  el.lb.addEventListener('close', function () {
    if (el.lb.open) return;
    document.body.classList.remove('lightbox-open');
    if (lbTrigger && typeof lbTrigger.focus === 'function') {
      lbTrigger.focus({ preventScroll: true });
    }
    lbTrigger = null;
  });
  el.lb.addEventListener('click', function (ev) {
    if (ev.target === el.lb ||
        ev.target.classList.contains('lightbox-stage') ||
        ev.target.classList.contains('lightbox-shell')) {
      closeLightbox();
    }
  });
  el.lbClose.addEventListener('click', closeLightbox);
  el.lbPrev.addEventListener('click', function () { stepLightbox(-1); });
  el.lbNext.addEventListener('click', function () { stepLightbox(1); });

  /* ---------- video playback & observers ---------- */
  function allVideos() { return el.hlList.querySelectorAll('video.hl-video'); }
  function disconnectObservers() {
    if (videoObserver) { videoObserver.disconnect(); videoObserver = null; }
    if (tocObserver) { tocObserver.disconnect(); tocObserver = null; }
  }
  function pauseAllVideos() {
    Array.prototype.forEach.call(allVideos(), function (v) { if (!v.paused) v.pause(); });
  }
  function setPlayBtn(btn, playing) {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.querySelector('.play-label').textContent = playing ? 'Pause clip' : 'Play clip';
    btn.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
  }

  function createVideoObserver(videos) {
    if (!videos.length || !('IntersectionObserver' in window)) return;
    videoObserver = new IntersectionObserver(function (items) {
      items.forEach(function (it) {
        var v = it.target;
        if (v.dataset.renderToken !== String(renderToken)) return;
        if (!it.isIntersecting && !v.paused) {
          v.pause();
        }
      });
    }, { threshold: 0.05 });
    videos.forEach(function (v) { videoObserver.observe(v); });
  }

  function setActiveToc(hlId) {
    tocLinks.forEach(function (item) {
      if (item.id !== hlId) { item.el.removeAttribute('aria-current'); return; }
      item.el.setAttribute('aria-current', 'true');
      // Keep the active chapter in sight; this scrolls the strip only, never the page.
      var a = item.el;
      el.tocNav.scrollTo({ left: a.offsetLeft - el.tocNav.offsetLeft - (el.tocNav.clientWidth - a.offsetWidth) / 2, behavior: scrollBehavior() });
    });
  }

  function createTocObserver() {
    if (!hlCards.length || !('IntersectionObserver' in window)) return;
    setActiveToc(hlCards[0].id);
    var token = renderToken;
    // The active section is the one crossing a line 45% down the viewport.
    tocObserver = new IntersectionObserver(function (items) {
      if (token !== renderToken) return;
      items.forEach(function (it) {
        if (it.isIntersecting && it.target.dataset.hlId) setActiveToc(it.target.dataset.hlId);
      });
    }, { rootMargin: '-45% 0px -55% 0px', threshold: 0 });
    hlCards.forEach(function (h) { tocObserver.observe(h.card); });
  }

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseAllVideos();
  });

  /* ---------- the reel under the home stage ---------- */
  (function () {
    var v = $('reel-video'), btn = $('reel-play');
    if (!v || !btn) return;
    var picks = Array.prototype.slice.call(document.querySelectorAll('.reel-pick'));
    var cuts = [[0, 0], [2.5, 1], [5.1, 2], [7.6, 3], [10.1, 2], [14.2, 3]];
    var stopped = reduceMotion(), seen = false, live = -1;
    function play() { var p = v.play(); if (p) p.catch(function () {}); }
    function mark() {
      var who = 0;
      cuts.forEach(function (c) { if (v.currentTime >= c[0] - 0.02) who = c[1]; });
      if (who === live) return;
      live = who;
      picks.forEach(function (b, i) { if (i === who) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    }
    function tick() { mark(); if (!v.paused) window.requestAnimationFrame(tick); }
    function face() {
      btn.setAttribute('aria-pressed', v.paused ? 'false' : 'true');
      btn.querySelector('span').textContent = v.paused ? 'Play' : 'Pause';
      btn.querySelector('use').setAttribute('href', v.paused ? '#i-play' : '#i-pause');
    }
    function toggle() { stopped = !v.paused; if (stopped) v.pause(); else play(); }
    v.addEventListener('play', function () { face(); tick(); });
    v.addEventListener('pause', face);
    v.addEventListener('seeked', mark);
    v.addEventListener('click', toggle);
    btn.addEventListener('click', toggle);
    picks.forEach(function (b) {
      b.addEventListener('click', function () { v.currentTime = Number(b.dataset.at); stopped = false; play(); });
    });
    mark();
    if (!('IntersectionObserver' in window)) return;
    new IntersectionObserver(function (it) { if (it[0].isIntersecting && !stopped) v.preload = 'auto'; }, { rootMargin: '60% 0px' }).observe(v);
    new IntersectionObserver(function (it) {
      seen = it[it.length - 1].intersectionRatio >= 0.35;
      if (seen && !stopped && !document.hidden) play(); else if (!seen) v.pause();
    }, { threshold: [0, 0.35] }).observe(v);
    document.addEventListener('visibilitychange', function () { if (document.hidden) v.pause(); else if (seen && !stopped) play(); });
  })();

  /* On the home stage the header is only a name and two links over the sky; the bar arrives with the reading. */
  var stageBar = (function () {
    var head = $('site-header'), was = null;
    function set() {
      var on = !!el.home && !el.home.hidden && window.scrollY < el.home.offsetHeight - head.offsetHeight;
      if (on !== was) { was = on; head.classList.toggle('is-stage', on); }
    }
    window.addEventListener('scroll', set, { passive: true });
    window.addEventListener('resize', set);
    return set;
  })();

  /* One bar at a time: the page header steps aside while the chapter strip is stuck to the top. */
  (function () {
    var list = $('hl-list') || el.hlList;
    var head = $('site-header'), inside = false;
    if (!list || !head || !('IntersectionObserver' in window)) return;
    // Set on the two bars only: a flag on <html> would restyle the whole page mid-scroll.
    function swap() {
      var away = inside && !head.contains(document.activeElement);
      head.classList.toggle('is-away', away);
      el.tocAside.classList.toggle('is-top', away);
    }
    head.addEventListener('focusin', swap);
    head.addEventListener('focusout', function () { window.setTimeout(swap, 0); });
    new IntersectionObserver(function (it) {
      inside = it[it.length - 1].isIntersecting;
      swap();
    }, { rootMargin: '-110px 0px -88% 0px' }).observe(list);
  })();

  /* ---------- highlight builders ---------- */
  function buildVideoMedia(h, token, videos) {
    var wrap = node('div', 'hl-media');
    var frame = node('div', 'frame');
    frame.style.aspectRatio = (h.width && h.height ? h.width + ' / ' + h.height : '16 / 9');
    var fb = node('div', 'media-fallback');
    fb.hidden = true;

    var vsrc = safeMedia(h.video);
    var poster = safeMedia(h.poster);
    var v = document.createElement('video');
    v.className = 'hl-video';
    v.dataset.renderToken = String(token);
    v.muted = true;
    v.defaultMuted = true;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.playsInline = true;
    v.preload = 'metadata';
    if (poster) v.poster = poster;
    if (h.width && h.height) { v.setAttribute('width', String(h.width)); v.setAttribute('height', String(h.height)); }
    v.setAttribute('aria-label', h.alt + ' (click to play or pause)');

    var controls = node('div', 'clip-controls');
    var playBtn = node('button', 'play-btn hl-toggle');
    playBtn.type = 'button';
    playBtn.append(icon('play'), node('span', 'play-label', 'Play clip'));
    setPlayBtn(playBtn, false);

    var scrubWrap = node('div', 'clip-scrubber-wrap');
    var scrubber = document.createElement('input');
    scrubber.type = 'range';
    scrubber.className = 'clip-scrubber';
    scrubber.min = '0';
    scrubber.max = '1000';
    scrubber.value = '0';
    scrubber.step = '1';
    scrubber.disabled = true;
    scrubber.setAttribute('aria-label', 'Seek clip position: ' + h.title);
    var timeEl = node('span', 'clip-time', 'Muted clip');
    scrubWrap.append(scrubber, timeEl);
    controls.append(playBtn, scrubWrap);

    var metaRow = node('div', 'clip-meta-row');
    var note = node('span', 'media-note', plain(h.mediaNote) || 'Muted clip');
    var open = makeCaptionLink('Open clip');
    metaRow.append(note, open);

    var failed = false;
    var scrubbing = false;
    function updateTime() {
      var dur = isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      var cur = isFinite(v.currentTime) && v.currentTime >= 0 ? v.currentTime : 0;
      if (!failed && v.readyState >= 1 && dur > 0) {
        scrubber.disabled = false;
        timeEl.textContent = formatTime(cur) + ' / ' + formatTime(dur);
        if (!scrubbing) {
          scrubber.value = String(Math.round((cur / dur) * 1000));
        }
      } else {
        scrubber.disabled = true;
        scrubber.value = '0';
        timeEl.textContent = 'Muted clip';
      }
    }
    function toggleClip() {
      if (failed) return;
      if (v.paused) {
        pauseAllVideos();
        var p = v.play();
        if (p && typeof p.then === 'function') {
          p.then(function () {
            if (token !== renderToken || failed || document.hidden) v.pause();
          }).catch(function () {
            setPlayBtn(playBtn, !v.paused);
          });
        }
      } else {
        v.pause();
      }
    }
    var fail = function () {
      if (failed || token !== renderToken) return;
      failed = true;
      scrubber.disabled = true;
      v.pause();
      v.hidden = true;
      if (videoObserver) videoObserver.unobserve(v);
      controls.hidden = true;
      cover.hidden = true;
      hideLink(open);
      fillFallback(fb, h.alt, 'Clip unavailable right now');
      fb.hidden = false;
    };

    if (vsrc) {
      var s = document.createElement('source');
      s.src = vsrc;
      s.type = 'video/mp4';
      s.addEventListener('error', fail);
      v.appendChild(s);
      open.href = vsrc;
    }

    v.addEventListener('click', toggleClip);
    v.addEventListener('error', fail);
    v.addEventListener('play', function () { setPlayBtn(playBtn, true); updateTime(); });
    v.addEventListener('pause', function () { setPlayBtn(playBtn, false); });
    v.addEventListener('loadedmetadata', updateTime);
    v.addEventListener('durationchange', updateTime);
    v.addEventListener('timeupdate', updateTime);
    playBtn.addEventListener('click', toggleClip);
    updateTime();

    scrubber.addEventListener('input', function () {
      scrubbing = true;
      frame.dataset.playing = 'true';
      if (isFinite(v.duration) && v.duration > 0) {
        v.currentTime = (Number(scrubber.value) / 1000) * v.duration;
        updateTime();
      }
    });
    scrubber.addEventListener('change', function () { scrubbing = false; updateTime(); });

    // Before the first play and again at the end, the clip rests on its cover instead of a random last frame.
    var cover = node('div', 'clip-cover');
    cover.setAttribute('aria-hidden', 'true');
    if (poster) cover.style.backgroundImage = 'url("' + poster + '")';
    var chip = node('span', 'clip-cover-play');
    chip.appendChild(icon('play'));
    cover.appendChild(chip);
    v.addEventListener('play', function () { frame.dataset.playing = 'true'; });
    v.addEventListener('ended', function () {
      delete frame.dataset.playing;
      playBtn.querySelector('.play-label').textContent = 'Replay clip';
    });

    frame.append(v, cover, fb);
    wrap.append(frame, controls, metaRow);

    if (!vsrc) fail();
    else videos.push(v);
    if (vsrc && poster) {
      var probe = new Image();
      probe.onerror = function () {
        if (token === renderToken) v.removeAttribute('poster');
      };
      probe.src = poster;
    }
    return wrap;
  }

  function buildImageMedia(h, key) {
    var wrap = node('div', 'hl-media');
    var frame = node('div', 'frame');
    frame.style.aspectRatio = (h.width && h.height ? h.width + ' / ' + h.height : '16 / 9');
    var fb = node('div', 'media-fallback');
    fb.hidden = true;

    var zoomWrap = node('button', 'frame-zoom-btn');
    zoomWrap.type = 'button';
    zoomWrap.setAttribute('aria-label', 'Zoom image: ' + h.title);

    var img = document.createElement('img');
    img.loading = 'eager';
    img.decoding = 'sync';
    if (h.width && h.height) { img.width = h.width; img.height = h.height; }
    zoomWrap.appendChild(img);

    var src = safeMedia(h.image);
    var galleryIdx = -1;
    var captionText = plain(h.mediaNote);
    if (src) {
      galleryIdx = galleryItems.length;
      galleryItems.push({ src: src, alt: h.alt, title: h.title, caption: captionText, frame: frame });
    }

    var caption = node('div', 'media-caption');
    var actions = node('div', 'media-caption-actions');
    var zoomBtn = node('button', 'caption-btn');
    zoomBtn.type = 'button';
    zoomBtn.append(icon('expand'), node('span', null, 'Zoom'));
    var open = makeCaptionLink('Open image');
    actions.append(zoomBtn, open);
    caption.append(node('span', 'media-note', captionText), actions);

    if (galleryIdx >= 0) {
      var openThis = function () { if (!img.hidden) openLightbox(galleryIdx, zoomWrap); };
      zoomWrap.addEventListener('click', openThis);
      zoomBtn.addEventListener('click', function () { if (!img.hidden) openLightbox(galleryIdx, zoomBtn); });
    } else {
      zoomWrap.disabled = true;
      zoomBtn.hidden = true;
    }

    frame.append(zoomWrap, fb);
    wrap.append(frame, caption);
    loadImage(img, fb, { date: key, image: h.image, alt: h.alt }, open, 'Image unavailable right now');
    return wrap;
  }

  // Stage colours. A chapter about one fighter takes that fighter's colour and picture; the rest take turns.
  var DAY_TONES = ['orange', 'teal', 'blue', 'yellow'];
  var HERO_TONES = { bunny: 'orange', fox: 'blue', tiger: 'teal', croc: 'yellow' };
  var REST_TONES = ['yellow', 'paper', 'ink'];
  function dayTone(e) { return DAY_TONES[(((e.day || 1) - 1) % 4 + 4) % 4]; }
  function heroOf(h) { var k = h.label.toLowerCase(); return HERO_TONES.hasOwnProperty(k) ? k : ''; }

  function buildHighlight(e, h, token, videos) {
    var cls = 'hl-card';
    var hero = heroOf(h);
    if (h.width && h.height && h.width / h.height > 2.2) cls += ' hl-card--wide';
    if (hero) cls += ' hl-card--hero';
    var card = node('section', cls);
    card.id = 'hl-' + h.id;
    card.dataset.hlId = h.id;
    card.dataset.tone = hero ? HERO_TONES[hero] : REST_TONES[restCount++ % 3];

    // 1. Header FIRST (Title BEFORE meta & BEFORE media on both mobile & desktop)
    var head = node('div', 'hl-head');
    var title = node('h3', 'hl-title', h.title);
    title.tabIndex = -1;

    var metaRow = node('div', 'hl-meta-row');
    if (h.technical) {
      var techTag = node('span', 'hl-tag hl-tag-tech');
      techTag.append(icon('layers'), node('span', null, 'Under the Hood'));
      metaRow.appendChild(techTag);
    }
    if (h.label && (!h.technical || h.label.toLowerCase() !== 'under the hood')) {
      metaRow.appendChild(node('span', 'hl-tag', h.label));
    }

    var copyGroup = node('div', 'hl-copy-group');
    var copiedNote = node('span', 'hl-copied-note', 'Copied');
    copiedNote.setAttribute('aria-hidden', 'true');
    var copyBtn = node('button', 'hl-copy-btn');
    copyBtn.type = 'button';
    copyBtn.setAttribute('aria-label', 'Copy link to section: ' + h.title);
    var useEl = document.createElementNS(SVG_NS, 'use');
    useEl.setAttribute('href', '#i-link');
    var ic = icon('link');
    ic.replaceChildren(useEl);
    copyBtn.appendChild(ic);
    copyGroup.append(copiedNote, copyBtn);

    attachCopy(copyBtn, copiedNote, useEl, el.copyStatus, '', function () {
      return e.date + '/' + h.id;
    }, 'Copied section link.', true);

    var titleRow = node('div', 'hl-title-row');
    titleRow.append(title, copyGroup);
    head.append(titleRow, metaRow);

    // 2. Scannable Body (short lead + optional bullets + optional honest caveat)
    var body = node('div', 'hl-body');
    if (h.text) body.appendChild(node('p', 'hl-text', h.text));
    if (h.bullets.length) {
      var ul = node('ul', 'hl-bullets');
      h.bullets.forEach(function (b) { ul.appendChild(node('li', null, b)); });
      body.appendChild(ul);
    }
    if (h.caveat) {
      var cav = node('div', 'caveat-note');
      cav.append(icon('info'), node('span', null, h.caveat));
      body.appendChild(cav);
    }

    // 3. Clean Unobstructed Media
    var media = h.video ? buildVideoMedia(h, token, videos) : buildImageMedia(h, e.date + ':' + h.id);

    card.append(head, body);
    if (hero) {
      var cut = node('span', 'hl-hero');
      cut.setAttribute('aria-hidden', 'true');
      cut.style.backgroundImage = 'url("./home-' + hero + '.webp")';
      card.dataset.hero = hero;
      card.appendChild(cut);
      if (hero === 'fox') {
        var twin = cut.cloneNode(false);
        twin.classList.add('hl-hero--twin');
        card.appendChild(twin);
      }
      if (hero === 'tiger') {
        var salvo = node('div', 'hl-salvo');
        salvo.setAttribute('aria-hidden', 'true');
        for (var n = 0; n < 6; n++) { var one = node('i'); one.style.setProperty('--n', n); salvo.appendChild(one); }
        card.appendChild(salvo);
      }
    }
    card.appendChild(media);
    hlCards.push({ id: h.id, card: card, title: title });
    return card;
  }

  var restCount = 0;
  function buildHighlights(e, token) {
    hlCards = [];
    restCount = dayTone(e) === 'yellow' ? 1 : 0;
    tocLinks = [];
    var videos = [];
    var frag = document.createDocumentFragment();
    var tocFrag = document.createDocumentFragment();

    e.highlights.forEach(function (h) {
      frag.appendChild(buildHighlight(e, h, token, videos));

      var href = '#' + e.date + '/' + h.id;
      var tLink = node('a', 'toc-link');
      tLink.href = href;
      tLink.textContent = h.label || h.title;
      tLink.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        if (window.location.hash === tLink.hash) { ev.preventDefault(); selectFromHash(); }
      });
      tocFrag.appendChild(tLink);
      tocLinks.push({ id: h.id, el: tLink });
    });

    el.hlList.replaceChildren(frag);
    el.tocNav.replaceChildren(tocFrag);

    var hasHl = e.highlights.length > 0;
    var clips = e.highlights.filter(function (h) { return !!h.video; }).length;
    el.hlCount.textContent = e.highlights.length + (e.highlights.length === 1 ? ' section' : ' sections') +
      (clips ? ' · ' + clips + (clips === 1 ? ' clip' : ' clips') : '');
    el.hlSection.hidden = !hasHl;
    el.tocAside.hidden = !hasHl;
    if (hasHl) el.layout.classList.remove('no-toc');
    else el.layout.classList.add('no-toc');

    createVideoObserver(videos);
    createTocObserver();
  }

  function buildMinor(e) {
    var frag = document.createDocumentFragment();
    e.minor.forEach(function (m) {
      var li = node('li');
      if (/^[A-Z][a-z]/.test(m.version)) li.appendChild(node('span', 'minor-ver', m.version));
      li.appendChild(node('span', 'minor-text', m.text));
      frag.appendChild(li);
    });
    el.minorList.replaceChildren(frag);
    el.minorCount.textContent = String(e.minor.length);
    el.minorDetails.open = false;
    el.minorSection.hidden = !e.minor.length;
  }

  function buildDaySelect() {
    var frag = document.createDocumentFragment();
    entries.forEach(function (e, i) {
      var opt = document.createElement('option');
      opt.value = String(i);
      var dl = dayLabel(e.day);
      var shortTitle = e.title.length > 44 ? e.title.slice(0, 41).trim() + '…' : e.title;
      opt.textContent = (dl ? dl + ' · ' : '') + formatDate(e.date) + ' — ' + shortTitle;
      frag.appendChild(opt);
    });
    el.daySelect.replaceChildren(frag);
  }

  /* ---------- render ---------- */
  function render(i) {
    var e = entries[i];
    var n = entries.length;
    current = i;
    renderToken++;
    var token = renderToken;
    disconnectObservers();
    pauseAllVideos();
    galleryItems = [];
    dayCopy.reset();

    var dl = dayLabel(e.day);
    el.dayBadge.hidden = !dl;
    el.dayLabel.textContent = dl;
    el.date.textContent = formatDate(e.date);
    el.date.setAttribute('datetime', e.date);
    el.version.hidden = true; // build codes stay in the data; visitors never need them
    el.version.textContent = e.version;
    el.title.textContent = e.title;
    el.summary.textContent = e.summary;
    el.summary.hidden = !e.summary;

    el.changes.replaceChildren.apply(el.changes, e.changes.map(function (c) { return node('li', null, c); }));
    el.changesBox.hidden = !e.changes.length;
    el.qBox.hidden = !e.question;
    el.q.textContent = e.question;

    if (e.video) {
      el.video.href = e.video;
      el.video.hidden = false;
    } else {
      hideLink(el.video);
    }
    if (e.download) {
      el.download.href = e.download;
      el.download.hidden = false;
    } else {
      hideLink(el.download);
    }

    el.heroFrame.style.aspectRatio = (e.width && e.height) ? e.width + ' / ' + e.height : '16 / 9';
    if (e.width && e.height) { el.heroImg.width = e.width; el.heroImg.height = e.height; }
    var heroCaption = plain(e.heroCaption);
    el.heroNote.textContent = heroCaption;

    var heroSrc = safeMedia(e.image);
    if (heroSrc) {
      galleryItems.push({ src: heroSrc, alt: e.alt, title: (dl ? dl + ' — ' : '') + e.title, caption: heroCaption, frame: el.heroFrame });
      el.heroZoom.disabled = false;
      el.heroZoomBtn.hidden = false;
    } else {
      el.heroZoom.disabled = true;
      el.heroZoomBtn.hidden = true;
    }
    loadImage(el.heroImg, el.heroFb, e, el.heroOpen, 'Hero image unavailable right now');

    setDecoy(e.decoy);
    buildHighlights(e, token);
    buildMinor(e);

    var extra = !e.highlights.length ? e.extra : null;
    if (extra) {
      if (extra.width && extra.height) {
        el.extraImg.width = extra.width;
        el.extraImg.height = extra.height;
        el.extraFrame.style.aspectRatio = extra.width + ' / ' + extra.height;
      } else {
        el.extraImg.removeAttribute('width');
        el.extraImg.removeAttribute('height');
        el.extraFrame.style.aspectRatio = '16 / 9';
      }
      loadImage(el.extraImg, el.extraFb, { date: e.date + ':extra', image: extra.image, alt: extra.alt }, el.extraOpen);
      el.extraCaption.textContent = extra.caption;
      el.extra.hidden = false;
    } else {
      el.extra.hidden = true;
      hideLink(el.extraOpen);
    }

    var older = entries[i + 1], newer = entries[i - 1];
    var counterText = (n - i) + ' / ' + n;
    el.prev.disabled = !older;
    el.next.disabled = !newer;
    el.footerPrev.disabled = !older;
    el.footerNext.disabled = !newer;
    el.prev.setAttribute('aria-label', older ? 'Previous day: ' + (dayLabel(older.day) || older.title) : 'At first devlog day');
    el.next.setAttribute('aria-label', newer ? 'Next day: ' + (dayLabel(newer.day) || newer.title) : 'At latest devlog day');
    el.footerPrev.setAttribute('aria-label', el.prev.getAttribute('aria-label'));
    el.footerNext.setAttribute('aria-label', el.next.getAttribute('aria-label'));
    el.topCounter.textContent = counterText;
    el.footerCounter.textContent = counterText;
    el.daySelect.value = String(i);
    if (el.heroStage) el.heroStage.dataset.tone = dayTone(e);
    [['footer-prev', older], ['footer-next', newer]].forEach(function (p) {
      var t = $(p[0] + '-title');
      if (!t) return;
      t.textContent = p[1] ? p[1].title : '';
      $(p[0] + '-btn').dataset.tone = p[1] ? dayTone(p[1]) : 'paper';
    });

    cards.forEach(function (c, k) {
      if (k === i) c.link.setAttribute('aria-current', 'page');
      else c.link.removeAttribute('aria-current');
      c.tag.hidden = k !== i;
    });

    document.title = (dl ? dl + ' · ' : '') + e.title + ' — Muchoco Devlog';
  }

  function buildArchive() {
    var frag = document.createDocumentFragment();
    cards = entries.map(function (e) {
      var li = node('li');
      var a = node('a', 'archive-card');
      a.href = '#' + e.date;
      a.dataset.tone = dayTone(e);

      var frame = node('span', 'frame');
      var img = document.createElement('img');
      img.width = 1280; img.height = 720;
      img.loading = 'eager';
      img.decoding = 'sync';
      var fb = node('span', 'media-fallback');
      fb.hidden = true;
      frame.append(img, fb);

      var body = node('span', 'card-body');
      var titleSpan = node('span', 'card-title', e.title);
      var meta = node('span', 'card-meta');
      var dl = dayLabel(e.day);
      if (dl) meta.appendChild(node('span', 'card-day', dl));
      var t = document.createElement('time');
      t.setAttribute('datetime', e.date);
      t.textContent = formatDate(e.date);
      meta.appendChild(t);
      var tag = node('span', 'now-tag', 'Reading');
      tag.hidden = true;
      meta.appendChild(tag);

      body.append(titleSpan, meta);
      var teaser = e.summary || e.changes[0];
      if (teaser) body.appendChild(node('span', 'card-line', teaser));

      a.append(frame, body);
      li.appendChild(a);
      frag.appendChild(li);

      loadImage(img, fb, e, null, 'Thumbnail unavailable');
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        if (entries[current] && entries[current].date === e.date && window.location.hash === '#' + e.date) {
          ev.preventDefault();
          focusStage();
        } else {
          pendingFocus = true;
          pickedFrame = frame;
        }
      });
      return { link: a, tag: tag };
    });
    el.grid.replaceChildren(frag);
    el.archiveCount.textContent = entries.length + (entries.length === 1 ? ' day' : ' days') + ' · Newest first';
    el.archiveBtnCount.textContent = String(entries.length);
  }

  function focusStage(jump) {
    window.scrollTo({ top: 0, behavior: jump ? 'instant' : scrollBehavior() });
    el.title.focus({ preventScroll: true });
  }

  /* ---------- routing ---------- */
  function clearTarget() {
    hlCards.forEach(function (c) { c.card.removeAttribute('data-targeted'); });
  }
  function applyTarget(hlPart, jump) {
    clearTarget();
    if (!hlPart) return;
    var found = null;
    for (var k = 0; k < hlCards.length; k++) {
      if (hlCards[k].id === hlPart) { found = hlCards[k]; break; }
    }
    if (found) {
      hideNotice('missing-hash');
      found.card.setAttribute('data-targeted', 'true');
      found.card.scrollIntoView({ behavior: jump ? 'instant' : scrollBehavior(), block: 'start' });
      found.title.focus({ preventScroll: true });
      setActiveToc(found.id);
    } else {
      showNotice('missing-hash', 'Section "' + hlPart + '" was not found in ' +
        formatDate(entries[current].date) + '. Showing the top of this entry.');
      window.scrollTo({ top: 0, behavior: jump ? 'instant' : scrollBehavior() });
      el.title.focus({ preventScroll: true });
    }
  }

  // Day changes: `target` is where the reader asked to go, `current` is what is drawn.
  // They differ for a moment while a transition is starting, so buttons step from `target`.
  var target = -1;
  var navSeq = 0;
  var pickedFrame = null;
  // The fighter stage sits above the latest entry, only when the address names no day.
  // Following its links down into that entry keeps it in place, so the page never jumps.
  function atHome() { return !!el.home && !el.home.hidden; }
  function showHome(on) {
    if (!el.home || el.home.hidden === !on) return false;
    el.home.hidden = !on;
    rootEl.toggleAttribute('data-home', on);
    stageBar();
    return true;
  }
  function commit(idx, hlPart, jump) {
    var raw = window.location.hash.replace(/^#/, '');
    var top = raw === '' || raw === 'top';
    var moved = showHome(top || (atHome() && idx === 0));
    if (idx !== current) render(idx);
    applyTarget(hlPart, jump);
    var focus = pendingFocus;
    pendingFocus = false;
    if (hlPart) return;
    if (top && el.home) { if (focus || moved) window.scrollTo({ top: 0, behavior: moved || jump ? 'instant' : scrollBehavior() }); }
    else if (atHome()) { el.stage.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }); el.title.focus({ preventScroll: true }); }
    else if (focus || moved) focusStage(jump || moved);
  }
  function switchDay(idx, hlPart) {
    var seq = ++navSeq;
    var frame = pickedFrame;
    pickedFrame = null;
    Array.prototype.forEach.call(document.querySelectorAll('[data-vt-pick]'), function (n) { n.removeAttribute('data-vt-pick'); });
    if (current < 0 || reduceMotion() || document.hidden || !document.startViewTransition) {
      var fade = current >= 0 && !reduceMotion() && el.stage.animate;
      commit(idx, hlPart, false);
      if (fade) el.stage.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
      return;
    }
    rootEl.style.setProperty('--vt-dir', idx < current ? '1' : '-1');
    rootEl.dataset.vt = frame ? 'pick' : 'day';
    if (frame) frame.setAttribute('data-vt-pick', '');
    var vt = document.startViewTransition(function () {
      if (frame) frame.removeAttribute('data-vt-pick');
      if (seq !== navSeq) return undefined;
      rootEl.dataset.vt = frame ? 'land' : 'day';
      commit(idx, hlPart, true);
      return Promise.race([
        el.heroImg.decode().catch(function () {}),
        new Promise(function (r) { setTimeout(r, 300); })
      ]);
    });
    var quiet = function () {};
    vt.ready.catch(quiet);
    vt.updateCallbackDone.catch(quiet);
    var done = function () { if (seq === navSeq) { delete rootEl.dataset.vt; hintDecoy(renderToken); } };
    vt.finished.then(done, done);
  }
  function selectFromHash() {
    if (!entries.length) return;
    var raw = window.location.hash.replace(/^#/, '');
    var idx = 0;
    var hlPart = '';
    if (raw === '' || raw === 'top') {
      hideNotice('missing-hash');
    } else {
      try { raw = decodeURIComponent(raw); } catch (err) { /* keep raw */ }
      var slash = raw.indexOf('/');
      var datePart = slash === -1 ? raw : raw.slice(0, slash);
      hlPart = slash === -1 ? '' : raw.slice(slash + 1);
      var found = -1;
      for (var k = 0; k < entries.length; k++) if (entries[k].date === datePart) { found = k; break; }
      if (found >= 0) {
        idx = found;
        hideNotice('missing-hash');
      } else {
        hlPart = '';
        showNotice('missing-hash', 'No devlog entry matched "' + raw + '". Showing the latest entry.');
      }
    }
    target = idx;
    if (idx !== current) {
      if (current >= 0) pendingFocus = true;
      closeLightbox();
      switchDay(idx, hlPart);
    } else {
      navSeq++;
      delete rootEl.dataset.vt;
      commit(idx, hlPart, false);
    }
  }
  function go(i) {
    if (i < 0 || i >= entries.length) return;
    window.location.hash = '#' + entries[i].date;
  }

  /* ---------- states ---------- */
  function showState(kind, title, text, reload) {
    disconnectObservers();
    pauseAllVideos();
    el.state.dataset.state = kind;
    el.stateTitle.textContent = title;
    el.stateText.textContent = text;
    el.stateReload.hidden = !reload;
    el.state.hidden = false;
    el.stage.hidden = true;
    el.extra.hidden = true;
    el.archive.hidden = true;
    el.archiveBtn.hidden = true;
  }

  // Late fonts can re-wrap the text above a section that was opened directly. Land again, unless the reader has moved.
  function settleTarget() {
    var card = document.querySelector('.hl-card[data-targeted]');
    if (!card || !document.fonts) return;
    var token = renderToken, moved = false;
    var stop = function () { moved = true; };
    var kinds = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    kinds.forEach(function (k) { window.addEventListener(k, stop, { passive: true, once: true }); });
    document.fonts.ready.then(function () {
      window.requestAnimationFrame(function () {
        if (!moved && token === renderToken && card.hasAttribute('data-targeted')) card.scrollIntoView({ behavior: 'instant', block: 'start' });
        kinds.forEach(function (k) { window.removeEventListener(k, stop); });
      });
    });
  }

  function init(list) {
    var prepared = prepare(list);
    entries = prepared.entries;
    if (!entries.length) {
      showState('empty', 'No devlog entries yet', 'Muchoco development milestones will appear here soon.', false);
      return;
    }
    if (prepared.dups.length) {
      showNotice('duplicate-date', 'Found ' + prepared.dups.length + ' duplicate date(s) (' +
        prepared.dups.map(formatDate).join(', ') + '); showing the newer entry.');
    }
    el.state.hidden = true;
    el.stage.hidden = false;
    el.archive.hidden = false;
    el.archiveBtn.hidden = false;
    buildDaySelect();
    buildArchive();
    if (el.home) {
      $('home-read').href = '#' + entries[0].date;
      $('home-read-day').textContent = 'Read ' + (dayLabel(entries[0].day) || 'the latest');
      $('home-read-title').textContent = entries[0].title;
    }
    [$('footer-download'), $('home-download')].forEach(function (a) {
      if (!a || !entries[0].download) return;
      a.href = entries[0].download;
      a.hidden = false;
    });
    selectFromHash();
    settleTarget();
    if (!atHome() && window.location.hash.indexOf('/') === -1 && window.scrollY < 80) playIntro();
  }

  /* ---------- events ---------- */
  dayCopy = attachCopy(el.copyBtn, el.copyLabel, el.copyIcon, el.copyStatus, 'Share', function () {
    return entries[current] ? entries[current].date : '';
  }, 'Copied day link.', false);

  el.prev.addEventListener('click', function () { pendingFocus = true; go(target + 1); });
  el.next.addEventListener('click', function () { pendingFocus = true; go(target - 1); });
  el.footerPrev.addEventListener('click', function () { pendingFocus = true; go(target + 1); });
  el.footerNext.addEventListener('click', function () { pendingFocus = true; go(target - 1); });

  el.daySelect.addEventListener('change', function () {
    var idx = Number(el.daySelect.value);
    if (isFinite(idx) && idx >= 0 && idx < entries.length) {
      pendingFocus = true;
      go(idx);
    }
  });

  el.heroZoom.addEventListener('click', function () { if (!el.heroImg.hidden) openLightbox(0, el.heroZoom); });
  el.heroZoomBtn.addEventListener('click', function () { if (!el.heroImg.hidden) openLightbox(0, el.heroZoomBtn); });

  el.stateReload.addEventListener('click', function () { window.location.reload(); });
  el.archiveBtn.addEventListener('click', function () {
    el.archive.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    el.archiveHeading.focus({ preventScroll: true });
  });

  el.brand.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (entries.length && (window.location.hash || window.location.search || /\/index\.html$/i.test(window.location.pathname))) {
      try { window.history.pushState(null, '', new URL('./', window.location.href).pathname); } catch (err) { /* ignore */ }
      selectFromHash();
    }
    hideNotice('missing-hash');
    clearTarget();
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  });

  el.skip.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (!el.stage.hidden) el.title.focus();
    else if (!el.state.hidden) { el.stateTitle.tabIndex = -1; el.stateTitle.focus(); }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.defaultPrevented || ev.metaKey || ev.ctrlKey || ev.altKey || ev.shiftKey) return;
    if (el.lb.open) {
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepLightbox(-1); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); stepLightbox(1); }
      else if (ev.key === 'Escape') { closeLightbox(); }
      return;
    }
    var tag = ev.target && ev.target.tagName ? ev.target.tagName.toUpperCase() : '';
    if (atHome() && window.scrollY < window.innerHeight * 0.5) return; // home.js picks fighters with the arrows
    if (ev.target.isContentEditable || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (ev.key === 'ArrowLeft' && target + 1 < entries.length) {
      ev.preventDefault();
      pendingFocus = true;
      go(target + 1);
    } else if (ev.key === 'ArrowRight' && target - 1 >= 0) {
      ev.preventDefault();
      pendingFocus = true;
      go(target - 1);
    }
  });

  // The closing line-up loads only when the reader gets near it.
  var cast = $('footer-cast');
  if (cast && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (items, io) {
      if (!items.some(function (it) { return it.isIntersecting; })) return;
      io.disconnect();
      Array.prototype.forEach.call(cast.querySelectorAll('[data-hero]'), function (s) {
        s.style.backgroundImage = 'url("./home-' + s.dataset.hero + '.webp")';
      });
    }, { rootMargin: '900px 0px' }).observe(cast);
  }

  window.addEventListener('hashchange', selectFromHash);
  window.addEventListener('popstate', function () { if (!window.location.hash && !atHome()) selectFromHash(); });

  fetch('./days.json', { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('http');
      return r.json();
    })
    .then(
      function (data) {
        if (!Array.isArray(data)) {
          showState('error', 'Could not load devlog data', 'Please check your connection or reload the page.', true);
          return;
        }
        try {
          init(data);
        } catch (err) {
          if (window.console && console.error) console.error('Devlog render error:', err);
          showState('error', 'Could not display devlog', 'Something went wrong while rendering this page. Please reload and try again.', true);
        }
      },
      function () {
        showState('error', 'Could not load devlog data', 'Please check your connection or reload the page.', true);
      }
    );
})();
