/* axscend.ai - the only script on the site. Mobile nav and reveals. */

/* DEFERRED VIDEO. Measured 23 Nov: the home page pulled 889 KB on a phone and
   710 KB of that was two decorative autoplay loops, one of them below the
   fold at 22% opacity. Both already carry a poster holding the same frame,
   so the page is complete without either. The CSS hid them under
   prefers-reduced-motion, but display:none does not reliably stop a browser
   fetching a video it has already parsed, so the bytes went out anyway.

   A video gets a src only when the screen is wide enough, motion is allowed,
   and the element is about to be seen. On a phone the poster is the hero,
   deliberately: a 40 KB still says what a 320 KB loop says, on the device
   where data costs most and the motion is least visible. */
(function () {
  var vids = [].slice.call(document.querySelectorAll('video[data-src]'));
  if (!vids.length) return;
  /* 29 Nov 2026: a video can name a phone cut (data-src-m, data-poster-m),
     used below 700px. The poster swaps first, before the reduced-motion
     exit, so a phone that never plays still gets the frame made for it. */
  var narrow = window.innerWidth < 700;
  vids.forEach(function (v) {
    v.dataset.posterD = v.getAttribute('poster') || '';
    if (narrow && v.dataset.posterM) v.setAttribute('poster', v.dataset.posterM);
  });
  /* a phone turned after load (Crucible, 29 Nov): re-pick the poster, and
     the cut too if it is already playing, or a 4:5 video gets cropped
     into a landscape frame */
  if (window.matchMedia) {
    var mq = window.matchMedia('(max-width: 699px)');
    var repick = function () {
      narrow = mq.matches;
      vids.forEach(function (v) {
        if (!v.dataset.srcM) return;
        v.setAttribute('poster', (narrow && v.dataset.posterM) || v.dataset.posterD);
        var s = v.querySelector('source');
        if (!v.dataset.loaded || !s) return;
        var want = (narrow && v.dataset.srcM) || v.dataset.src;
        if (s.getAttribute('src') === want) return;
        s.setAttribute('src', want); v.load();
        if (!v.dataset.held) { var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      });
    };
    if (mq.addEventListener) mq.addEventListener('change', repick); else if (mq.addListener) mq.addListener(repick);
  }
  var reduce = window.matchMedia &&
               window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;                       /* poster only, nothing fetched */

  function load(v) {
    if (v.dataset.loaded) return;
    v.dataset.loaded = '1';
    var s = document.createElement('source');
    s.src = (narrow && v.dataset.srcM) || v.dataset.src;
    s.type = 'video/mp4';
    v.appendChild(s);
    v.load();
    var pr = v.play();
    if (pr && pr.catch) pr.catch(function () {});
  }

  /* a video that plays on its own for more than five seconds needs a way to
     stop it (WCAG 2.2.2); the shift loop carries one (Crucible, 29 Nov) */
  [].forEach.call(document.querySelectorAll('.shiftv'), function (f) {
    var v = f.querySelector('video'), b = f.querySelector('.shiftv-btn');
    if (!v || !b) return;
    b.hidden = false;
    b.addEventListener('click', function () {
      var held = !v.paused;
      if (held) { v.pause(); v.dataset.held = '1'; }
      else { delete v.dataset.held; var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); }
      b.setAttribute('aria-label', held ? 'Play the video' : 'Pause the video');
      b.classList.toggle('paused', held);
    });
  });

  var want = vids.filter(function (v) {
    return window.innerWidth >= (parseInt(v.dataset.min, 10) || 0);
  });
  if (!want.length) return;

  if (!('IntersectionObserver' in window)) { want.forEach(load); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      load(e.target);
    });
  }, { rootMargin: '300px 0px' });
  want.forEach(function (v) { io.observe(v); });
})();

/* THE REVEAL ENGINE.
   trevo.ai binds 64 elements to its interaction engine and jaz.ai 44, and that
   motion is most of why either page feels alive rather than merely dark. This
   is the same effect in about fifteen lines, with no library and no CDN, so
   deploying stays "upload the folder".

   Two rules it must not break:
     - Nothing is hidden unless this script is running. The .rv class only
       hides once <html> carries .js, which is set below. If the script never
       loads, every section renders exactly as if the page had no motion.
     - A section reveals ONCE as a group, not per element. The house rule is
       one fade-up per section, and 64 independent animations is the thing
       that rule exists to prevent.
   prefers-reduced-motion is handled in CSS, which zeroes the transition. */
