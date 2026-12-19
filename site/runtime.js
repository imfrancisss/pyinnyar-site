/* Tiny runtime that runs the Pyinnyar draft pages outside the Claude artifact viewer. */
(function () {
  var esc = function (v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  function lookup(scope, path) {
    var parts = path.trim().split('.'); var v = scope;
    for (var i = 0; i < parts.length; i++) { if (v == null) return undefined; v = v[parts[i]]; }
    return v;
  }
  function parse(src) {
    var re = /<(\/?)sc-(if|for)\b([^>]*)>/g, root = { children: [] }, stack = [root], last = 0, m;
    function text(s) { if (s) stack[stack.length - 1].children.push({ t: 'text', s: s }); }
    while ((m = re.exec(src))) {
      text(src.slice(last, m.index)); last = re.lastIndex;
      if (m[1]) { stack.pop(); continue; }
      var attrs = m[3], node = { t: m[2], children: [] };
      if (m[2] === 'if') node.expr = (/value="\{\{\s*([\w.]+)\s*\}\}"/.exec(attrs) || [])[1];
      else { node.list = (/list="\{\{\s*([\w.]+)\s*\}\}"/.exec(attrs) || [])[1]; node.as = (/\bas="([\w]+)"/.exec(attrs) || [])[1]; }
      stack[stack.length - 1].children.push(node); stack.push(node);
    }
    text(src.slice(last)); return root;
  }
  function sub(s, scope, handlers) {
    s = s.replace(/\son(Click|Change|Input|KeyDown)="\{\{\s*([\w.]+)\s*\}\}"/g, function (_, ev, p) {
      var fn = lookup(scope, p); if (typeof fn !== 'function') return '';
      handlers.push(fn); return ' data-h-' + ev.toLowerCase() + '="' + (handlers.length - 1) + '"';
    });
    s = s.replace(/(\s)([\w:-]+)="\{\{\s*([\w.]+)\s*\}\}"/g, function (_, sp, name, p) {
      var v = lookup(scope, p);
      if (v === false || v == null) return '';
      if (v === true) return sp + name + '=""';
      return sp + name + '="' + esc(v) + '"';
    });
    return s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, function (_, p) { var v = lookup(scope, p); return v == null || v === false ? '' : esc(v); });
  }
  function render(node, scope, handlers) {
    var out = '';
    for (var i = 0; i < node.children.length; i++) {
      var c = node.children[i];
      if (c.t === 'text') out += sub(c.s, scope, handlers);
      else if (c.t === 'if') { if (lookup(scope, c.expr)) out += render(c, scope, handlers); }
      else if (c.t === 'for') {
        var list = lookup(scope, c.list) || [];
        for (var j = 0; j < list.length; j++) { var sc = Object.create(scope); sc[c.as] = list[j]; out += render(c, sc, handlers); }
      }
    }
    return out;
  }
  function DCLogic(props) { this.props = props || {}; this.state = {}; this.__mounted = false; }
  DCLogic.prototype.setState = function (o) { Object.assign(this.state, o); if (this.__render && !this.__quiet) this.__render(); };
  window.DCLogic = DCLogic;

  /* Fluid click ripple wave on buttons and tappable links */
  document.addEventListener('pointerdown', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('button, a.py-set-row, nav[aria-label="Main"] a, .py-set-card a') : null;
    if (!el || el.disabled) return;
    var r = el.getBoundingClientRect();
    var size = Math.max(r.width, r.height) * 0.9;
    var sp = document.createElement('span');
    sp.className = 'py-ripple';
    sp.style.width = sp.style.height = size + 'px';
    sp.style.left = (e.clientX - r.left) + 'px';
    sp.style.top = (e.clientY - r.top) + 'px';
    el.appendChild(sp);
    setTimeout(function () { if (sp.parentNode) sp.parentNode.removeChild(sp); }, 560);
  }, { passive: true });

  window.DC = {
    mount: function (Comp, templateSrc) {
      var inst = new Comp({}), tree = parse(templateSrc), root = document.getElementById('root'), handlers = [];
      function fixLinks(el) {
        var as = el.querySelectorAll('a[href]');
        for (var i = 0; i < as.length; i++) {
          var h = as[i].getAttribute('href');
          if (/\.dc\.html/.test(h)) as[i].setAttribute('href', h.replace(/Main\.dc\.html/, 'index.html').replace(/\.dc\.html/, '.html'));
        }
      }
      inst.__render = function () {
        var ae = document.activeElement, idx = -1, selS = null, selE = null, sel = 'input,textarea,select,button,a';
        var controls = root.querySelectorAll(sel);
        if (ae && root.contains(ae)) { idx = Array.prototype.indexOf.call(controls, ae); try { selS = ae.selectionStart; selE = ae.selectionEnd; } catch (e) {} }
        var sx = window.scrollX, sy = window.scrollY, scr = {}, all = root.querySelectorAll('*');
        for (var i = 0; i < all.length; i++) if (all[i].scrollLeft || all[i].scrollTop) scr[all[i].id || ('#' + i)] = [all[i].scrollLeft, all[i].scrollTop];
        handlers = []; inst.__dirty = false; var vals = inst.renderVals();
        root.innerHTML = render(tree, vals, handlers);
        fixLinks(root);
        var sels = root.querySelectorAll('select[value]'); for (var k = 0; k < sels.length; k++) sels[k].value = sels[k].getAttribute('value');
        var tas = root.querySelectorAll('textarea[value]'); for (var q = 0; q < tas.length; q++) tas[q].value = tas[q].getAttribute('value');
        var nodes = root.querySelectorAll('*'); for (var key in scr) { var el = key.charAt(0) === '#' ? nodes[+key.slice(1)] : document.getElementById(key); if (el) { el.scrollLeft = scr[key][0]; el.scrollTop = scr[key][1]; } }
        if (idx >= 0 && !(ae && ae.tagName === 'SELECT')) { var nc = root.querySelectorAll(sel)[idx]; if (nc) { nc.focus({ preventScroll: true }); try { if (selS != null) nc.setSelectionRange(selS, selE); } catch (e) {} } }
        window.scrollTo(sx, sy);
        document.documentElement.lang = inst.state.lang || 'en';
      };
      ['click', 'change', 'input', 'keydown'].forEach(function (ev) {
        root.addEventListener(ev, function (e) {
          var t = e.target.closest ? e.target.closest('[data-h-' + ev + ']') : null;
          if (t && root.contains(t)) {
            // Typing keys must stay cheap: only refresh the handlers (a full template pass) for real actions, not for every letter.
            if (ev !== 'input' && inst.__dirty && (ev !== 'keydown' || e.key === 'Enter')) { var h2 = []; try { render(tree, inst.renderVals(), h2); handlers = h2; inst.__dirty = false; } catch (x) {} }
            var fn = handlers[+t.getAttribute('data-h-' + ev)];
            if (fn) { if (ev === 'input') { inst.__quiet = true; inst.__dirty = true; } try { fn(e); } finally { inst.__quiet = false; } }
          }
        });
      });
      inst.__render();
    }
  };
})();
