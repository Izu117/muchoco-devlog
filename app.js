(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  var MEDIA_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/;
  var ID_RE = /^[a-z0-9][a-z0-9-]*$/i;

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    stage: $('entry-stage'), archive: $('archive-section'), archiveBtn: $('archive-btn'),
    archiveBtnCount: $('archive-btn-count'), archiveHeading: $('archive-heading'),
    archiveCount: $('archive-count'), grid: $('archive-grid'),
    state: $('state-panel'), stateTitle: $('state-title'), stateText: $('state-text'), stateReload: $('state-reload'),
    heroFrame: $('hero-frame'), heroImg: $('hero-img'), heroFb: $('hero-fallback'),
    heroNote: $('hero-note'), heroOpen: $('hero-open'),
    extra: $('entry-extra'), extraFrame: $('extra-frame'), extraImg: $('extra-img'),
    extraFb: $('extra-fallback'), extraCaption: $('extra-caption-text'), extraOpen: $('extra-open'),
    prev: $('prev-btn'), next: $('next-btn'), counter: $('counter'),
    dayBadge: $('day-badge'), dayLabel: $('day-label'), date: $('entry-date'), version: $('entry-version'),
    title: $('entry-title'), summary: $('entry-summary'), changes: $('entry-changes'),
    jump: $('jump-nav'),
    hlSection: $('highlights-section'), hlCount: $('highlights-count'), hlList: $('highlights-list'),
    minorSection: $('minor-section'), minorDetails: $('minor-details'), minorCount: $('minor-count'), minorList: $('minor-list'),
    qBox: $('entry-question-box'), q: $('entry-question'),
    copyBtn: $('copy-btn'), copyLabel: $('copy-label'), copyIcon: $('copy-icon'), copyStatus: $('copy-status'),
    video: $('video-link'), brand: $('brand-link'), skip: $('skip-link')
  };

  var entries = [];
  var cards = [];
  var hlCards = [];
  var copyHandles = [];
  var current = -1;
  var renderToken = 0;
  var imgReqSeq = 0;
  var pausedClipKeys = new Set();
  var pendingFocus = false;
  var observer = null;
  var dayCopy = null;

  /* ---------- helpers ---------- */
  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function scrollBehavior() { return reduceMotion() ? 'auto' : 'smooth'; }
  function allowAutoplay() {
    return !document.hidden && !reduceMotion() && !(navigator.connection && navigator.connection.saveData === true);
  }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }

  function formatDate(s) {
    if (typeof s !== 'string' || !DATE_RE.test(s)) return null;
    var p = s.split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    var t = new Date(Date.UTC(y, m - 1, d));
    if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
    return p[2] + '/' + p[1] + '/' + p[0];
  }
  function posInt(v) {
    return typeof v === 'number' && isFinite(v) && v > 0 && Math.floor(v) === v ? v : null;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function dayLabel(day) { return posInt(day) ? 'Day ' + pad2(day) : ''; }
  function safeMedia(v) {
    if (typeof v !== 'string' || !MEDIA_RE.test(v) || v.indexOf('..') !== -1 || v.indexOf('//') !== -1) return null;
    return './' + v;
  }
  var safeImage = safeMedia;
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
  function openLink(label) {
    var a = node('a', 'media-link');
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
  function loadImage(img, fb, entry, link, msg) {
    var reqId = String(++imgReqSeq);
    img.dataset.reqId = reqId;
    var src = safeImage(entry.image);
    img.dataset.entryDate = entry.date;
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
      fillFallback(fb, entry.alt, msg || 'Chưa tải được ảnh của ngày này');
      fb.hidden = false;
    }
    img.onerror = fail;
    if (!src) { img.removeAttribute('src'); fail(); return; }
    if (link) {
      link.href = src;
      link.hidden = false;
    }
    img.alt = entry.alt;
    img.src = src;
    if (img.complete && img.naturalWidth === 0) fail();
  }

  /* ---------- data ---------- */
  function normalizeHighlight(h) {
    if (!h || typeof h !== 'object') return null;
    var id = safeId(h.id);
    var title = str(h.title);
    if (!id || !title) return null;
    return {
      id: id,
      version: str(h.version),
      label: str(h.label),
      title: title,
      text: str(h.text),
      image: h.image,
      video: typeof h.video === 'string' && h.video.trim() ? h.video : null,
      poster: h.poster,
      width: posInt(h.width),
      height: posInt(h.height),
      wide: h.wide === true,
      alt: str(h.alt)
    };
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
      title: str(raw.title),
      summary: str(raw.summary),
      image: raw.image,
      width: posInt(raw.width),
      height: posInt(raw.height),
      alt: str(raw.alt),
      changes: Array.isArray(raw.changes) ? raw.changes.filter(function (c) { return typeof c === 'string' && c.trim(); }).map(function (c) { return c.trim(); }) : [],
      highlights: highlights,
      minor: minor,
      question: str(raw.question),
      video: safeVideoUrl(raw.video),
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
  /* Shared by the day button and each highlight button. */
  function attachCopy(btn, label, useEl, status, idleLabel, hashFn, okText) {
    var timer = null;
    function idle() {
      clearTimeout(timer);
      timer = null;
      btn.removeAttribute('data-copied');
      label.textContent = idleLabel;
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
          label.textContent = 'Đã sao chép';
          useEl.setAttribute('href', '#i-check');
          status.textContent = okText;
          clearTimeout(timer);
          timer = setTimeout(idle, 2200);
        } else {
          idle();
          status.textContent = 'Không thể tự sao chép — liên kết: ' + url;
          var base = new URL('./', window.location.href);
          var target = base.pathname + '#' + hash;
          hideNotice('missing-hash');
          if (hash.indexOf('/') === -1) clearTarget();
          if (window.history && window.history.replaceState && window.location.pathname + window.location.search + window.location.hash !== target) {
            try {
              window.history.replaceState(null, '', target);
            } catch (err) { /* The manual link remains available. */ }
          }
        }
      });
    });
    return { reset: function () { idle(); status.textContent = ''; } };
  }

  /* ---------- video playback ---------- */
  function allVideos() { return el.hlList.querySelectorAll('video.hl-video'); }
  function disconnectObserver() {
    if (observer) { observer.disconnect(); observer = null; }
  }
  function pauseAll() {
    Array.prototype.forEach.call(allVideos(), function (v) { if (!v.paused) v.pause(); });
  }
  function tryPlay(v, manual) {
    var toggle = v.closest('.hl-media').querySelector('.hl-toggle');
    var p = v.play();
    if (p && typeof p.then === 'function') {
      p.then(function () {
        if (v.dataset.failed === 'true' || v.dataset.userPaused === 'true' || document.hidden ||
            v.dataset.renderToken !== String(renderToken) ||
            (!manual && v.dataset.inView !== 'true') ||
            (manual && v.dataset.manualPlay !== 'true')) v.pause();
      }).catch(function () {
        if (v.paused) setToggle(toggle, false);
      });
    }
  }
  function createObserver(videos) {
    if (!videos.length) return;
    if (!('IntersectionObserver' in window)) {
      videos.forEach(function (v) { v.dataset.inView = 'true'; });
      return;
    }
    observer = new IntersectionObserver(function (items) {
      items.forEach(function (it) {
        var v = it.target;
        if (v.dataset.renderToken !== String(renderToken)) return;
        if (it.isIntersecting && it.intersectionRatio >= 0.45) {
          v.dataset.inView = 'true';
          if (v.paused && allowAutoplay() && v.dataset.userPaused !== 'true' && v.dataset.failed !== 'true') tryPlay(v, false);
        } else {
          var wasInView = v.dataset.inView === 'true';
          v.dataset.inView = 'false';
          if (!it.isIntersecting || wasInView || v.dataset.manualPlay !== 'true') {
            v.dataset.manualPlay = 'false';
            if (!v.paused) v.pause();
          }
        }
      });
    }, { threshold: [0, 0.45] });
    videos.forEach(function (v) { observer.observe(v); });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseAll();
  });

  /* ---------- highlights ---------- */
  function setToggle(btn, playing) {
    btn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    btn.querySelector('.tg-label').textContent = playing ? 'Tạm dừng' : 'Phát';
    btn.querySelector('use').setAttribute('href', playing ? '#i-pause' : '#i-play');
  }

  function buildMedia(h, key, token, videos) {
    var wrap = node('div', 'hl-media');
    var frame = node('div', 'frame');
    frame.style.aspectRatio = (h.width && h.height ? h.width + ' / ' + h.height : '16 / 9');
    var fb = node('div', 'media-fallback');
    fb.hidden = true;
    var bar = node('div', 'media-bar');

    if (h.video) {
      var vsrc = safeMedia(h.video);
      var poster = safeMedia(h.poster);
      var v = document.createElement('video');
      v.className = 'hl-video';
      v.dataset.renderToken = String(token);
      v.dataset.userPaused = pausedClipKeys.has(key) ? 'true' : 'false';
      v.dataset.manualPlay = 'false';
      v.muted = true;
      v.defaultMuted = true;
      v.setAttribute('muted', '');
      v.loop = true;
      v.setAttribute('playsinline', '');
      v.playsInline = true;
      v.preload = 'none';
      if (poster) v.poster = poster;
      if (h.width && h.height) { v.setAttribute('width', String(h.width)); v.setAttribute('height', String(h.height)); }
      v.setAttribute('aria-label', h.alt);

      var toggle = node('button', 'btn-inline hl-toggle');
      toggle.type = 'button';
      toggle.append(icon('play'), node('span', 'tg-label', 'Phát'));
      setToggle(toggle, false);
      var tag = node('span', 'media-tag', 'Tự lặp · không tiếng');
      var open = openLink('Mở clip');
      var left = node('div', 'media-left');
      left.append(toggle, tag);
      bar.append(left, open);

      var failed = false;
      var fail = function () {
        if (failed || token !== renderToken) return;
        failed = true;
        v.dataset.failed = 'true';
        v.pause();
        v.hidden = true;
        if (observer) observer.unobserve(v);
        toggle.hidden = true;
        tag.hidden = true;
        hideLink(open);
        fillFallback(fb, h.alt, 'Chưa tải được clip của mục này');
        fb.hidden = false;
      };
      if (vsrc && poster) {
        var s = document.createElement('source');
        s.src = vsrc;
        s.type = 'video/mp4';
        s.addEventListener('error', fail);
        v.appendChild(s);
        open.href = vsrc;
      }
      v.addEventListener('error', fail);
      v.addEventListener('play', function () { setToggle(toggle, !v.paused); });
      v.addEventListener('pause', function () { setToggle(toggle, false); });
      toggle.addEventListener('click', function () {
        if (v.paused) {
          pausedClipKeys.delete(key);
          v.dataset.userPaused = 'false';
          v.dataset.manualPlay = 'true';
          tryPlay(v, true);
        } else {
          pausedClipKeys.add(key);
          v.dataset.userPaused = 'true';
          v.dataset.manualPlay = 'false';
          v.pause();
          setToggle(toggle, false);
        }
      });
      frame.append(v, fb);
      wrap.append(frame, bar);
      if (!vsrc || !poster) {
        fail();
      } else {
        videos.push(v);
        var probe = new Image();
        probe.onerror = function () {
          if (v.dataset.renderToken === String(token) && v.readyState < 2) fail();
        };
        probe.src = poster;
      }
    } else {
      var img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      if (h.width && h.height) { img.width = h.width; img.height = h.height; }
      var big = openLink('Xem ảnh lớn');
      bar.append(node('span', 'media-note', h.version ? 'Ảnh bản ' + h.version : ''), big);
      frame.append(img, fb);
      wrap.append(frame, bar);
      loadImage(img, fb, { date: key, image: h.image, alt: h.alt }, big, 'Chưa tải được ảnh của mục này');
    }
    return wrap;
  }

  function buildHighlight(e, h, i, token, videos) {
    var card = node('section', 'hl-card' + (h.wide ? ' hl-card--wide' : ''));
    card.id = 'hl-' + h.id;
    card.dataset.hlId = h.id;

    var media = buildMedia(h, e.date + ':' + h.id, token, videos);

    var copy = node('div', 'hl-copy-block');
    var meta = node('div', 'hl-meta');
    meta.appendChild(node('span', 'hl-index', pad2(i + 1)));
    if (h.version) meta.appendChild(node('span', 'chip', h.version));
    if (h.label) meta.appendChild(node('span', 'hl-label', h.label));
    var title = node('h3', 'hl-title', h.title);
    title.tabIndex = -1;
    copy.append(meta, title);
    if (h.text) copy.appendChild(node('p', 'hl-text', h.text));

    var foot = node('div', 'hl-foot');
    var btn = node('button', 'btn-inline hl-copy');
    btn.type = 'button';
    var useEl = document.createElementNS(SVG_NS, 'use');
    useEl.setAttribute('href', '#i-link');
    var ic = icon('link');
    ic.replaceChildren(useEl);
    var label = node('span', null, 'Chép link mục này');
    btn.append(ic, label);
    var status = node('p', 'hl-copy-status');
    status.setAttribute('aria-live', 'polite');
    foot.append(btn, status);
    copy.appendChild(foot);
    copyHandles.push(attachCopy(btn, label, useEl, status, 'Chép link mục này', function () {
      return e.date + '/' + h.id;
    }, 'Đã sao chép liên kết mục này.'));

    card.append(media, copy);
    hlCards.push({ id: h.id, card: card, title: title });
    return card;
  }

  function buildHighlights(e, token) {
    hlCards = [];
    var videos = [];
    var jumpFrag = document.createDocumentFragment();
    var frag = document.createDocumentFragment();
    e.highlights.forEach(function (h, i) {
      frag.appendChild(buildHighlight(e, h, i, token, videos));
      var a = node('a', 'jump-pill');
      a.href = '#' + e.date + '/' + h.id;
      a.append(node('span', 'jump-idx', pad2(i + 1)), node('span', null, h.label || h.title), icon('right', 'ic jump-arrow'));
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        if (window.location.hash === a.hash) {
          ev.preventDefault();
          selectFromHash();
        }
      });
      jumpFrag.appendChild(a);
    });
    el.hlList.replaceChildren(frag);
    el.jump.replaceChildren(jumpFrag);
    var clips = e.highlights.filter(function (h) { return h.video; }).length;
    el.hlCount.textContent = e.highlights.length + ' mục · ' + clips + ' clip';
    el.hlSection.hidden = !e.highlights.length;
    el.jump.hidden = !e.highlights.length;
    createObserver(videos);
  }

  function buildMinor(e) {
    var frag = document.createDocumentFragment();
    e.minor.forEach(function (m) {
      var li = node('li');
      if (m.version) li.appendChild(node('span', 'chip', m.version));
      li.appendChild(node('span', 'minor-text', m.text));
      frag.appendChild(li);
    });
    el.minorList.replaceChildren(frag);
    el.minorCount.textContent = e.minor.length + ' nhóm';
    el.minorDetails.open = false;
    el.minorSection.hidden = !e.minor.length;
  }

  /* ---------- render ---------- */
  function navLabel(target) {
    return 'Xem ' + (dayLabel(target.day) || target.title);
  }

  function render(i) {
    var e = entries[i];
    var n = entries.length;
    current = i;
    renderToken++;
    var token = renderToken;
    disconnectObserver();
    pauseAll();
    copyHandles = [];
    dayCopy.reset();

    var dl = dayLabel(e.day);
    el.dayBadge.hidden = !dl;
    el.dayLabel.textContent = dl;
    el.date.textContent = formatDate(e.date);
    el.date.setAttribute('datetime', e.date);
    el.version.hidden = !e.version;
    el.version.textContent = e.version;
    el.title.textContent = e.title;
    el.summary.textContent = e.summary;
    el.summary.hidden = !e.summary;

    el.changes.replaceChildren.apply(el.changes, e.changes.map(function (c) { return node('li', null, c); }));
    el.changes.parentNode.hidden = !e.changes.length;
    el.qBox.hidden = !e.question;
    el.q.textContent = e.question;

    if (e.video) {
      el.video.href = e.video;
      el.video.hidden = false;
    } else {
      hideLink(el.video);
    }

    el.heroFrame.style.aspectRatio = (e.width && e.height) ? e.width + ' / ' + e.height : '16 / 9';
    if (e.width && e.height) { el.heroImg.width = e.width; el.heroImg.height = e.height; }
    var hv = e.heroVersion || e.version;
    el.heroNote.textContent = hv ? 'Ảnh bản ' + hv : '';
    loadImage(el.heroImg, el.heroFb, e, el.heroOpen);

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
      loadImage(el.extraImg, el.extraFb, {
        date: e.date + ':extra', image: extra.image, alt: extra.alt
      }, el.extraOpen);
      el.extraCaption.textContent = extra.caption;
      el.extra.hidden = false;
    } else {
      el.extra.hidden = true;
      el.extraImg.dataset.entryDate = '';
      el.extraImg.dataset.reqId = '';
      el.extraImg.onload = null;
      el.extraImg.onerror = null;
      hideLink(el.extraOpen);
    }

    var older = entries[i + 1], newer = entries[i - 1];
    el.prev.disabled = !older;
    el.next.disabled = !newer;
    el.prev.setAttribute('aria-label', older ? navLabel(older).replace('Xem ', 'Xem ngày trước: ') : 'Đã ở nhật ký đầu tiên');
    el.next.setAttribute('aria-label', newer ? navLabel(newer).replace('Xem ', 'Xem ngày sau: ') : 'Đã ở nhật ký mới nhất');
    el.counter.textContent = (n - i) + ' / ' + n;
    if (!pendingFocus) {
      var ae = document.activeElement;
      if (ae === el.prev && el.prev.disabled) (el.next.disabled ? el.title : el.next).focus({ preventScroll: true });
      else if (ae === el.next && el.next.disabled) (el.prev.disabled ? el.title : el.prev).focus({ preventScroll: true });
    }

    cards.forEach(function (c, k) {
      if (k === i) c.link.setAttribute('aria-current', 'page');
      else c.link.removeAttribute('aria-current');
      c.tag.hidden = k !== i;
    });

    document.title = (dl ? dl + ' · ' : '') + e.title + ' — Muchoco';
  }

  function buildArchive() {
    var frag = document.createDocumentFragment();
    cards = entries.map(function (e) {
      var li = node('li');
      var a = node('a', 'archive-card');
      a.href = '#' + e.date;

      var frame = node('span', 'frame');
      var img = document.createElement('img');
      img.width = 1280; img.height = 720;
      img.loading = 'lazy'; img.decoding = 'async';
      var fb = node('span', 'media-fallback');
      fb.hidden = true;
      frame.append(img, fb);

      var body = node('span', 'card-body');
      var meta = node('span', 'card-meta');
      var dl = dayLabel(e.day);
      if (dl) {
        var badge = node('span', 'day-badge');
        var dot = node('span', 'dot');
        dot.setAttribute('aria-hidden', 'true');
        badge.append(dot, document.createTextNode(dl));
        meta.appendChild(badge);
      }
      var t = document.createElement('time');
      t.setAttribute('datetime', e.date);
      t.textContent = formatDate(e.date);
      meta.appendChild(t);
      if (e.version) meta.appendChild(node('span', 'chip', e.version));
      var tag = node('span', 'now-tag', 'Đang xem');
      tag.hidden = true;
      meta.appendChild(tag);
      body.appendChild(meta);
      body.appendChild(node('span', 'card-title', e.title));
      var teaser = e.summary || e.changes[0];
      if (teaser) body.appendChild(node('span', 'card-line', teaser));

      a.append(frame, body);
      li.appendChild(a);
      frag.appendChild(li);

      loadImage(img, fb, e, null, 'Chưa tải được ảnh của ngày này');
      a.addEventListener('click', function (ev) {
        if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button) return;
        if (entries[current] && entries[current].date === e.date && window.location.hash === '#' + e.date) {
          ev.preventDefault();
          focusStage();
        } else {
          pendingFocus = true;
        }
      });
      return { link: a, tag: tag };
    });
    el.grid.replaceChildren(frag);
    el.archiveCount.textContent = entries.length + ' ngày đã ghi · Mới nhất trước';
    el.archiveBtnCount.textContent = String(entries.length);
  }

  function focusStage() {
    el.stage.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    el.title.focus({ preventScroll: true });
  }

  /* ---------- routing ---------- */
  function clearTarget() {
    hlCards.forEach(function (c) { c.card.removeAttribute('data-targeted'); });
  }
  function applyTarget(hlPart) {
    clearTarget();
    if (!hlPart) return;
    var found = null;
    for (var k = 0; k < hlCards.length; k++) {
      if (hlCards[k].id === hlPart) { found = hlCards[k]; break; }
    }
    if (found) {
      hideNotice('missing-hash');
      found.card.setAttribute('data-targeted', 'true');
      found.card.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
      found.title.focus({ preventScroll: true });
    } else {
      showNotice('missing-hash', 'Không tìm thấy mục "' + hlPart + '" trong ngày ' +
        formatDate(entries[current].date) + '. Đang mở đầu bài.');
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
      el.title.focus({ preventScroll: true });
    }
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
        showNotice('missing-hash', 'Không tìm thấy nhật ký cho "' + raw + '". Đang mở nhật ký mới nhất.');
      }
    }
    if (idx !== current) render(idx);
    applyTarget(hlPart);
    if (pendingFocus) { pendingFocus = false; if (!hlPart) focusStage(); }
  }
  function go(i) {
    if (i < 0 || i >= entries.length) return;
    window.location.hash = '#' + entries[i].date;
  }

  /* ---------- states ---------- */
  function showState(kind, title, text, reload) {
    disconnectObserver();
    pauseAll();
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

  function init(list) {
    var prepared = prepare(list);
    entries = prepared.entries;
    if (!entries.length) {
      showState('empty', 'Chưa có nhật ký nào', 'Các mốc phát triển của Muchoco sẽ sớm được cập nhật tại đây.', false);
      return;
    }
    if (prepared.dups.length) {
      showNotice('duplicate-date', 'Phát hiện ' + prepared.dups.length + ' ngày trùng (' +
        prepared.dups.map(formatDate).join(', ') + '); đang hiển thị bản mới hơn.');
    }
    el.state.hidden = true;
    el.stage.hidden = false;
    el.archive.hidden = false;
    el.archiveBtn.hidden = false;
    buildArchive();
    selectFromHash();
  }

  /* ---------- events ---------- */
  dayCopy = attachCopy(el.copyBtn, el.copyLabel, el.copyIcon, el.copyStatus, 'Chép link', function () {
    return entries[current] ? entries[current].date : '';
  }, 'Đã sao chép liên kết ngày.');
  el.prev.addEventListener('click', function () { pendingFocus = true; go(current + 1); });
  el.next.addEventListener('click', function () { pendingFocus = true; go(current - 1); });
  el.stateReload.addEventListener('click', function () { window.location.reload(); });
  window.addEventListener('hashchange', selectFromHash);

  el.archiveBtn.addEventListener('click', function () {
    el.archive.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    el.archiveHeading.focus({ preventScroll: true });
  });
  el.brand.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (entries.length && current > 0) {
      go(0);
    } else if (current === 0) {
      hideNotice('missing-hash');
      clearTarget();
      if (window.location.hash || window.location.search || /\/index\.html$/i.test(window.location.pathname)) {
        try { window.history.replaceState(null, '', new URL('./', window.location.href).pathname); } catch (err) { /* ignore */ }
      }
    }
    window.scrollTo({ top: 0, behavior: scrollBehavior() });
  });
  el.skip.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (!el.stage.hidden) el.title.focus();
    else if (!el.state.hidden) { el.stateTitle.tabIndex = -1; el.stateTitle.focus(); }
  });

  fetch('./days.json', { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('http');
      return r.json();
    })
    .then(function (data) {
      if (!Array.isArray(data)) throw new Error('shape');
      init(data);
    })
    .catch(function () {
      showState('error', 'Không tải được dữ liệu nhật ký', 'Vui lòng kiểm tra kết nối hoặc tải lại trang.', true);
    });
})();