(function () {
  var root = document.documentElement;
  root.className += ' js';
  var items = [].slice.call(document.querySelectorAll('.rv'));
  if (!items.length) return;

  /* Driven by a scroll pass that MEASURES LIVE, not by IntersectionObserver.
     The observer version shipped a serious defect: its exit branch used
     `entry.boundingClientRect`, which is the rect captured when the entry was
     QUEUED, not the rect now. Scroll quickly and a section gets marked out on
     a stale measurement, and because it is then fully in view it never
     crosses another threshold, so it never comes back. Four sections on the
     home page sat at opacity 0 WHILE ON SCREEN. That is not a missing
     animation, that is missing content, and no gate caught it because the
     markup and the CSS were both correct.

     A live measurement in a rAF pass cannot get stuck: whatever the state
     was, the next frame recomputes it from where things actually are.

     Hysteresis stops flicker: a section turns ON as soon as any part of it is
     inside the viewport, and only turns OFF once it is clear by 120px. The
     two thresholds never overlap, so a section parked at the boundary cannot
     oscillate. */
  /* ON is negative on purpose: a section starts revealing 220px BEFORE its
     top enters the viewport, so by the time it is actually on screen it is
     already most of the way in. Triggering at the edge is what makes a fast
     scroll feel like it is chasing blank space. */
  var ON = -220, OFF = 140, ticking = false;

  function apply() {
    ticking = false;
    var vh = window.innerHeight;
    for (var i = 0; i < items.length; i++) {
      var el = items[i], r = el.getBoundingClientRect();
      var visible = r.top < vh - ON && r.bottom > ON;
      var gone = r.top > vh + OFF || r.bottom < -OFF;
      if (visible) {
        if (!el.classList.contains('in')) {
          el.classList.add('in'); el.classList.remove('out');
        }
      } else if (gone && el.classList.contains('in')) {
        el.classList.remove('in'); el.classList.add('out');
      }
    }
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(apply); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  /* Run immediately AND after layout settles, so anything already on screen
     at load is shown even if no scroll ever happens. */
  apply();
  requestAnimationFrame(apply);
  window.addEventListener('load', apply);
  setTimeout(apply, 400);
})();

/* COUNTERS. Cal, 6 Nov: more motion "especially where numbers and figures
   are present". A figure that fades in is a figure; a figure that counts is
   a result arriving.

   The rule that matters: the FINAL value is what sits in the HTML. This reads
   it, remembers it, and only then starts from zero. So if the script never
   runs, or the browser is old, or reduced motion is on, the page shows the
   real number and nothing is lost. A counter that renders 0 without JS would
   be a worse defect than having no counter at all.

   Formats handled, all of which are on the page: "+1063%", "403", "80/100",
   "58.5%", "25%". Prefix and suffix are preserved exactly; only the digits
   move, and the decimal count is taken from the source so 58.5 never prints
   as 58.50 or 59. */
(function () {
  var reduce = window.matchMedia &&
               window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nodes = [].slice.call(
    document.querySelectorAll('.sk:not(.nocount), .sbk:not(.nocount)'));
  if (!nodes.length || reduce) return;
  if (!('IntersectionObserver' in window)) return;     /* leave the real value */

  var parsed = [];
  nodes.forEach(function (el) {
    var raw = el.textContent.trim();
    var m = raw.match(/^([^0-9]*)([0-9][0-9,]*(?:\.[0-9]+)?)(.*)$/);
    if (!m) return;                                    /* not a figure, skip it */
    var digits = m[2].replace(/,/g, '');
    parsed.push({
      el: el, pre: m[1], post: m[3],
      target: parseFloat(digits),
      dp: (digits.split('.')[1] || '').length,
      grouped: m[2].indexOf(',') > -1,
      raw: raw, playing: null
    });
    el.setAttribute('aria-label', raw);                /* screen readers get the value */
  });

  function render(c, v) {
    var s = c.dp ? v.toFixed(c.dp) : String(Math.round(v));
    if (c.grouped) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    c.el.textContent = c.pre + s + c.post;
  }

  function run(c) {
    if (c.playing) cancelAnimationFrame(c.playing);
    var t0 = null, dur = 1150;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = Math.min(1, (t - t0) / dur);
      p = 1 - Math.pow(1 - p, 3);                      /* ease-out cubic */
      render(c, c.target * p);
      if (p < 1) c.playing = requestAnimationFrame(step);
      else { c.el.textContent = c.raw; c.playing = null; }
    }
    c.playing = requestAnimationFrame(step);
  }

  /* Bidirectional, like the reveals: reset on the way out so it plays again.
     Measured live on every frame, NOT from entry.boundingClientRect. That
     rect is the geometry at the moment the intersection was recorded, not
     the geometry now, and acting on it is how the reveal engine used to
     strand whole sections at opacity 0. The same stale-rect pattern was
     still here, and it could reset a figure to 0 and then never re-run it,
     because a second "not intersecting" entry never fires. A counter frozen
     at 0 reads as a broken page, so this measures for itself.

     It also starts the count as the figure ARRIVES rather than at 60%
     visible. At 0.6 the band had to be most of the way up the screen before
     a digit moved, so on a normal scroll the number was still climbing well
     after the eye had settled on it.

     THE RULE THIS ENGINE NOW OBEYS: a figure is never left showing anything
     but its true value when it is not actively counting. The old version
     reset a scrolled-past figure to 0, which meant that after an ordinary
     read of the home page the document itself held "+0%", "0" and "0/100"
     where our own proof should be. Find-in-page for 1063 returned nothing,
     copying the proof block pasted zeros, printing the page printed zeros,
     and any crawler or assistant reading the rendered DOM got zeros. On a
     site whose product is making a business legible to machines, serving a
     machine-readable zero in place of our own result is the product failing
     on its own shop window. It was also the mechanism behind figures that
     stranded at 0 on screen: a reset that ran, followed by a re-entry that
     never did, left the zero showing with nothing to correct it.

     So the reset is gone. A figure that has been counted stays at its true
     value for the rest of the session. Scrolling back onto it replays the
     count from 0, which is the bidirectional behaviour that was wanted, and
     the worst case if the replay never fires is a figure sitting at the
     right number. */
  var ticking = false;
  function sweep() {
    ticking = false;
    var vh = window.innerHeight;
    for (var i = 0; i < parsed.length; i++) {
      var c = parsed[i], r = c.el.getBoundingClientRect();
      var onscreen = r.top < vh - 40 && r.bottom > 40;
      var gone = r.top > vh + 120 || r.bottom < -120;
      if (onscreen) {
        if (!c.live) { c.live = true; run(c); }
      } else if (gone && c.live) {
        /* Armed to play again, but the DOM keeps the real number. */
        c.live = false;
        if (c.playing) {
          cancelAnimationFrame(c.playing); c.playing = null;
          c.el.textContent = c.raw;        /* interrupted mid-count: settle it */
        }
      }
    }
  }
  function queue() {
    if (!ticking) { ticking = true; requestAnimationFrame(sweep); }
  }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  /* Printing takes no scroll position and gets no animation frames, so every
     figure is settled to its real value before the print box opens. */
  addEventListener('beforeprint', function () {
    for (var i = 0; i < parsed.length; i++) {
      var c = parsed[i];
      if (c.playing) { cancelAnimationFrame(c.playing); c.playing = null; }
      c.el.textContent = c.raw;
    }
  });
  sweep();
})();

