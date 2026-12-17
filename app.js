(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var DATE_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  var IMAGE_RE = /^[A-Za-z0-9][A-Za-z0-9._\/-]*$/;

  var $ = function (id) { return document.getElementById(id); };
  var el = {
    stage: $('entry-stage'), archive: $('archive-section'), archiveBtn: $('archive-btn'),
    archiveBtnCount: $('archive-btn-count'), archiveHeading: $('archive-heading'),
    archiveCount: $('archive-count'), grid: $('archive-grid'),
    state: $('state-panel'), stateTitle: $('state-title'), stateText: $('state-text'), stateReload: $('state-reload'),
    heroImg: $('hero-img'), heroFb: $('hero-fallback'),
    extra: $('entry-extra'), extraFrame: $('extra-frame'), extraImg: $('extra-img'),
    extraFb: $('extra-fallback'), extraCaption: $('extra-caption-text'), extraOpen: $('extra-open'),
    prev: $('prev-btn'), next: $('next-btn'), counter: $('counter'),
    dayBadge: $('day-badge'), dayLabel: $('day-label'), date: $('entry-date'), version: $('entry-version'),
    title: $('entry-title'), changes: $('entry-changes'),
    qBox: $('entry-question-box'), q: $('entry-question'),
    copyBtn: $('copy-btn'), copyLabel: $('copy-label'), copyIcon: $('copy-icon'), copyStatus: $('copy-status'),
    video: $('video-link'), brand: $('brand-link'), skip: $('skip-link')
  };

  var entries = [];
  var cards = [];
  var current = -1;
  var copyTimer = null;
  var pendingFocus = false;

  /* ---------- helpers ---------- */
  function reduceMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function scrollBehavior() { return reduceMotion() ? 'auto' : 'smooth'; }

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
  function dayLabel(day) {
    return posInt(day)
      ? 'Day ' + (day < 10 ? '0' : '') + day : '';
  }
  function safeImage(v) {
    if (typeof v !== 'string' || !IMAGE_RE.test(v) || v.indexOf('..') !== -1 || v.indexOf('//') !== -1) return null;
    return './' + v;
  }
  function safeVideo(v) {
    var t = str(v);
    if (!/^https:\/\//i.test(t)) return null;
    try {
      var u = new URL(t);
      return u.protocol === 'https:' ? u.href : null;
    } catch (e) { return null; }
  }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }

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

  /* ---------- images ---------- */
  function fillFallback(fb, alt) {
    fb.replaceChildren(icon('image-off'), node('span', 'fb-title', 'Chưa tải được ảnh của ngày này'));
    if (alt) fb.appendChild(node('span', 'fb-alt', alt));
  }
  function loadImage(img, fb, entry, link) {
    var date = entry.date;
    var src = safeImage(entry.image);
    img.dataset.entryDate = date;
    img.onload = null;
    img.onerror = null;
    fb.hidden = true;
    img.hidden = false;
    function fail() {
      if (img.dataset.entryDate !== date || img.onerror !== fail) return;
      if (link) hideLink(link);
      img.hidden = true;
      fillFallback(fb, entry.alt);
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

  function hideLink(link) {
    link.removeAttribute('href');
    link.hidden = true;
  }

  /* ---------- data ---------- */
  function normalize(raw, index) {
    if (!raw || typeof raw !== 'object') return null;
    if (!formatDate(raw.date) || !str(raw.title)) return null;
    var extra = raw.extra;
    return {
      index: index,
      day: (typeof raw.day === 'number' && isFinite(raw.day)) ? raw.day : null,
      date: raw.date,
      version: str(raw.version),
      title: str(raw.title),
      image: raw.image,
      alt: str(raw.alt),
      changes: Array.isArray(raw.changes) ? raw.changes.filter(function (c) { return typeof c === 'string' && c.trim(); }).map(function (c) { return c.trim(); }) : [],
      question: str(raw.question),
      video: safeVideo(raw.video),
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

  /* ---------- render ---------- */
  function setCopyIdle() {
    clearTimeout(copyTimer);
    copyTimer = null;
    el.copyBtn.removeAttribute('data-copied');
    el.copyLabel.textContent = 'Sao chép liên kết';
    el.copyIcon.setAttribute('href', '#i-link');
  }

  function navLabel(target, fallbackText) {
    if (!target) return fallbackText;
    return 'Xem ' + (dayLabel(target.day) || target.title);
  }

  function render(i) {
    var e = entries[i];
    var n = entries.length;
    current = i;
    setCopyIdle();
    el.copyStatus.textContent = '';

    var dl = dayLabel(e.day);
    el.dayBadge.hidden = !dl;
    el.dayLabel.textContent = dl;
    el.date.textContent = formatDate(e.date);
    el.date.setAttribute('datetime', e.date);
    el.version.hidden = !e.version;
    el.version.textContent = e.version;
    el.title.textContent = e.title;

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

    loadImage(el.heroImg, el.heroFb, e);
    var extra = e.extra;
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
      el.extraImg.onload = null;
      el.extraImg.onerror = null;
      hideLink(el.extraOpen);
    }

    var older = entries[i + 1], newer = entries[i - 1];
    el.prev.disabled = !older;
    el.next.disabled = !newer;
    el.prev.setAttribute('aria-label', older ? navLabel(older) .replace('Xem ', 'Xem ngày trước: ') : 'Đã ở nhật ký đầu tiên');
    el.next.setAttribute('aria-label', newer ? navLabel(newer).replace('Xem ', 'Xem ngày sau: ') : 'Đã ở nhật ký mới nhất');
    el.counter.textContent = (n - i) + ' / ' + n;
    var ae = document.activeElement;
    if (ae === el.prev && el.prev.disabled) (el.next.disabled ? el.title : el.next).focus({ preventScroll: true });
    else if (ae === el.next && el.next.disabled) (el.prev.disabled ? el.title : el.prev).focus({ preventScroll: true });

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
      frame.style.display = 'block';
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
        badge.append(node('span', 'dot'), document.createTextNode(dl));
        badge.firstChild.setAttribute('aria-hidden', 'true');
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
      if (e.changes[0]) body.appendChild(node('span', 'card-line', e.changes[0]));

      a.append(frame, body);
      li.appendChild(a);
      frag.appendChild(li);

      loadImage(img, fb, e);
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
  function selectFromHash() {
    if (!entries.length) return;
    var t = window.location.hash.replace(/^#/, '');
    if (t === '' || t === 'top') {
      hideNotice('missing-hash');
      render(0);
    } else {
      try { t = decodeURIComponent(t); } catch (err) { /* keep raw */ }
      var idx = -1;
      for (var k = 0; k < entries.length; k++) if (entries[k].date === t) { idx = k; break; }
      if (idx >= 0) {
        hideNotice('missing-hash');
        render(idx);
      } else {
        showNotice('missing-hash', 'Không tìm thấy nhật ký cho "' + t + '". Đang mở nhật ký mới nhất.');
        render(0);
      }
    }
    if (pendingFocus) { pendingFocus = false; focusStage(); }
  }
  function go(i) {
    if (i < 0 || i >= entries.length) return;
    window.location.hash = '#' + entries[i].date;
  }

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
  function onCopy() {
    var e = entries[current];
    if (!e) return;
    var date = e.date;
    var base = new URL('./', window.location.href);
    base.search = '';
    base.hash = '#' + date;
    var url = base.href;
    clearTimeout(copyTimer);
    copyText(url).then(function (ok) {
      if (!entries[current] || entries[current].date !== date) return;
      if (ok) {
        el.copyBtn.setAttribute('data-copied', 'true');
        el.copyLabel.textContent = 'Đã sao chép';
        el.copyIcon.setAttribute('href', '#i-check');
        el.copyStatus.textContent = 'Đã sao chép liên kết ngày ' + formatDate(date) + '.';
        clearTimeout(copyTimer);
        copyTimer = setTimeout(setCopyIdle, 2200);
      } else {
        setCopyIdle();
        el.copyStatus.textContent = 'Không thể tự sao chép — liên kết: ' + url;
        if (window.location.href !== url && window.history && window.history.replaceState) {
          try {
            window.history.replaceState(null, '', base.pathname + base.hash);
            hideNotice('missing-hash');
          } catch (err) { /* The manual link remains available. */ }
        }
      }
    });
  }

  /* ---------- states ---------- */
  function showState(kind, title, text, reload) {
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
  el.prev.addEventListener('click', function () { go(current + 1); });
  el.next.addEventListener('click', function () { go(current - 1); });
  el.copyBtn.addEventListener('click', onCopy);
  el.stateReload.addEventListener('click', function () { window.location.reload(); });
  window.addEventListener('hashchange', selectFromHash);

  el.archiveBtn.addEventListener('click', function () {
    el.archive.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    el.archiveHeading.focus({ preventScroll: true });
  });
  el.brand.addEventListener('click', function (ev) {
    ev.preventDefault();
    if (entries.length && current > 0) go(0);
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
