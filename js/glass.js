/* Bart — Liquid Glass: поведение (v11). Подключается после app.js; ничего не знает о логике чатов,
   только оформляет: блик за курсором, «линза» в списке чатов, анимация появления сообщений,
   View Transitions (смена темы и чата), состояние поля ввода. Эффекты сами упрощаются на телефонах («лёгкий» режим) и при отключённых анимациях. */
(() => {
  const $ = s => document.querySelector(s), root = document.documentElement;
  /* режимы берутся из html[data-anim] (full | soft | off) и html[data-lite] — их выставляет index.html и настройки; системная «уменьшить движение» даёт «мягкий» режим, а не полное отключение */
  const mode = () => ({ anim: root.dataset.anim || 'full', lite: root.dataset.lite === '1' });
  let { anim, lite } = mode();
  let reduce = anim === 'off', rich = anim === 'full' && !lite;       // rich — «дорогие» эффекты: блик за курсором, параллакс, преломление, View Transitions
  let vtOK = !!document.startViewTransition && rich;
  document.addEventListener('bart:perf', () => {
    ({ anim, lite } = mode()); reduce = anim === 'off'; rich = anim === 'full' && !lite; vtOK = !!document.startViewTransition && rich;
    if (!rich) root.classList.remove('refract');
  });

  /* 1. Chromium: настоящее преломление через SVG-фильтр (в Firefox/Safari остаётся стекло с размытием) */
  try {
    if (rich && navigator.userAgentData && navigator.userAgentData.brands.some(b => /Chromium/i.test(b.brand))) root.classList.add('refract');
  } catch (e) {}

  /* 2. Блик, который следует за курсором, и лёгкий параллакс фона */
  const SEL = '#side,header,.box,.card,.sug button,.fc,.code,.send,#tobot,#vbar,.btn,.ci,#toast,.lbn';
  let raf = 0, tgt = null, ex = innerWidth / 2, ey = innerHeight / 2;
  addEventListener('pointermove', e => { if (!rich) return; ex = e.clientX; ey = e.clientY; tgt = e.target; if (!raf) raf = requestAnimationFrame(tick); }, { passive: true });
  function tick() {
    raf = 0;
    const t = tgt && tgt.closest && tgt.closest(SEL);
    if (t) { const r = t.getBoundingClientRect(); t.style.setProperty('--mx', (ex - r.left).toFixed(0) + 'px'); t.style.setProperty('--my', (ey - r.top).toFixed(0) + 'px'); }
    if (rich) { root.style.setProperty('--px', (ex / innerWidth - .5).toFixed(3)); root.style.setProperty('--py', (ey / innerHeight - .5).toFixed(3)); }
  }

  /* 3. «Линза» в списке чатов: стеклянная капля едет к активному чату и за курсором (как переключатель вкладок в iOS) */
  const list = $('#list');
  if (list) {
    let lens = null, hov = null, lastY = 0, lastH = 42;
    const place = () => {
      if (!lens || !lens.isConnected) {
        lens = document.createElement('i'); lens.className = 'lens';
        lens.style.transform = 'translateY(' + lastY + 'px)'; lens.style.height = lastH + 'px';
        list.prepend(lens);
        void lens.offsetWidth;
      }
      const t = hov && hov.isConnected ? hov : list.querySelector('.ci.on');
      if (!t) { lens.style.opacity = '0'; return; }
      lastY = t.offsetTop; lastH = t.offsetHeight;
      lens.style.transform = 'translateY(' + lastY + 'px)'; lens.style.height = lastH + 'px'; lens.style.opacity = '1';
    };
    new MutationObserver(m => {
      if (m.every(x => [...x.addedNodes].every(n => n === lens) && [...x.removedNodes].length === 0)) return;
      requestAnimationFrame(place);
    }).observe(list, { childList: true, attributes: true, subtree: true, attributeFilter: ['class'] });
    list.addEventListener('pointerover', e => { const t = e.target.closest('.ci'); if (t !== hov) { hov = t; place(); } });
    list.addEventListener('pointerleave', () => { hov = null; place(); });
    requestAnimationFrame(place);
  }

  /* 4. Появление сообщений: только новые (при смене чата отвечает View Transition) */
  const msgs = $('#msgs');
  if (msgs) {
    let prevN = 0, prevSig = '';
    new MutationObserver(() => {
      const ms = [...msgs.children].filter(x => x.classList && x.classList.contains('m'));
      const sig = ms[0] ? ms[0].textContent.slice(0, 40) : '';
      const same = sig === prevSig && prevN > 0;
      ms.forEach((el, i) => {
        if (same) { if (i >= prevN) el.classList.add('enter'); }
        else if (!vtOK && !reduce) { el.style.setProperty('--d', Math.min(i, 8) * 45 + 'ms'); el.classList.add('enter'); }
      });
      prevN = ms.length; prevSig = sig;
    }).observe(msgs, { childList: true });
    const hd = $('header');
    msgs.addEventListener('scroll', () => hd && hd.classList.toggle('scrolled', msgs.scrollTop > 6), { passive: true });
  }

  /* 5. Поле ввода: пульсирующее «гало» у кнопки отправки, когда есть что отправлять */
  const inp = $('#inp'), box = document.querySelector('.box');
  if (inp && box) {
    const upd = () => box.classList.toggle('has', !!inp.value.trim() || !!document.querySelector('#chips .tn,#chips .chip'));
    inp.addEventListener('input', upd); document.addEventListener('click', () => setTimeout(upd, 60)); document.addEventListener('keyup', upd);
    const ch = $('#chips'); if (ch) new MutationObserver(upd).observe(ch, { childList: true, subtree: true });
    setInterval(() => { if (!document.hidden) upd(); }, 1000);   // страховка: поле очищается из кода без события
  }

  /* 6. View Transitions: круговое раскрытие при смене темы и «перелистывание» при смене чата */
  const th = $('#theme'), thOrig = th && th.onclick;
  if (th && thOrig) {
    th.onclick = null;
    th.addEventListener('click', e => {
      const r = th.getBoundingClientRect();
      root.style.setProperty('--vx', (r.left + r.width / 2) + 'px'); root.style.setProperty('--vy', (r.top + r.height / 2) + 'px');
      if (vtOK) {
        root.classList.add('vt-theme');
        const vt = document.startViewTransition(() => thOrig.call(th, e));
        vt.finished.finally(() => root.classList.remove('vt-theme'));
      } else thOrig.call(th, e);
    });
  }
  const swap = (el, pick) => {
    const orig = el && el.onclick;
    if (!el || !orig || !vtOK) return;
    el.onclick = null;
    el.addEventListener('click', e => {
      if (pick && !pick(e)) { orig.call(el, e); return; }
      root.classList.add('vt-chat');
      const vt = document.startViewTransition(async () => { await orig.call(el, e); });
      vt.finished.finally(() => root.classList.remove('vt-chat'));
    });
  };
  swap(list, e => !!e.target.closest('.ci') && !e.target.closest('[data-del]'));
  swap($('#new'));
})();