/* SCROLL-LINKED MOTION.
   The reveal above is binary: a thing is hidden, then it is shown. That is
   not what makes the reference sites feel built. What does is motion tied to
   scroll POSITION, so the page responds continuously as you move rather than
   firing once and stopping.

   Two effects, both transform-only so they stay on the GPU, both read in a
   single rAF pass to avoid layout thrash:
     .par   parallax: drifts against the scroll, for product shots
     .rise  lifts and settles across its own passage through the viewport
   Disabled wholesale under prefers-reduced-motion. */
(function () {
  if (window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var nodes = [].slice.call(document.querySelectorAll(
    '.par, .pary, .rise, .tilt, .driftl, .driftr, .zoomin'));
  if (!nodes.length) return;

  /* Each element's own strength, read once. data-k scales the effect so the
     same class can be used gently on a small card and hard on a product
     shot, without a class per intensity. */
  var k = nodes.map(function (el) {
    return parseFloat(el.getAttribute('data-k') || '1');
  });

  var ticking = false;
  function frame() {
    ticking = false;
    var vh = window.innerHeight;
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i], r = el.getBoundingClientRect();
      if (r.bottom < -220 || r.top > vh + 220) continue;
      /* 0 when the element's top enters the bottom of the viewport,
         1 when its bottom leaves the top. */
      var p = 1 - (r.top + r.height) / (vh + r.height);
      p = p < 0 ? 0 : p > 1 ? 1 : p;
      var c = el.classList, s = k[i], tf;
      /* .pary writes a VARIABLE, not a transform. The fanned cards each
         carry a rotation of their own in CSS, and el.style.transform would
         overwrite it, flattening the stack the moment you scrolled. CSS
         composes the two: rotate(Nleg) translate3d(0,var(--py),0). */
      if (c.contains('pary')) {
        el.style.setProperty('--py', ((p - 0.5) * -120 * s).toFixed(2) + 'px');
        continue;
      }
      if (c.contains('par')) {
        tf = 'translate3d(0,' + ((p - 0.5) * -130 * s).toFixed(2) + 'px,0)';
      } else if (c.contains('tilt')) {
        /* The product shot leans toward you as it arrives and settles flat
           as it passes, which is what makes a flat screenshot read as an
           object in space rather than a picture pasted on the page. */
        var deg = (0.5 - p) * 16 * s;
        var lift = (0.5 - p) * 26 * s;
        tf = 'perspective(1500px) rotateX(' + deg.toFixed(2) + 'deg) ' +
             'translate3d(0,' + lift.toFixed(2) + 'px,0)';
      } else if (c.contains('driftl')) {
        tf = 'translate3d(' + ((p - 0.5) * -70 * s).toFixed(2) + 'px,0,0)';
      } else if (c.contains('driftr')) {
        tf = 'translate3d(' + ((p - 0.5) * 70 * s).toFixed(2) + 'px,0,0)';
      } else if (c.contains('zoomin')) {
        tf = 'scale(' + (0.955 + Math.min(p, 0.62) * 0.09 * s).toFixed(4) + ')';
      } else {
        tf = 'translate3d(0,' + ((1 - p) * 90 * s).toFixed(2) + 'px,0)';
      }
      el.style.transform = tf;
    }
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(frame); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  frame();
})();

