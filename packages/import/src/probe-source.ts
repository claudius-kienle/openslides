/**
 * The script that runs inside the measuring frame.
 *
 * Kept as a string in TypeScript for the same reason `deck-css.ts` is: it has
 * to be injected into a document we assemble by hand, and a `?raw` import would
 * tie this package to one bundler. It is plain ES5 in one IIFE because it runs
 * inside a stranger's page, after a stranger's scripts, and must not assume
 * anything about what they left behind.
 *
 * Note for anyone editing it: this is a template literal, so it cannot contain
 * a backtick — quote identifiers in its comments with "double quotes" instead.
 * `probe-source.test.ts` checks that, because the failure is a wall of syntax
 * errors pointing at whichever line happens to follow the stray one.
 *
 * It is deliberately a **dumb walker**. It reads the DOM and posts JSON back;
 * every judgement about what an openslides element should be happens in the
 * parent, where it can be unit-tested against recorded output. Bugs in a
 * 150-line ES5 string are expensive to find; bugs in `classify.ts` are not.
 */
export const PROBE_SOURCE = String.raw`
(function () {
  var LOGICAL_W = __WIDTH__, LOGICAL_H = __HEIGHT__;
  var warnings = [];

  function post(message) { parent.postMessage(message, '*'); }

  function timeout(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /**
   * Deliberately setTimeout rather than requestAnimationFrame.
   *
   * The measuring frame is hidden and off-screen, so it never paints — and
   * Chromium does not run rAF callbacks for content it is not painting, which
   * means a rAF here never resolves and the import hangs until it is timed out.
   * Waiting for a paint was never what this needed anyway: reading a rect
   * forces layout synchronously, and layout is the only thing being read.
   */
  function tick() { return timeout(0); }

  /** Whichever of these resolves first: the deck being up, or us giving up. */
  function revealReady() {
    var pending = window.__osRevealReady;
    if (!pending || typeof pending.then !== 'function') return timeout(0);
    return Promise.race([pending.catch(function () {}), timeout(10000)]);
  }

  /**
   * reveal keeps every inactive slide at display:none, where nothing has a box
   * and fonts are never requested. Everything below depends on undoing that,
   * and on leaving it undone.
   *
   * Note what is *not* forced here: visibility. Hiding the sections would be
   * the obvious way to lay them out without painting them, and it is wrong —
   * visibility inherits, so every node in the deck would then report itself as
   * hidden and the importer would faithfully discard the entire deck. The frame
   * is off-screen and hidden already; there is nothing to paint over.
   */
  function revealAll(sections) {
    for (var i = 0; i < sections.length; i++) {
      var s = sections[i].style;
      s.setProperty('display', 'block', 'important');
      s.setProperty('opacity', '1', 'important');
      s.setProperty('transform', 'none', 'important');
      s.setProperty('top', '0', 'important');
      s.setProperty('left', '0', 'important');
    }
  }

  /**
   * The only general way to wait for scripts we know nothing about: watch the
   * slides until they stop changing. This deck renders 177 equations and
   * rewrites 100+ inline font sizes after load; another deck will do something
   * else entirely.
   */
  function quiet(root, idleMs, capMs) {
    return new Promise(function (resolve) {
      var timer = null, done = false;
      var observer = new MutationObserver(function () { restart(); });

      function finish() {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        observer.disconnect();
        resolve();
      }
      function restart() {
        if (timer) clearTimeout(timer);
        timer = setTimeout(finish, idleMs);
      }

      observer.observe(root, { childList: true, subtree: true, attributes: true, characterData: true });
      restart();
      setTimeout(function () { warnings.push('The deck was still changing after ' + capMs + 'ms.'); finish(); }, capMs);
    });
  }

  function computedOf(cs) {
    return {
      display: cs.display, position: cs.position, visibility: cs.visibility, opacity: cs.opacity,
      color: cs.color, backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage,
      backgroundPosition: cs.backgroundPosition, backgroundSize: cs.backgroundSize,
      backgroundRepeat: cs.backgroundRepeat,
      fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontStyle: cs.fontStyle,
      fontWeight: cs.fontWeight, lineHeight: cs.lineHeight, letterSpacing: cs.letterSpacing,
      textAlign: cs.textAlign, textDecorationLine: cs.textDecorationLine, direction: cs.direction,
      writingMode: cs.writingMode, transform: cs.transform, objectFit: cs.objectFit,
      alignItems: cs.alignItems, justifyContent: cs.justifyContent, flexDirection: cs.flexDirection,
      verticalAlign: cs.verticalAlign, zIndex: cs.zIndex, borderRadius: cs.borderRadius,
      boxShadow: cs.boxShadow, overflowY: cs.overflowY
    };
  }

  /**
   * Coordinates are expressed relative to the section and divided by the scale
   * reveal happens to have applied. Absolute viewport numbers would bake in
   * both reveal's transform and the frame's own offset; this cancels each of
   * them without having to know what either was.
   */
  function makeMapper(sectionRect) {
    var k = sectionRect.width > 0 ? sectionRect.width / LOGICAL_W : 1;
    return {
      k: k,
      rect: function (r) {
        return {
          x: round((r.left - sectionRect.left) / k),
          y: round((r.top - sectionRect.top) / k),
          w: round(r.width / k),
          h: round(r.height / k)
        };
      }
    };
  }

  function round(n) { return Math.round(n * 100) / 100; }

  function effectiveOpacity(el, stop) {
    var value = 1, node = el;
    while (node && node !== stop) {
      var o = parseFloat(getComputedStyle(node).opacity);
      if (!isNaN(o)) value *= o;
      node = node.parentElement;
    }
    return round(value);
  }

  function hasMedia(el) { return !!el.querySelector('img, svg, canvas, video, picture, iframe'); }

  function walk(el, map, section) {
    var cs = getComputedStyle(el);
    var rect = el.getBoundingClientRect();

    var padL = parseFloat(cs.paddingLeft) || 0, padT = parseFloat(cs.paddingTop) || 0;
    var padR = parseFloat(cs.paddingRight) || 0, padB = parseFloat(cs.paddingBottom) || 0;
    var brdL = parseFloat(cs.borderLeftWidth) || 0, brdT = parseFloat(cs.borderTopWidth) || 0;
    var brdR = parseFloat(cs.borderRightWidth) || 0, brdB = parseFloat(cs.borderBottomWidth) || 0;

    var content = {
      left: rect.left + brdL + padL,
      top: rect.top + brdT + padT,
      width: Math.max(0, rect.width - brdL - brdR - padL - padR),
      height: Math.max(0, rect.height - brdT - brdB - padT - padB)
    };

    var node = {
      tag: el.tagName.toLowerCase(),
      className: typeof el.className === 'string' ? el.className : '',
      rect: map.rect(rect),
      contentRect: map.rect(content),
      clientRects: el.getClientRects().length,
      offsetW: round((el.offsetWidth || 0) / map.k),
      offsetH: round((el.offsetHeight || 0) / map.k),
      scrollH: round((el.scrollHeight || 0) / map.k),
      clientH: round((el.clientHeight || 0) / map.k),
      effectiveOpacity: effectiveOpacity(el, section),
      computed: computedOf(cs),
      innerHTML: el.innerHTML,
      text: (el.textContent || '').trim(),
      hasMedia: hasMedia(el),
      children: []
    };

    if (node.tag === 'img') {
      node.src = el.getAttribute('src') || '';
      node.alt = el.getAttribute('alt') || '';
      node.naturalW = el.naturalWidth || 0;
      node.naturalH = el.naturalHeight || 0;
    }

    for (var i = 0; i < el.children.length; i++) {
      node.children.push(walk(el.children[i], map, section));
    }
    return node;
  }

  /**
   * A pseudo-element has no box to measure, but its used values are readable —
   * which is enough to place it, and, when "content" is "none", enough to know
   * that this particular slide does not have it. That is what lets per-slide
   * variation in a deck's chrome survive the import.
   */
  function pseudo(section, which) {
    var cs = getComputedStyle(section, '::' + which);
    var content = cs.content;
    if (!content || content === 'none' || content === 'normal') return null;

    var text = content.replace(/^attr\(([^)]+)\)$/, function (_m, name) {
      return section.getAttribute(name.trim()) || '';
    }).replace(/^["'](.*)["']$/, '$1');
    if (!text) return null;

    return {
      which: which,
      content: text,
      rect: {
        x: round(parseFloat(cs.left) || 0), y: round(parseFloat(cs.top) || 0),
        w: round(parseFloat(cs.width) || 0), h: round(parseFloat(cs.height) || 0)
      },
      computed: {
        color: cs.color, fontFamily: cs.fontFamily, fontSize: cs.fontSize,
        fontWeight: cs.fontWeight, textAlign: cs.textAlign, lineHeight: cs.lineHeight
      }
    };
  }

  /**
   * A deck's private preamble, where reveal.js keeps it.
   *
   * "Reveal.initialize({ katex: { macros } })" is the documented place, so this
   * finds it for any deck using reveal's own maths plugin. A deck that renders
   * KaTeX itself — as this project's target deck does, from a closure — keeps
   * its macros somewhere unreachable, and the importer reports the formulas
   * that then fail rather than pretending.
   */
  function macros() {
    try {
      var config = window.Reveal && window.Reveal.getConfig ? window.Reveal.getConfig() : null;
      var found = config && config.katex && config.katex.macros;
      return found && typeof found === 'object' ? found : null;
    } catch (e) { return null; }
  }

  function measure() {
    var container = document.querySelector('.reveal .slides') || document.querySelector('.slides') || document.body;
    var sections = container.querySelectorAll(':scope > section');
    if (!sections.length) sections = document.querySelectorAll('section');

    var slides = [];
    for (var i = 0; i < sections.length; i++) {
      var section = sections[i];
      if (section.querySelector(':scope > section')) {
        warnings.push('Slide ' + (i + 1) + ' is a vertical stack; only its first slide was imported.');
      }

      var sectionRect = section.getBoundingClientRect();
      var map = makeMapper(sectionRect);
      var cs = getComputedStyle(section);

      var dataset = {};
      for (var k in section.dataset) { if (Object.prototype.hasOwnProperty.call(section.dataset, k)) dataset[k] = section.dataset[k]; }

      var children = [];
      for (var c = 0; c < section.children.length; c++) {
        children.push(walk(section.children[c], map, section));
      }

      var ps = [];
      var before = pseudo(section, 'before'); if (before) ps.push(before);
      var after = pseudo(section, 'after'); if (after) ps.push(after);

      slides.push({
        index: i,
        className: typeof section.className === 'string' ? section.className : '',
        dataset: dataset,
        computed: {
          backgroundColor: cs.backgroundColor, backgroundImage: cs.backgroundImage,
          backgroundPosition: cs.backgroundPosition, backgroundSize: cs.backgroundSize,
          backgroundRepeat: cs.backgroundRepeat
        },
        pseudo: ps,
        children: children
      });
    }

    return {
      title: (document.title || '').trim(),
      width: LOGICAL_W,
      height: LOGICAL_H,
      macros: macros(),
      slides: slides,
      warnings: warnings
    };
  }

  function run() {
    var container = document.querySelector('.reveal .slides') || document.body;
    var sections = document.querySelectorAll('section');

    return revealReady()
      .then(function () { revealAll(sections); })
      .then(function () { return document.fonts ? document.fonts.ready : null; })
      .then(tick).then(tick)
      .then(function () { return quiet(container, 250, 5000); })
      .then(function () { post({ type: 'openslides-measured', measurement: measure() }); })
      .catch(function (error) {
        post({ type: 'openslides-measure-failed', message: String(error && error.message || error) });
      });
  }

  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run);
})();
`;
