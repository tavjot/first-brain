// Added to every web page the board shows. It tells the board how tall the page is and what
// is under a point, so a note can say “at the Continue button”. It cannot reach the board itself.
(function () {
  if (window.parent === window) return;
  var last = 0;
  function measure() {
    var html = document.documentElement;
    var body = document.body;
    if (!body) return;
    var style = getComputedStyle(body);
    var h = Math.max(html.offsetHeight, body.offsetHeight + (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0));
    if (html.scrollHeight > window.innerHeight) h = Math.max(h, html.scrollHeight);
    h = Math.ceil(h);
    if (h && h !== last) {
      last = h;
      window.parent.postMessage({ board: 'size', height: h }, '*');
    }
  }
  function words(el) {
    var own = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder'));
    var text = (el.innerText || el.textContent || own || el.value || '').replace(/\s+/g, ' ').trim();
    return text.length > 160 ? '' : text;
  }
  // The sentence under a point, for long paragraphs.
  function sentence(x, y) {
    var spot = document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
    var old = !spot && document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    var node = spot ? spot.offsetNode : old ? old.startContainer : null;
    var at = spot ? spot.offset : old ? old.startOffset : 0;
    if (!node || node.nodeType !== 3) return '';
    var range = document.createRange();
    range.setStart(node, Math.max(0, Math.min(at, node.length) - 1));
    range.setEnd(node, Math.min(node.length, at + 1));
    var box = range.getBoundingClientRect();
    if (x < box.left - 40 || x > box.right + 40 || y < box.top - 12 || y > box.bottom + 12) return '';
    var text = node.nodeValue;
    var from = text.slice(0, at).search(/[^.!?]*$/);
    var stop = text.slice(at).search(/[.!?](\s|$)/);
    var out = text.slice(from, stop < 0 ? text.length : at + stop + 1).replace(/\s+/g, ' ').trim();
    return out.length > 140 ? out.slice(0, 138) + '…' : out;
  }
  window.addEventListener('message', function (event) {
    var ask = event.data;
    if (event.source !== window.parent || !ask) return;
    if (ask.board === 'at') {
      var el = document.elementFromPoint(ask.x, ask.y);
      var text = (el && el !== document.body && el !== document.documentElement && words(el)) || sentence(ask.x, ask.y);
      while (!text && el && (el = el.parentElement) && el !== document.body && el !== document.documentElement) text = words(el);
      window.parent.postMessage({ board: 'at', id: ask.id, text: text }, '*');
    } else if (ask.board === 'measure') {
      last = 0;
      measure();
    }
  });
  document.addEventListener(
    'click',
    function (event) {
      var link = event.target && event.target.closest && event.target.closest('a[href]');
      if (!link || document.getElementById('t3-theme')) return;
      if (/^https?:/.test(link.protocol) && link.host !== location.host) {
        link.target = '_blank';
        link.rel = 'noopener';
      }
    },
    true,
  );
  window.addEventListener('load', measure);
  document.addEventListener('DOMContentLoaded', function () {
    measure();
    if (window.ResizeObserver) new ResizeObserver(measure).observe(document.body);
  });
})();