/* READ PROGRESS. A 2px gold hairline across the top. The page is long and
   scroll-driven, and a progress line is the cheapest honest signal of how
   much is left: one scaleX on the GPU, no layout, nothing to mis-measure.
   Hidden under prefers-reduced-motion with the rest of the scroll motion. */
(function () {
  var bar = document.querySelector('.prog > i');
  if (!bar) return;
  if (window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var ticking = false;
  function frame() {
    ticking = false;
    var d = document.documentElement;
    var max = d.scrollHeight - window.innerHeight;
    var p = max > 0 ? (window.scrollY || d.scrollTop) / max : 0;
    bar.style.transform = 'scaleX(' + (p < 0 ? 0 : p > 1 ? 1 : p).toFixed(4) + ')';
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(frame); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  frame();
})();

/* PAGE TRANSITION. An internal link fades the page out before following,
   so moving between the service pages reads as one continuous place rather
   than a hard cut. Guarded hard: anything that is not a plain left click on
   a same-origin link with no modifier is left completely alone, because
   breaking cmd-click, a new tab or a download to win an animation is a bad
   trade. A 240ms failsafe navigates anyway if anything goes wrong. */
(function () {
  if (window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('animate' in Element.prototype)) return;
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    if (a.target && a.target !== '_self') return;
    if (a.hasAttribute('download')) return;
    var href = a.getAttribute('href') || '';
    if (href.charAt(0) === '#' || href.indexOf('mailto:') === 0 ||
        href.indexOf('tel:') === 0) return;
    var url;
    try { url = new URL(a.href, location.href); } catch (err) { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname) return;
    e.preventDefault();
    document.body.classList.add('leaving');
    var went = false;
    var go = function () { if (!went) { went = true; location.href = a.href; } };
    setTimeout(go, 240);
  }, true);
})();

/* FLOATING MOTES. Points of light drifting upward, built here rather than in
   the markup so the HTML stays readable and the count can scale with the
   viewport. Each gets its own size, speed, delay and horizontal drift, so no
   two travel together. Skipped entirely under reduced motion. */
(function () {
  if (window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var hosts = document.querySelectorAll('.motes');
  for (var h = 0; h < hosts.length; h++) {
    var n = window.innerWidth < 700 ? 14 : 26, frag = document.createDocumentFragment();
    for (var i = 0; i < n; i++) {
      var d = document.createElement('i'),
          size = (Math.random() * 2.6 + 1.2).toFixed(1);
      d.style.width = d.style.height = size + 'px';
      d.style.left = (Math.random() * 100).toFixed(2) + '%';
      d.style.top = (Math.random() * 100).toFixed(2) + '%';
      d.style.setProperty('--dx', (Math.random() * 60 - 30).toFixed(0) + 'px');
      d.style.animationDuration = (Math.random() * 10 + 11).toFixed(1) + 's';
      d.style.animationDelay = (-Math.random() * 18).toFixed(1) + 's';
      frag.appendChild(d);
    }
    hosts[h].appendChild(frag);
  }
})();

/* The hero does not wait to be scrolled to, it is already on screen. One
   frame after paint so the transition has a start state to move from. */
(function () {
  var h = document.querySelector('.hero');
  if (!h) return;
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      h.classList.add('lit');
      /* Once the title has assembled, drop the per-character filter. A
         transition can only land on blur(0px), never on none, and
         blur(0px) still holds a compositor layer: for a 39 character
         headline that is 39 layers kept for the life of the page to pay
         for one entrance that is already over. The class also clears
         will-change. Nothing visual changes at this point. */
      setTimeout(function () { h.classList.add('set'); }, 2400);
    });
  });
})();

(function () {
  var b = document.querySelector('.burger'), m = document.getElementById('mnav');
  if (!b || !m) return;
  b.addEventListener('click', function () {
    var open = m.classList.toggle('open');
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  m.addEventListener('click', function (e) {
    if (e.target.tagName === 'A') { m.classList.remove('open');
      b.setAttribute('aria-expanded', 'false'); }
  });
})();

/* THE INTAKE FORM. The page every call to action leads to.

   The version this replaced captured NOTHING: no fetch, no form action, not
   even localStorage. A completed check, email included, reached Axscend only
   if the visitor chose to tap a WhatsApp link. So the one rule here is that
   an answered form is never lost quietly. Three states, and the visitor is
   told which one happened every time:

     sent      the endpoint took it
     fallback  no endpoint, or it failed, so an email draft opens prefilled
               with every answer, and the words say so
     invalid   a field needs fixing, named, and focus moves to it

   It posts as text/plain on purpose. Apps Script has no CORS preflight for
   a simple request, so this avoids the OPTIONS call that a JSON content
   type would trigger and that Apps Script does not answer. */
(function () {
  var f = document.getElementById('intake');
  if (!f) return;
  var msg = document.getElementById('intake-msg');
  var go = document.getElementById('intake-go');
  /* contact@ is a group, so Cal and Jerry both get it, and a fallback
     submission lands in the same place a successful one does. */
  var MAIL = 'contact@axscend.ai';

  function say(text, cls) {
    msg.textContent = text;
    msg.className = 'imsg' + (cls ? ' ' + cls : '');
  }

  function val(n) {
    var el = f.elements[n];
    return el ? el.value.trim() : '';
  }

  /* Deliberately forgiving. A form that rejects a real address because it
     lacks a dot after the TLD loses a lead to pedantry. */
  function badEmail(v) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); }

  function mark(name, bad) {
    var el = f.elements[name];
    if (el) el.setAttribute('aria-invalid', bad ? 'true' : 'false');
  }

  function draft() {
    var body =
      'Name: ' + val('name') + '\n' +
      'Email: ' + val('email') + '\n' +
      'Website: ' + val('website') + '\n' +
      'What the business does: ' + val('does') + '\n';
    return 'mailto:' + MAIL +
      '?subject=' + encodeURIComponent('Free AI Visibility Check request') +
      '&body=' + encodeURIComponent(body);
  }

  f.addEventListener('submit', function (e) {
    e.preventDefault();
    if (f.classList.contains('sent')) return;

    /* The honeypot: hidden from people, irresistible to bots. Stop silently,
       because telling a bot why it failed only helps it. */
    if (val('company2')) return;

    var problems = [];
    ['name', 'email', 'website', 'does'].forEach(function (n) {
      var empty = !val(n);
      mark(n, empty);
      if (empty) problems.push(n);
    });
    var emailBad = !problems.length && badEmail(val('email'));
    if (emailBad) { mark('email', true); problems.push('email'); }
    if (problems.length) {
      say(emailBad
          ? 'That email address does not look right, so the result would '
            + 'have nowhere to go. Have another look at it.'
          : 'Please fill in every field so we can actually run the check. '
            + 'The ones that need attention are highlighted.', 'bad');
      var first = f.elements[problems[0]];
      if (first) first.focus();
      return;
    }

    var url = f.getAttribute('data-endpoint');
    if (!url) {                       /* not wired up yet: never pretend */
      say('Opening an email with your answers, because the form is not '
          + 'connected yet. Press send and it reaches us the same way.', 'busy');
      window.location.href = draft();
      return;
    }

    go.disabled = true;
    say('Sending...', 'busy');

    var payload = JSON.stringify({
      name: val('name'), email: val('email'),
      website: val('website'), does: val('does'),
      page: window.location.href, at: new Date().toISOString()
    });

    fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload
    }).then(function () {
      f.classList.add('sent');
      say('Sent. We will run your category and write back, usually within '
          + 'two working days. Nothing else happens to your details.', 'ok');
    }).catch(function () {
      go.disabled = false;
      say('That did not send. Opening an email with your answers instead, '
          + 'so nothing is lost. Press send and it reaches us.', 'bad');
      window.location.href = draft();
    });
  });
})();

/* THE CONTACT FORM (1 Dec 2026). Its own block rather than a shared one, so
   the check form above, which is live and proven, is not touched to add it.
   The same three promises: sent, fallback to a prefilled email that says so,
   or a named field to fix. Posts text/plain for the same reason. */
(function () {
  var f = document.getElementById('enquiry');
  if (!f) return;
  var msg = document.getElementById('enquiry-msg');
  var go = document.getElementById('enquiry-go');
  var MAIL = 'contact@axscend.ai';

  function say(text, cls) {
    msg.textContent = text;
    msg.className = 'imsg' + (cls ? ' ' + cls : '');
  }
  function val(n) {
    var el = f.elements[n];
    return el ? el.value.trim() : '';
  }
  function badEmail(v) { return !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v); }
  function mark(name, bad) {
    var el = f.elements[name];
    if (el) el.setAttribute('aria-invalid', bad ? 'true' : 'false');
  }
  function draft() {
    var body =
      'Name: ' + val('name') + '\n' +
      'Email: ' + val('email') + '\n' +
      'Company: ' + val('company') + '\n' +
      'Phone: ' + (val('phone') || '(not given)') + '\n' +
      'Help with: ' + val('topic') + '\n' +
      'Start: ' + (val('start') || 'Not sure yet') + '\n\n' +
      val('message') + '\n';
    return 'mailto:' + MAIL +
      '?subject=' + encodeURIComponent('Website enquiry: ' + val('topic')) +
      '&body=' + encodeURIComponent(body);
  }

  f.addEventListener('submit', function (e) {
    e.preventDefault();
    if (f.classList.contains('sent')) return;
    if (val('company2')) return;           /* the honeypot */

    var problems = [];
    ['name', 'email', 'company', 'topic', 'message'].forEach(function (n) {
      var empty = !val(n);
      mark(n, empty);
      if (empty) problems.push(n);
    });
    var emailBad = !problems.length && badEmail(val('email'));
    if (emailBad) { mark('email', true); problems.push('email'); }
    if (problems.length) {
      say(emailBad
          ? 'That email address does not look right, so our reply would have '
            + 'nowhere to go. Have another look at it.'
          : 'Please fill in the highlighted fields, so we know who you are and '
            + 'what you need.', 'bad');
      var first = f.elements[problems[0]];
      if (first) first.focus();
      return;
    }

    var url = f.getAttribute('data-endpoint');
    if (!url) {                          /* not wired up yet: never pretend */
      say('Opening an email with your message, because the form is not '
          + 'connected yet. Press send and it reaches us the same way.', 'busy');
      window.location.href = draft();
      return;
    }

    go.disabled = true;
    say('Sending...', 'busy');
    var payload = JSON.stringify({
      form: 'contact',
      name: val('name'), email: val('email'), company: val('company'),
      phone: val('phone'), topic: val('topic'), start: val('start'),
      message: val('message'),
      page: window.location.href, at: new Date().toISOString()
    });
    fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: payload
    }).then(function () {
      f.classList.add('sent');
      say('Sent. A person will read it and write back, usually within two '
          + 'working days. Nothing else happens to your details.', 'ok');
    }).catch(function () {
      go.disabled = false;
      say('That did not send. Opening an email with your message instead, so '
          + 'nothing is lost. Press send and it reaches us.', 'bad');
      window.location.href = draft();
    });
  });
})();
