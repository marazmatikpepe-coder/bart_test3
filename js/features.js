/* =====================================================================
   Bart 1.4 — features.js
   Всё новое, что не относится к ядру чата (app.js):
   · переключатель версий в «чёлке» (Fast / DeepThink / VENERA);
   · кнопки «Размышление» и «Интернет» в строке ввода;
   · проекты (инструкции + файлы), библиотека всех файлов, GitHub, геолокация, плагины;
   · интернет-агент (поиск + чтение страниц через воркер), локальный three.js для 3D;
   · настройки анимаций и «лёгкого» режима для слабых телефонов.
   Модуль получает от app.js объект A (window.__bart) и возвращает хуки, которые app.js вызывает при ответе.
   ===================================================================== */
import createBrain from './brain.js';
import createVoice from './voice.js';

export default function init(A) {
  const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
  const esc = A.esc, ic = A.ic, S = A.S, R = document.documentElement;
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const jget = (k, d) => { try { const v = JSON.parse(lsGet(k)); return v == null ? d : v; } catch { return d; } };
  const tmo = ms => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
  const uniq = (a, f = x => x) => { const s = new Set(); return a.filter(x => { const k = f(x); if (s.has(k)) return false; s.add(k); return true; }); };
  const hooks = {};
  let nt;
  const note = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(nt); nt = setTimeout(() => t.hidden = true, 2600); };

  /* ---------- 1. Переключатель версий в «чёлке» ---------- */
  const vbtn = $('#ver'), vmenu = $('#vmenu');
  if (vbtn && vmenu) {
    vmenu.innerHTML = Object.values(A.VERS).map(v =>
      `<button type="button" role="option" data-v="${v.id}"><span class="vi"><img src="${A.logo ? 'logo-' + v.id + '.png' : ''}" alt=""></span><span class="vt"><b>${esc(v.name)}</b><small>${esc(v.desc)}</small></span><span class="vc">${ic('check')}</span></button>`).join('');
    const paintVer = () => {
      const v = A.VERS[A.getVer()];
      $('.vic', vbtn).innerHTML = '<img src="logo-' + v.id + '.png" alt="">';
      $$('#hero img, .m.a .av, .brand img').forEach(i => i.setAttribute('src', 'logo-' + v.id + '.png'));
      $('.vn', vbtn).innerHTML = 'Bart 1.4 <b>' + esc(v.short) + '</b>';
      R.dataset.ver = v.id;
      $$('[data-v]', vmenu).forEach(b => { const on = b.dataset.v === v.id; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    };
    let vt;
    const vOpen = () => { clearTimeout(vt); vmenu.hidden = false; vbtn.setAttribute('aria-expanded', 'true'); requestAnimationFrame(() => requestAnimationFrame(() => vmenu.classList.add('open'))); };
    const vClose = () => { vmenu.classList.remove('open'); vbtn.setAttribute('aria-expanded', 'false'); clearTimeout(vt); vt = setTimeout(() => vmenu.hidden = true, 220); };
    vbtn.onclick = e => { e.stopPropagation(); vmenu.classList.contains('open') ? vClose() : vOpen(); };
    vmenu.onclick = e => {
      const b = e.target.closest('[data-v]'); if (!b) return;
      A.setVer(b.dataset.v); paintVer(); vClose();
      vbtn.classList.remove('pulse'); void vbtn.offsetWidth; vbtn.classList.add('pulse');
      note(A.VERS[b.dataset.v].name + ' — ' + A.VERS[b.dataset.v].desc.split(':')[0].toLowerCase());
    };
    document.addEventListener('pointerdown', e => { if (!vmenu.hidden && !e.target.closest('.vwrap')) vClose(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !vmenu.hidden) vClose(); });
    paintVer();
  }

  /* ---------- 2. «Размышление» и «Интернет» в строке ввода ---------- */
  S.think = lsGet('bart_think') === '1';
  S.web = lsGet('bart_web') === '1';
  const bThink = $('#think'), bWeb = $('#web');
  const syncToggles = () => {
    if (bThink) { bThink.classList.toggle('on', !!S.think); bThink.setAttribute('aria-pressed', !!S.think); }
    if (bWeb) { bWeb.classList.toggle('on', !!S.web); bWeb.setAttribute('aria-pressed', !!S.web); }
  };
  if (bThink) bThink.onclick = () => { S.think = !S.think; lsSet('bart_think', S.think ? '1' : '0'); syncToggles(); note(S.think ? 'Размышление включено: Bart сначала продумает ответ и покажет ход мыслей' : 'Размышление выключено'); };
  if (bWeb) bWeb.onclick = () => { S.web = !S.web; lsSet('bart_web', S.web ? '1' : '0'); syncToggles(); note(S.web ? 'Интернет включён: Bart будет искать в сети для каждого ответа' : 'Интернет выключен (VENERA включает его сама, когда нужно)'); };
  syncToggles();

  /* высота поля ввода → отступ в конце списка сообщений (чтобы ничего не пряталось под полем) */
  try {
    const ft = $('main footer'), ms = $('#msgs');
    if (ft && ms && window.ResizeObserver) new ResizeObserver(() => ms.style.setProperty('--fh', ft.offsetHeight + 'px')).observe(ft);
  } catch {}

  /* ---------- 3. Анимации и «лёгкий» режим ---------- */
  const setAnim = v => { lsSet('bart_anim', v); R.dataset.anim = v; document.dispatchEvent(new Event('bart:perf')); };
  const setLite = v => {
    lsSet('bart_lite', v);
    const weak = matchMedia('(pointer:coarse)').matches || innerWidth <= 820 || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
    R.dataset.lite = (v === 'on' || (v === 'auto' && weak)) ? '1' : '0';
    document.dispatchEvent(new Event('bart:perf'));
  };

  /* ---------- 4. Проекты ---------- */
  const pkey = () => 'bart_projects_' + A.uid();
  let projects = jget(pkey(), []);
  const psave = async () => {
    lsSet(pkey(), JSON.stringify(projects)); lsSet(pkey() + '_t', String(Date.now()));
    const fs = A.fs();
    if (fs) { try { await fs.setDoc(fs.doc(fs.db, 'users', A.uid(), 'meta', 'projects'), { list: JSON.parse(JSON.stringify(projects)), updated: Date.now() }); } catch (e) { console.warn('проекты: облако недоступно', e); } }
  };
  const pload = async () => {
    projects = jget(pkey(), []);
    const fs = A.fs();
    if (fs) {
      try {
        const d = await fs.getDoc(fs.doc(fs.db, 'users', A.uid(), 'meta', 'projects'));
        if (d.exists()) { const x = d.data(); if (+x.updated > +(lsGet(pkey() + '_t') || 0) || !projects.length) { projects = x.list || []; lsSet(pkey(), JSON.stringify(projects)); lsSet(pkey() + '_t', String(x.updated || Date.now())); } }
        else if (projects.length) psave();
      } catch (e) { console.warn('проекты: не загрузились из облака', e); }
    }
    const act = lsGet('bart_pactive_' + A.uid());
    S.pid = S.pf = projects.some(p => p.id === act) ? act : null;
    renderPF(); A.renderList(A.CH);
  };
  const setActive = id => {
    S.pid = S.pf = id || null; lsSet('bart_pactive_' + A.uid(), id || ''); renderPF(); A.renderList(A.CH);
  };
  function renderPF() {
    const box = $('#pfilter'); if (!box) return;
    box.hidden = !projects.length;
    box.innerHTML = projects.length ? `<button type="button" class="pf ${!S.pf ? 'on' : ''}" data-p="">Все чаты</button>` + projects.map(p => `<button type="button" class="pf ${S.pf === p.id ? 'on' : ''}" data-p="${p.id}">${ic('folder')}<span>${esc(p.name)}</span></button>`).join('') : '';
    const b = $('#pbadge'), p = projects.find(x => x.id === S.pid);
    if (b) { b.hidden = !p; if (p) b.innerHTML = ic('folder') + '<span>Проект: <b>' + esc(p.name) + '</b></span><i class="x">✕</i>'; }
  }
  if ($('#pfilter')) $('#pfilter').onclick = e => { const b = e.target.closest('[data-p]'); if (b) setActive(b.dataset.p); };
  if ($('#pbadge')) $('#pbadge').onclick = () => setActive(null);
  hooks.projectCtx = c => {
    const p = projects.find(x => x.id === (c && c.pid)); if (!p) return '';
    let s = '\n[ПРОЕКТ «' + p.name + '» — постоянные инструкции и материалы пользователя; соблюдай их во всех ответах этого чата]';
    if (p.instr) s += '\nИнструкции: ' + p.instr.slice(0, 2000);
    const fl = (p.files || []).filter(f => f.x); let left = 5000;
    if (fl.length) {
      s += '\nФайлы проекта:';
      fl.forEach((f, i) => { const k = Math.max(400, Math.floor(left / (fl.length - i))), x = f.x.slice(0, k); left -= x.length; s += '\n=== ' + f.n + ' ===\n' + x + (f.x.length > k ? '\n…[файл сокращён]' : ''); });
    }
    return s;
  };

  /* ---------- 5. Геолокация ---------- */
  const geoGet = () => jget('bart_geo', null);
  const geoNow = () => { const g = geoGet(); return g && g.on && g.lat != null ? g : null; };
  const getPos = () => new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Браузер не поддерживает геолокацию'));
    navigator.geolocation.getCurrentPosition(p => res(p.coords), e => rej(new Error(e.code === 1 ? 'Доступ к геолокации запрещён: разрешите его для сайта в настройках браузера' : 'Не удалось определить местоположение')), { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
  });
  async function geocode(lat, lon) {
    for (const px of A.PROXIES) { try { const r = await fetch(px + '/geo?lat=' + lat + '&lon=' + lon, { signal: tmo(8000) }); if (r.ok) { const j = await r.json(); if (j.display) return j; } } catch {} }
    try {
      const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=ru&lat=' + lat + '&lon=' + lon, { signal: tmo(8000) });
      const j = await r.json(), a = j.address || {};
      return { display: j.display_name || '', city: a.city || a.town || a.village || a.municipality || a.state || '', country: a.country || '' };
    } catch {}
    return null;
  }
  async function geoRefresh(force) {
    const g = geoGet(); if (!g || !g.on) return;
    if (!force && Date.now() - (g.t || 0) < 15 * 60 * 1000) return;
    const c = await getPos(), p = await geocode(c.latitude, c.longitude);
    lsSet('bart_geo', JSON.stringify({ on: 1, lat: +c.latitude.toFixed(5), lon: +c.longitude.toFixed(5), acc: Math.round(c.accuracy || 0), place: p ? (p.display || '') : '', city: p ? (p.city || '') : '', country: p ? (p.country || '') : '', t: Date.now() }));
  }
  hooks.geoCtx = () => {
    const g = geoNow(); if (!g) return '';
    return '\nМестоположение пользователя (он сам включил геолокацию): ' + (g.place || g.city || 'адрес не определён') + '. Координаты ' + g.lat + ', ' + g.lon + (g.acc ? ' (±' + g.acc + ' м)' : '') + '. Учитывай его в вопросах «рядом», о погоде, времени, маршрутах и местных сервисах. Ссылку на карту давай так: https://www.openstreetmap.org/?mlat=' + g.lat + '&mlon=' + g.lon + '#map=16/' + g.lat + '/' + g.lon;
  };
  hooks.ctx = c => [hooks.projectCtx(c), hooks.geoCtx()].filter(Boolean).join('\n');
  if (geoNow()) geoRefresh().catch(() => {});

  /* ---------- 6. Плагины (свои HTTP-инструменты для агента) ---------- */
  const loadPlugins = () => jget('bart_plugins', []);
  const savePlugins = l => lsSet('bart_plugins', JSON.stringify(l));

  /* ---------- 7. Интернет-агент ---------- */
  const WEB_RE = /сегодня|сейчас|новост|курс\s+(?:доллар|евро|валют|биткоин|рубл)|погод|последн\w+\s+верси|актуальн|что нового|в\s+202[4-9]|202[5-9]\s+год|найди в интернет|загугли|поищи|в сети|цена на|сколько стоит|рядом|поблизости|ближайш|near me|как добраться|маршрут|адрес|режим работы|расписани|результат матч|кто выиграл|https?:\/\/\S+/i;
  const LOCAL_RE = /рядом|поблизости|ближайш|near me|как добраться|маршрут|адрес|режим работы|где купить|где поесть|погод/i;
  hooks.needsWeb = t => WEB_RE.test(t || '');
  /* общая память ответов (js/brain.js) и голосовой режим (js/voice.js) */
  const brain = createBrain({ fs: A.fs, uid: A.uid, needsWeb: t => hooks.needsWeb(t) });
  hooks.brain = brain;
  let voice = null; try { voice = createVoice(A, hooks); } catch (e) { console.warn('voice.js', e); }
  const msgsEl = $('#msgs');
  if (msgsEl) msgsEl.addEventListener('click', e => {
    const b = e.target.closest('[data-brain-bad]'); if (!b) return;
    const mi = +b.dataset.brainBad, m = S.chat && S.chat.msgs[mi], q = S.chat && S.chat.msgs[mi - 1];
    if (!m || !m.brain || !q) return;
    brain.report(m.brain); $('#inp').value = 'Этот ответ неточный, ответь заново и подробнее: ' + (q.t || ''); A.send(); note('Спрашиваю модели…');
  });
  let webWarned = false;
  async function wjson(path, sig, ms = 12000) {
    for (const px of A.PROXIES) {
      try {
        const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms), on = () => ac.abort();
        sig && sig.addEventListener('abort', on);
        try {
          const r = await fetch(px + path, { signal: ac.signal });
          if (r.ok) { const j = await r.json(); if (j && !j.error) return j; }
        } finally { clearTimeout(t); sig && sig.removeEventListener('abort', on); }
      } catch (e) { if (sig && sig.aborted) throw new DOMException('', 'AbortError'); }
    }
    return null;
  }
  hooks.agent = async o => {
    const text = (o.text || '').trim(), geo = geoNow(), plugins = loadPlugins().filter(p => p.on && p.url && p.name);
    const urls = uniq((text.match(/https?:\/\/[^\s<>"')]+/g) || []).map(u => u.replace(/[.,;:!?]+$/, ''))).slice(0, 3);
    let queries = [], calls = [], planned = false;
    try {
      o.ph('agent', '');
      const sys = 'Ты — планировщик инструментов внутри ИИ-ассистента. Реши, нужны ли данные из интернета или плагины, чтобы ответить на сообщение пользователя. Верни ТОЛЬКО JSON без пояснений: {"queries":["…"],"plugins":[{"name":"…","input":"…"}]}. Правила: не больше 2 коротких поисковых запросов (3–8 слов, без лишних слов, на языке, на котором лучше найдётся ответ); плагины — только из списка и только если действительно нужны; если ответ не требует свежих данных из сети — верни пустые массивы.'
        + (plugins.length ? '\nПлагины:\n' + plugins.map(p => '- ' + p.name + ': ' + (p.desc || '')).join('\n') : '')
        + (geo && geo.city ? '\nГород пользователя: ' + geo.city : '') + '\nСегодня: ' + new Date().toLocaleDateString('ru-RU');
      const r = await o.ask(sys, 'Сообщение пользователя:\n' + text.slice(0, 900), { sig: o.sig, out: 300 });
      const j = JSON.parse((r.match(/\{[\s\S]*\}/) || ['x'])[0]);
      planned = true;
      queries = (Array.isArray(j.queries) ? j.queries : []).map(String).filter(Boolean).slice(0, 2);
      calls = (Array.isArray(j.plugins) ? j.plugins : []).slice(0, 2);
    } catch (e) { if (e.name === 'AbortError') throw e; }
    if (!queries.length && !calls.length && !urls.length) {
      if (planned && !o.explicit) return null;             // планировщик решил, что сеть не нужна
      queries = [text.replace(/https?:\/\/\S+/g, '').replace(/[?!.]+$/, '').slice(0, 120)];
    }
    if (geo && geo.city && LOCAL_RE.test(text)) queries = queries.map(q => q.toLowerCase().includes(geo.city.toLowerCase()) ? q : q + ' ' + geo.city);

    o.ph('web', '');
    const results = [];
    await Promise.all(queries.map(async q => { const r = await wjson('/web/search?q=' + encodeURIComponent(q) + '&n=6', o.sig, 10000); ((r && r.results) || []).forEach(x => results.push(x)); }));
    const items = uniq([...urls.map(u => ({ t: u, u, snippet: '' })), ...results.map(x => ({ t: x.title || x.url, u: x.url, snippet: x.snippet || '' }))], x => x.u.replace(/#.*$/, '')).slice(0, 6);
    const toRead = items.slice(0, Math.max(urls.length, 3)).slice(0, 4);
    o.ph('web', 'читаю страницы');
    await Promise.all(toRead.map(async it => { const j = await wjson('/web/fetch?u=' + encodeURIComponent(it.u), o.sig, 12000); if (j && j.text) { it.text = j.text; if (j.title) it.t = j.title; } }));

    let plug = '';
    for (const c of calls) {
      const p = plugins.find(x => x.name.toLowerCase() === String((c && c.name) || '').toLowerCase()); if (!p) continue;
      try {
        o.ph('agent', p.name);
        const r = await fetch(p.url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: String(c.input || text).slice(0, 1000), text, location: geo ? { lat: geo.lat, lon: geo.lon, city: geo.city } : null }), signal: tmo(15000) });
        const tx = (await r.text()).slice(0, 3000);
        if (r.ok && tx) plug += '\n[Плагин «' + p.name + '»]\n' + tx + '\n';
      } catch (e) { console.warn('плагин', p.name, e); }
    }

    const got = items.some(i => i.text || i.snippet) || plug;
    if (!got) {
      if (!webWarned) { webWarned = true; note('Интернет-агент не получил данных: обновите код воркера (proxy/worker.js) и нажмите Deploy'); }
      return o.explicit ? { ctx: '(поиск в интернете не удался — сеть недоступна. Честно скажи об этом пользователю и ответь тем, что знаешь, с оговоркой, что данные могут быть устаревшими.)', srcs: [] } : null;
    }
    let ctx = 'Запросы: ' + (queries.join('; ') || '—') + '. Сегодня ' + new Date().toLocaleDateString('ru-RU') + '.';
    items.forEach((it, i) => { ctx += '\n\n[' + (i + 1) + '] ' + it.t + ' — ' + it.u + (it.snippet ? '\nКратко: ' + it.snippet : '') + (it.text ? '\nТекст страницы: ' + it.text.slice(0, 1800).replace(/\n{2,}/g, '\n') : ''); });
    ctx += plug;
    return { ctx: ctx.slice(0, 9000), srcs: items.map(i => ({ t: i.t, u: i.u })) };
  };

  /* ---------- 8. three.js для 3D (если положить three.min.js рядом с index.html) ---------- */
  let three = null;
  fetch('three.min.js').then(r => r.ok ? r.text() : '').then(s => { if (s && s.length > 100000 && /THREE/.test(s)) three = s; }).catch(() => {});
  hooks.has3D = () => !!three;
  hooks.inject3D = html => {
    if (!three || !/three(\.min)?\.js/i.test(html)) return html;
    return html.replace(/<script[^>]+src=["'][^"']*three(?:\.min)?\.js[^"']*["'][^>]*>\s*<\/script>/gi, () => '<script>' + three.replace(/<\/script/gi, '<\\/script') + '</script>');
  };

  /* ---------- 9. Окно-«лист» (sheet) и его разделы ---------- */
  const sheet = $('#sheet'), sbody = $('#sh-body'), stitle = $('#sh-t'), sback = $('#sh-back');
  const ST = { stack: [], gh: { repos: null, q: '', repo: null, tree: null, filter: '', sel: new Set(), busy: '' }, lib: { q: '', k: 'all' }, pf: null };
  let curView = null;
  const VIEWS = {};
  function render() {
    const v = VIEWS[curView.name]; if (!v) return;
    const top = sbody.scrollTop;
    stitle.textContent = typeof v.title === 'function' ? v.title() : v.title;
    sbody.innerHTML = v.html();
    sback.hidden = !curView.back;
    sbody.scrollTop = top;
    if (v.after) v.after();
  }
  function openSheet(name, back) {
    curView = { name, back: back || null };
    render();
    sheet.hidden = false; sheet.classList.remove('closing');
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('on')));
    document.body.classList.add('sheet-open');
  }
  function go(name, back) { curView = { name, back: back || null }; sbody.scrollTop = 0; render(); }
  function closeSheet() {
    if (sheet.hidden) return;
    sheet.classList.remove('on'); sheet.classList.add('closing');
    setTimeout(() => { sheet.hidden = true; sheet.classList.remove('closing'); document.body.classList.remove('sheet-open'); }, 280);
  }
  $('#sh-x').onclick = closeSheet;
  $('.sh-bg', sheet).onclick = closeSheet;
  sback.onclick = () => curView.back && go(curView.back);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });
  $$('[data-sheet]').forEach(b => b.onclick = () => { document.body.classList.remove('side'); openSheet(b.dataset.sheet); });

  const ACT = {};
  sbody.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b && ACT[b.dataset.act]) ACT[b.dataset.act](b, e); });
  sbody.addEventListener('change', e => { const i = e.target.closest('[data-in]'); if (i && ACT['in:' + i.dataset.in]) ACT['in:' + i.dataset.in](i, e); });
  sbody.addEventListener('input', e => { const i = e.target.closest('[data-ty]'); if (i && ACT['ty:' + i.dataset.ty]) ACT['ty:' + i.dataset.ty](i, e); });

  const seg = (act, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" data-act="${act}" data-v="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const sw = (key, on, title, sub, extra = '') => `<label class="sw"><input type="checkbox" data-in="${key}" ${on ? 'checked' : ''} ${extra}><span class="tg"></span><span class="tt"><b>${title}</b><small>${sub}</small></span></label>`;

  /* --- проекты --- */
  VIEWS.projects = {
    title: 'Проекты',
    html: () => {
      const cnt = id => [...A.GH, ...A.CH].filter(c => c.pid === id).length;
      return `<p class="lead">Проект — это папка чатов с общими инструкциями и файлами: Bart помнит их в каждом чате проекта.</p>
      <button type="button" class="btn big" data-act="p-new">${ic('plus')} Новый проект</button>
      <div class="cards">${projects.length ? projects.map(p => `<div class="pc ${S.pid === p.id ? 'cur' : ''}"><div class="pt">${ic('folder')}<b>${esc(p.name)}</b>${S.pid === p.id ? '<em>активен</em>' : ''}</div>
        <small>${(p.files || []).length} файл. · ${cnt(p.id)} чат. ${p.instr ? '· есть инструкции' : ''}</small>
        <div class="pa"><button type="button" class="btn alt sm" data-act="p-use" data-id="${p.id}">${S.pid === p.id ? 'Снять' : 'Выбрать'}</button><button type="button" class="btn alt sm" data-act="p-edit" data-id="${p.id}">Изменить</button><button type="button" class="icb" data-act="p-del" data-id="${p.id}" title="Удалить">${ic('delete')}</button></div></div>`).join('') : '<p class="empty">Пока нет проектов. Создайте первый — например «Мой сайт» или «Диплом».</p>'}</div>`;
    }
  };
  ACT['p-new'] = () => { ST.pf = { id: null, name: '', instr: '', files: [] }; go('pform', 'projects'); };
  ACT['p-edit'] = b => { const p = projects.find(x => x.id === b.dataset.id); if (!p) return; ST.pf = JSON.parse(JSON.stringify(p)); go('pform', 'projects'); };
  ACT['p-use'] = b => { setActive(S.pid === b.dataset.id ? null : b.dataset.id); render(); if (S.pid) { closeSheet(); A.S.chat = null; A.renderMsgs(); note('Проект выбран: новые чаты попадут в него'); } };
  ACT['p-del'] = b => { const p = projects.find(x => x.id === b.dataset.id); if (!p || !confirm('Удалить проект «' + p.name + '»? Чаты останутся.')) return; projects = projects.filter(x => x.id !== p.id); if (S.pid === p.id) setActive(null); psave(); renderPF(); render(); };
  VIEWS.pform = {
    title: () => ST.pf && ST.pf.id ? 'Изменить проект' : 'Новый проект',
    html: () => `<label class="fld">Название<input id="pf-name" type="text" maxlength="60" placeholder="Например: Сайт кофейни" value="${esc(ST.pf.name)}"></label>
      <label class="fld">Инструкции для Bart<textarea id="pf-instr" rows="5" placeholder="Как отвечать, стиль, технологии, ограничения… Например: «Пиши на TypeScript, без библиотек, комментарии по-русски»">${esc(ST.pf.instr)}</textarea></label>
      <div class="fld"><span>Файлы проекта</span><div class="pfiles">${ST.pf.files.map((f, i) => `<span class="chip">${ic('attachFile')} ${esc(f.n)} <b data-act="pf-rm" data-i="${i}">✕</b></span>`).join('') || '<small>Добавьте техзадание, код, заметки — Bart будет опираться на них.</small>'}</div>
        <button type="button" class="btn alt sm" data-act="pf-add">${ic('attachFile')} Добавить файлы</button><input type="file" id="pf-file" multiple hidden></div>
      <button type="button" class="btn big" data-act="pf-save">Сохранить</button>`,
    after: () => { const f = $('#pf-file'); if (f) f.onchange = async () => { for (const x of [...f.files].slice(0, 10)) { try { const tx = await A.readText(x); if (tx) ST.pf.files.push({ n: x.name, x: tx.slice(0, 30000) }); else note(x.name + ': нет текста'); } catch (e) { note(x.name + ': ' + (e.message || 'не прочитался')); } } syncPF(); render(); }; }
  };
  const syncPF = () => { const n = $('#pf-name'), i = $('#pf-instr'); if (n) ST.pf.name = n.value; if (i) ST.pf.instr = i.value; };
  ACT['pf-add'] = () => { syncPF(); $('#pf-file').click(); };
  ACT['pf-rm'] = b => { syncPF(); ST.pf.files.splice(+b.dataset.i, 1); render(); };
  ACT['pf-save'] = () => {
    syncPF(); const p = ST.pf; p.name = p.name.trim();
    if (!p.name) { note('Введите название проекта'); $('#pf-name').focus(); return; }
    const total = p.files.reduce((a, f) => a + f.x.length, 0); if (total > 150000) { note('Файлов слишком много: максимум ~150 000 символов на проект'); return; }
    if (p.id) projects = projects.map(x => x.id === p.id ? p : x); else { p.id = 'p' + Math.random().toString(36).slice(2, 9); p.created = Date.now(); projects.unshift(p); setActive(p.id); }
    psave(); renderPF(); go('projects'); note('Проект сохранён');
  };

  /* --- библиотека файлов --- */
  const fext = n => (String(n).split('.').pop() || '').slice(0, 4).toUpperCase();
  function collect() {
    const items = [], chats = uniq([...A.GH, ...A.CH], c => c.id);
    for (const c of chats) {
      const ts = c.updated || 0, base = { cid: c.id, ct: c.title || 'Чат', ts };
      (c.msgs || []).forEach(m => {
        if (m.r === 'user') (m.a || []).forEach(a => {
          if (a.k === 'img') { const u = A.imgSrc(a); if (u) items.push({ ...base, kind: 'img', name: a.n || 'фото', url: u }); }
          else items.push({ ...base, kind: 'file', name: a.n || 'файл', text: a.x || '', size: a.s || 0 });
        });
        else {
          if (m.img) items.push({ ...base, kind: 'gen', name: 'Картинка Bart', url: m.img });
          A.namedFiles(m.t || '').forEach(([n, code]) => items.push({ ...base, kind: 'code', name: n, text: code, size: code.length }));
        }
      });
    }
    return uniq(items, x => x.kind + '|' + (x.url || x.cid + x.name + (x.text || '').length)).sort((a, b) => b.ts - a.ts);
  }
  let libItems = [];
  const KINDS = [['all', 'Все'], ['img', 'Фото'], ['file', 'Файлы'], ['code', 'Код'], ['gen', 'Созданные']];
  const fmtSize = n => !n ? '' : n < 1024 ? n + ' Б' : n < 1048576 ? Math.round(n / 1024) + ' КБ' : (n / 1048576).toFixed(1) + ' МБ';
  const libFiltered = () => libItems.map((x, i) => ({ ...x, i })).filter(x => (ST.lib.k === 'all' || (ST.lib.k === 'img' ? (x.kind === 'img') : ST.lib.k === 'gen' ? (x.kind === 'gen') : x.kind === ST.lib.k)) && (!ST.lib.q || (x.name + ' ' + x.ct).toLowerCase().includes(ST.lib.q.toLowerCase())));
  VIEWS.library = {
    title: 'Библиотека файлов',
    html: () => {
      libItems = collect();
      return `<div class="srch2">${ic('search')}<input data-ty="lq" id="lq" type="search" placeholder="Поиск по файлам и чатам" value="${esc(ST.lib.q)}"></div>
      <div class="seg wrap">${KINDS.map(([k, l]) => `<button type="button" data-act="lk" data-v="${k}" class="${ST.lib.k === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div id="lgrid" class="lgrid">${libGrid()}</div>`;
    }
  };
  function libGrid() {
    const l = libFiltered();
    if (!l.length) return '<p class="empty">' + (libItems.length ? 'Ничего не найдено.' : 'Здесь появятся все фото и файлы из ваших чатов, а также то, что создал Bart.') + '</p>';
    return l.slice(0, 120).map(x => `<div class="lc" data-k="${x.kind}">
      <div class="lth" ${x.url ? `data-act="l-view" data-i="${x.i}"` : ''}>${x.url ? `<img loading="lazy" src="${esc(x.url)}" alt="">` : `<span class="fx">${esc(fext(x.name) || 'FILE')}</span>`}</div>
      <div class="lin"><b title="${esc(x.name)}">${esc(x.name)}</b><small>${esc(x.ct)}${x.size ? ' · ' + fmtSize(x.size) : ''}</small></div>
      <div class="lac"><button type="button" class="btn alt sm" data-act="l-add" data-i="${x.i}">В чат</button>${/\.html?$/i.test(x.name) && x.text ? `<button type="button" class="icb" data-act="l-run" data-i="${x.i}" title="Запустить">▶</button>` : ''}<button type="button" class="icb" data-act="l-dl" data-i="${x.i}" title="Скачать">${ic('download')}</button><button type="button" class="icb" data-act="l-chat" data-i="${x.i}" title="Открыть чат">${ic('search')}</button></div></div>`).join('');
  }
  ACT['ty:lq'] = i => { ST.lib.q = i.value; $('#lgrid').innerHTML = libGrid(); };
  ACT['lk'] = b => { ST.lib.k = b.dataset.v; $$('[data-act=lk]').forEach(x => x.classList.toggle('on', x === b)); $('#lgrid').innerHTML = libGrid(); };
  ACT['l-view'] = b => { const x = libItems[+b.dataset.i]; if (x && x.url) A.lbOpen([x.url], 0); };
  ACT['l-add'] = b => {
    const x = libItems[+b.dataset.i]; if (!x) return;
    if (x.url) S.files.push({ k: 'img', n: x.name, url: x.url, urlP: x.url, data: x.url, ok: true });
    else S.files.push({ k: 'file', n: x.name, text: (x.text || '').slice(0, 30000), s: x.size || 0, ok: true });
    A.chips(); closeSheet(); note('«' + x.name + '» прикреплён к сообщению');
  };
  ACT['l-dl'] = b => { const x = libItems[+b.dataset.i]; if (!x) return; if (x.url) window.open(x.url, '_blank', 'noopener'); else A.dlBlob(new Blob([x.text || '']), x.name); };
  ACT['l-run'] = b => { const x = libItems[+b.dataset.i]; if (x && x.text) { closeSheet(); setTimeout(() => A.openFrame(A.withShim(x.text)), 300); } };
  ACT['l-chat'] = b => { const x = libItems[+b.dataset.i]; if (x) { A.openChat(x.cid); closeSheet(); } };

  /* --- настройки --- */
  VIEWS.settings = {
    title: 'Настройки Bart',
    html: () => {
      const g = geoGet(), gh = lsGet('bart_gh_token') ? jget('bart_gh_user', null) : null, pl = loadPlugins();
      const anim = R.dataset.anim || 'full', lite = lsGet('bart_lite') || 'auto';
      return `<section class="sec"><h4>${ic('globe')} Интернет</h4>
        ${sw('web', S.web, 'Искать в интернете в каждом ответе', 'VENERA сама решает, когда нужен поиск. Эта опция включает его всегда и для других версий. Нужен обновлённый воркер.')}</section>
      <section class="sec"><h4>${ic('pin')} Геолокация</h4>
        ${sw('geo', g && g.on, 'Использовать моё местоположение', g && g.on ? esc((g.place || g.city || 'определено') + (g.acc ? ' · ±' + g.acc + ' м' : '')) : 'Для «рядом со мной», маршрутов и погоды. Координаты хранятся только в этом браузере.')}
        ${g && g.on ? '<button type="button" class="btn alt sm" data-act="geo-refresh">Обновить местоположение</button>' : ''}</section>
      <section class="sec"><h4>${ic('branch')} GitHub</h4>
        <p class="sub2">${gh ? 'Подключён: <b>' + esc(gh.login) + '</b>' : 'Не подключён'}</p>
        <button type="button" class="btn alt sm" data-act="gh-open">${gh ? 'Репозитории и коммиты' : 'Подключить GitHub'}</button></section>
      <section class="sec"><h4>${ic('plug')} Плагины</h4>
        <p class="sub2">Встроено: интернет-поиск и чтение страниц, геолокация, GitHub, 3D (three.js). Свой плагин — это адрес (URL), на который агент отправляет POST с JSON <code>{query, text, location}</code> и ждёт текст или JSON в ответ (нужен CORS).</p>
        ${pl.map(p => `<div class="plug">${sw('plugin', p.on, esc(p.name), esc(p.desc || p.url), `data-id="${p.id}"`)}<button type="button" class="icb" data-act="plugin-del" data-id="${p.id}" title="Удалить">${ic('delete')}</button></div>`).join('')}
        <div class="pladd"><input id="pl-name" placeholder="Название (латиницей), напр. weather"><input id="pl-url" placeholder="https://…/api"><input id="pl-desc" placeholder="Когда его вызывать: напр. «курсы валют»"><button type="button" class="btn alt sm" data-act="plugin-add">Добавить плагин</button></div></section>
      <section class="sec"><h4>${ic('brain')} Мозг Bart</h4>
        <p class="sub2">Общая память ответов: Bart запоминает удачные ответы на общие вопросы и со временем отвечает из памяти — без запросов к чужим моделям и без VPN. Личные вопросы, вложения и чаты проектов в общую базу не попадают. В памяти на устройстве: <b>${brain.size()}</b> · отвечено из памяти: <b>${brain.stat().served}</b> · подтверждено: <b>${brain.stat().confirmed}</b></p>
        ${seg('brainm', brain.mode(), [['auto', 'Авто'], ['first', 'Приоритет памяти'], ['off', 'Выкл']])}
        ${sw('brainshare', brain.share(), 'Делиться ответами в общей памяти', 'Анонимно, только общие вопросы (без «я», «мой», цифр-идентификаторов, ссылок). Без этого Bart учится только на этом устройстве.')}
        <button type="button" class="btn alt sm" data-act="brain-clear">Очистить память на устройстве</button></section>
      <section class="sec"><h4>${ic('globe')} Связь</h4>
        <p class="sub2">Если модели не отвечают без VPN, проверьте, какие адреса доступны из вашей сети.</p>
        <button type="button" class="btn alt sm" data-act="net-test">Проверить связь</button>
        <pre class="diag" id="net-out" hidden></pre>
        <label class="fld">Свои прокси-адреса (через запятую, https://…)<input id="px-extra" placeholder="https://bart.ваш-домен.ru" value="${esc(lsGet('bart_proxies') || '')}"></label>
        <button type="button" class="btn alt sm" data-act="px-save">Сохранить и перезагрузить</button></section>
      <section class="sec"><h4>${ic('star')} Kie.ai</h4>
        <p class="sub2">Видеостудия, умные ответы и картинки. Ключ: ${kieKeyState()}.</p>
        <input id="kie-key" type="password" placeholder="Свой ключ Kie.ai (необязательно)" autocomplete="off"><button type="button" class="btn alt sm" data-act="kie-key">Сохранить ключ</button>
        <p class="sub2">Умные ответы и картинки через Kie.ai (тратят кредиты):</p>${seg('kiem', lsGet('bart_kie') || 'venera', [['venera', 'Только VENERA'], ['always', 'Всегда'], ['off', 'Выкл']])}
        <label class="fld">Чат-модели Kie.ai (через запятую)<input id="kie-models" value="${esc(lsGet('bart_kie_models') || 'gemini-4-argon,gemini-3.1-pro')}"></label>
        <div class="rowb"><button type="button" class="btn alt sm" data-act="kie-models">Сохранить список</button><button type="button" class="btn alt sm" data-act="kie-bal">Проверить баланс</button><button type="button" class="btn alt sm" data-act="open-studio">Открыть студию</button></div></section>
      <section class="sec"><h4>${ic('star')} Оформление</h4>
        <p class="sub2">Анимации интерфейса</p>${seg('anim', anim, [['full', 'Полные'], ['soft', 'Мягкие'], ['off', 'Выкл']])}
        <p class="sub2">Лёгкий режим стекла (для слабых телефонов — меньше размытия и эффектов)</p>${seg('lite', lite, [['auto', 'Авто'], ['on', 'Вкл'], ['off', 'Выкл']])}</section>`;
    }
  };
  ACT['in:web'] = i => { S.web = i.checked; lsSet('bart_web', S.web ? '1' : '0'); syncToggles(); };
  ACT['in:geo'] = async i => {
    if (!i.checked) { lsSet('bart_geo', JSON.stringify({ on: 0 })); render(); return; }
    lsSet('bart_geo', JSON.stringify({ on: 1 }));
    try { i.disabled = true; await geoRefresh(true); note('Местоположение определено'); } catch (e) { lsSet('bart_geo', JSON.stringify({ on: 0 })); note(e.message || 'Не удалось определить местоположение'); }
    render();
  };
  ACT['geo-refresh'] = async () => { try { await geoRefresh(true); note('Местоположение обновлено'); } catch (e) { note(e.message); } render(); };
  ACT['brainm'] = b => { brain.setMode(b.dataset.v); render(); };
  ACT['in:brainshare'] = i => { brain.setShare(i.checked); };
  ACT['brain-clear'] = () => { if (confirm('Очистить память Bart на этом устройстве? Общая база не изменится.')) { brain.clear(); render(); note('Память на устройстве очищена'); } };
  ACT['px-save'] = () => { const v = ($('#px-extra').value || '').split(',').map(s => s.trim()).filter(Boolean); if (v.some(x => !/^https:\/\//.test(x))) { note('Адреса должны начинаться с https://'); return; } lsSet('bart_proxies', v.join(',')); note('Сохранено, перезагружаю…'); setTimeout(() => location.reload(), 700); };
  ACT['net-test'] = async b => {
    const out = $('#net-out'); out.hidden = false; out.textContent = 'Проверяю…'; b.disabled = true;
    const probe = async (name, url, init = {}) => {
      const t0 = performance.now(), ac = new AbortController(), tm = setTimeout(() => ac.abort(), 7000);
      try { const r = await fetch(url, { ...init, signal: ac.signal }); clearTimeout(tm); return '[ок] ' + name + ' — отвечает (HTTP ' + r.status + ', ' + Math.round(performance.now() - t0) + ' мс)'; }
      catch (e) { clearTimeout(tm); return '[нет] ' + name + ' — ' + (e.name === 'AbortError' ? 'нет ответа за 7 с' : 'недоступен'); }
    };
    const rows = [];
    const px = A.PROXIES.map(p => probe('Прокси ' + p.replace(/^https:\/\//, ''), p + '/groq/openai/v1/models'));
    const res = await Promise.all([...px, probe('Groq напрямую', 'https://api.groq.com/openai/v1/models'), probe('Kie.ai напрямую', 'https://api.kie.ai/api/v1/chat/credit'), probe('Firebase (синхронизация и память)', 'https://firestore.googleapis.com/')]);
    rows.push(...res);
    const okProxy = res.slice(0, A.PROXIES.length).some(x => x.startsWith('[ок]'));
    if (!okProxy) rows.push('', 'Ни один прокси не отвечает. Частая причина — адрес *.workers.dev блокируется оператором. Решение: подключите к воркеру свой домен (Cloudflare → Workers → ваш воркер → Settings → Domains & Routes → Add → Custom Domain) и впишите его в «Свои прокси-адреса».');
    else rows.push('', 'Прокси доступен. Если модели всё равно молчат — проверьте ключи в config.js и логи воркера.');
    out.textContent = rows.join('\n'); b.disabled = false;
  };
  ACT['anim'] = b => { setAnim(b.dataset.v); render(); };
  ACT['lite'] = b => { setLite(b.dataset.v); render(); };
  ACT['plugin-add'] = () => {
    const n = $('#pl-name').value.trim().replace(/\s+/g, '_'), u = $('#pl-url').value.trim(), d = $('#pl-desc').value.trim();
    if (!n || !/^https:\/\//.test(u)) { note('Нужны название и адрес, начинающийся с https://'); return; }
    const l = loadPlugins(); l.push({ id: 'pl' + Math.random().toString(36).slice(2, 8), name: n, url: u, desc: d, on: true }); savePlugins(l); render(); note('Плагин добавлен: VENERA вызывает его, когда он нужен');
  };
  ACT['plugin-del'] = b => { savePlugins(loadPlugins().filter(p => p.id !== b.dataset.id)); render(); };
  ACT['in:plugin'] = i => { savePlugins(loadPlugins().map(p => p.id === i.dataset.id ? { ...p, on: i.checked } : p)); };
  ACT['gh-open'] = () => go('github', 'settings');

  /* --- GitHub --- */
  const ghTok = () => lsGet('bart_gh_token');
  async function gh(path, o = {}) {
    const tok = ghTok(); if (!tok) throw new Error('GitHub не подключён');
    const hdr = { Accept: o.accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', Authorization: 'Bearer ' + tok, ...(o.body ? { 'Content-Type': 'application/json' } : {}) };
    let last;
    for (const b of ['https://api.github.com', ...A.PROXIES.map(x => x + '/gh')]) {
      try {
        const r = await fetch(b + path, { method: o.method || 'GET', headers: hdr, body: o.body, signal: tmo(20000) });
        if (r.status === 401) { const e = new Error('GitHub не принял токен (401)'); e.fatal = 1; throw e; }
        return r;
      } catch (e) { if (e.fatal) throw e; last = e; }
    }
    throw last || new Error('GitHub недоступен из вашей сети');
  }
  const TEXTY = /\.(md|txt|js|jsx|ts|tsx|mjs|cjs|json|html?|css|scss|py|java|kt|c|h|cpp|hpp|cs|go|rs|php|rb|sh|sql|yml|yaml|toml|xml|vue|svelte|ini|cfg|env\.example|gradle)$/i;
  const SKIP = /(^|\/)(node_modules|dist|build|\.git|vendor|__pycache__|\.next)\//i, LOCK = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|\.min\.(js|css))$/i;
  VIEWS.github = {
    title: 'GitHub',
    html: () => {
      const g = ST.gh;
      if (!ghTok()) return `<p class="lead">Подключите GitHub, чтобы добавлять файлы репозиториев в чат и сохранять код, который напишет Bart.</p>
        <ol class="how"><li>Откройте <b>github.com → Settings → Developer settings → Personal access tokens</b>.</li><li>Создайте токен (Fine-grained или classic) с доступом <b>Contents: Read and write</b> (classic — область <b>repo</b>).</li><li>Вставьте его ниже. Токен хранится только в этом браузере.</li></ol>
        <label class="fld">Токен<input id="gh-tok" type="password" placeholder="github_pat_… или ghp_…" autocomplete="off"></label>
        <button type="button" class="btn big" data-act="gh-conn">Подключить</button>`;
      const u = jget('bart_gh_user', {});
      if (g.repo) return ghRepoHTML();
      return `<div class="ghu">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : ''}<div><b>${esc(u.login || 'GitHub')}</b><small>подключён</small></div><button type="button" class="btn alt sm" data-act="gh-out">Отключить</button></div>
        <div class="srch2">${ic('search')}<input data-ty="gq" id="gq" type="search" placeholder="Найти репозиторий" value="${esc(g.q)}"></div>
        <div id="grepos" class="glist">${g.repos ? ghRepoList() : '<p class="empty">Загружаю репозитории…</p>'}</div>`;
    },
    after: async () => {
      const g = ST.gh;
      if (ghTok() && !g.repos && !g.repo && !g.busy) {
        g.busy = 'repos';
        try { const r = await gh('/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member'); if (!r.ok) throw new Error('GitHub вернул ' + r.status); g.repos = (await r.json()).map(x => ({ full: x.full_name, priv: x.private, desc: x.description || '', branch: x.default_branch })); }
        catch (e) { g.repos = []; note(e.message || 'Не удалось загрузить репозитории'); }
        g.busy = ''; if (curView && curView.name === 'github') render();
      }
    }
  };
  const ghRepoList = () => { const q = ST.gh.q.toLowerCase(), l = ST.gh.repos.filter(r => !q || (r.full + ' ' + r.desc).toLowerCase().includes(q)); return l.length ? l.slice(0, 80).map(r => `<button type="button" class="gr" data-act="gh-repo" data-full="${esc(r.full)}"><b>${esc(r.full)}</b>${r.priv ? '<em>private</em>' : ''}<small>${esc(r.desc)}</small></button>`).join('') : '<p class="empty">Репозитории не найдены.</p>'; };
  ACT['ty:gq'] = i => { ST.gh.q = i.value; if (ST.gh.repos) $('#grepos').innerHTML = ghRepoList(); };
  ACT['gh-conn'] = async b => {
    const tok = $('#gh-tok').value.trim(); if (!tok) { note('Вставьте токен'); return; }
    b.disabled = true; b.classList.add('ld'); lsSet('bart_gh_token', tok);
    try { const r = await gh('/user'); if (!r.ok) throw new Error('GitHub вернул ' + r.status + ' — проверьте токен'); const j = await r.json(); lsSet('bart_gh_user', JSON.stringify({ login: j.login, avatar: j.avatar_url })); ST.gh = { repos: null, q: '', repo: null, tree: null, filter: '', sel: new Set(), busy: '' }; note('GitHub подключён: ' + j.login); }
    catch (e) { try { localStorage.removeItem('bart_gh_token'); } catch {} note(e.message || 'Не удалось подключиться'); }
    render();
  };
  ACT['gh-out'] = () => { try { localStorage.removeItem('bart_gh_token'); localStorage.removeItem('bart_gh_user'); } catch {} ST.gh = { repos: null, q: '', repo: null, tree: null, filter: '', sel: new Set(), busy: '' }; render(); };
  ACT['gh-repo'] = async b => {
    const g = ST.gh, r = g.repos.find(x => x.full === b.dataset.full); if (!r) return;
    g.repo = r; g.tree = null; g.sel = new Set(); g.filter = ''; curView.back = null; render();
    try {
      const j = await (await gh('/repos/' + r.full + '/git/trees/' + encodeURIComponent(r.branch) + '?recursive=1')).json();
      g.tree = (j.tree || []).filter(x => x.type === 'blob' && TEXTY.test(x.path) && !SKIP.test(x.path) && !LOCK.test(x.path) && (x.size || 0) <= 200000).map(x => ({ p: x.path, s: x.size || 0 }));
    } catch (e) { g.tree = []; note(e.message || 'Не удалось прочитать репозиторий'); }
    if (curView.name === 'github') render();
  };
  function ghRepoHTML() {
    const g = ST.gh, r = g.repo, q = g.filter.toLowerCase();
    const files = (g.tree || []).filter(f => !q || f.p.toLowerCase().includes(q));
    const cm = lastCode();
    return `<div class="ghu"><button type="button" class="btn alt sm" data-act="gh-back">‹ Репозитории</button><div><b>${esc(r.full)}</b><small>ветка ${esc(r.branch)}</small></div></div>
      <h5>Добавить файлы в чат</h5>
      <div class="srch2">${ic('search')}<input data-ty="gf" id="gf" type="search" placeholder="Фильтр по пути" value="${esc(g.filter)}"></div>
      <div id="gfiles" class="gfiles">${g.tree ? ghFiles(files) : '<p class="empty">Читаю дерево файлов…</p>'}</div>
      <button type="button" class="btn big" data-act="gh-attach" ${g.sel.size ? '' : 'disabled'} id="gh-attach">Добавить в чат${g.sel.size ? ' (' + g.sel.size + ')' : ''}</button>
      <h5>Сохранить код из последнего ответа</h5>
      ${cm.length ? `<label class="fld">Файл<select id="gc-file">${cm.map((c, i) => `<option value="${i}">${esc(c[0])}</option>`).join('')}</select></label>
      <label class="fld">Путь в репозитории<input id="gc-path" value="${esc(cm[0][0])}"></label>
      <label class="fld">Ветка<input id="gc-branch" value="${esc(r.branch)}"></label>
      <label class="fld">Сообщение коммита<input id="gc-msg" value="Обновление от Bart"></label>
      <button type="button" class="btn alt" data-act="gh-commit">Закоммитить</button>` : '<p class="empty">В последнем ответе Bart нет кода. Попросите его написать файл, затем вернитесь сюда.</p>'}`;
  }
  const ghFiles = l => l.length ? l.slice(0, 300).map(f => `<label class="gfi"><input type="checkbox" data-in="gsel" data-p="${esc(f.p)}" ${ST.gh.sel.has(f.p) ? 'checked' : ''}><span>${esc(f.p)}</span><small>${fmtSize(f.s)}</small></label>`).join('') : '<p class="empty">Подходящих текстовых файлов нет.</p>';
  ACT['ty:gf'] = i => { ST.gh.filter = i.value; const q = i.value.toLowerCase(); $('#gfiles').innerHTML = ghFiles((ST.gh.tree || []).filter(f => !q || f.p.toLowerCase().includes(q))); };
  ACT['in:gsel'] = i => { i.checked ? ST.gh.sel.add(i.dataset.p) : ST.gh.sel.delete(i.dataset.p); const b = $('#gh-attach'); if (b) { b.disabled = !ST.gh.sel.size; b.textContent = 'Добавить в чат' + (ST.gh.sel.size ? ' (' + ST.gh.sel.size + ')' : ''); } };
  ACT['gh-back'] = () => { ST.gh.repo = null; curView.back = 'settings'; render(); };
  ACT['gh-attach'] = async b => {
    const g = ST.gh, r = g.repo, paths = [...g.sel].slice(0, 15); if (!paths.length) return;
    b.disabled = true; b.classList.add('ld'); let n = 0;
    await Promise.all(paths.map(async p => {
      try {
        const rr = await gh('/repos/' + r.full + '/contents/' + p.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(r.branch), { accept: 'application/vnd.github.raw+json' });
        if (!rr.ok) throw new Error(rr.status); const tx = await rr.text();
        S.files.push({ k: 'file', n: r.full.split('/')[1] + '/' + p, text: tx.length > 30000 ? tx.slice(0, 30000) + '\n…[файл сокращён]' : tx, s: tx.length, ok: true }); n++;
      } catch (e) { note('Не удалось прочитать ' + p); }
    }));
    A.chips(); closeSheet(); if (n) note('Добавлено файлов: ' + n);
  };
  function lastCode() {
    const ms = (S.chat && S.chat.msgs) || [];
    for (let i = ms.length - 1; i >= 0; i--) {
      if (ms[i].r !== 'assistant') continue;
      const nf = A.namedFiles(ms[i].t || ''); if (nf.length) return nf;
      const m = /```(\w*)[^\n]*\n([\s\S]*?)```/.exec(ms[i].t || '');
      if (m) { const ext = { javascript: 'js', typescript: 'ts', python: 'py', html: 'html', css: 'css', json: 'json', bash: 'sh' }[m[1]] || m[1] || 'txt'; return [['bart-code.' + ext, m[2]]]; }
    }
    return [];
  }
  ACT['gh-commit'] = async b => {
    const cm = lastCode(), r = ST.gh.repo, code = (cm[+$('#gc-file').value] || cm[0])[1], path = $('#gc-path').value.trim().replace(/^\/+/, ''), br = $('#gc-branch').value.trim() || r.branch, msg = $('#gc-msg').value.trim() || 'Обновление от Bart';
    if (!path) { note('Укажите путь файла'); return; }
    if (!confirm('Закоммитить «' + path + '» в ' + r.full + ' (ветка ' + br + ')? Существующий файл будет перезаписан.')) return;
    b.disabled = true; b.classList.add('ld');
    try {
      let sha; const ex = await gh('/repos/' + r.full + '/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(br));
      if (ex.ok) sha = (await ex.json()).sha;
      const res = await gh('/repos/' + r.full + '/contents/' + path.split('/').map(encodeURIComponent).join('/'), { method: 'PUT', body: JSON.stringify({ message: msg, content: btoa(unescape(encodeURIComponent(code))), branch: br, ...(sha ? { sha } : {}) }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(res.status + ': ' + (j.message || 'ошибка коммита')); }
      note('Закоммичено: ' + path);
    } catch (e) { note(e.message || 'Не удалось закоммитить'); }
    b.disabled = false; b.classList.remove('ld');
  };

  /* ---------- 9b. Видеостудия (Kie.ai): видео, картинки, звук ---------- */
  const SF = { tab: 'video', v: { model: 'kling-3.0/video', prompt: '', ratio: '16:9', dur: '5', q: 'std', sound: false, img: '', custom: '', json: '' }, i: { model: 'grok-imagine/text-to-image', prompt: '', ratio: '1:1', custom: '', json: '' }, a: { model: 'elevenlabs/text-to-speech-multilingual-v2', text: '', voice: 'Rachel', speed: 1, custom: '', json: '' }, ...jget('bart_studio_form', {}) };
  const sfSave = () => lsSet('bart_studio_form', JSON.stringify(SF));
  let jobs = jget('bart_studio_jobs', []);
  const jobsSave = () => lsSet('bart_studio_jobs', JSON.stringify(jobs.slice(0, 40)));
  const ACTIVE = ['created', 'waiting', 'queuing', 'generating'];
  const KINDS_ST = { video: 'Видео', image: 'Картинка', audio: 'Звук' };
  const STATE_RU = { created: 'отправлено', waiting: 'в очереди', queuing: 'в очереди', generating: 'генерируется', success: 'готово', fail: 'ошибка' };
  async function kie(path, opt = {}) {
    const key = A.kieKey(); let last;
    for (const b of [...A.PROXIES.map(x => x + '/kie'), 'https://api.kie.ai']) {
      try {
        const r = await fetch(b + path, { ...opt, headers: { ...(opt.body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: 'Bearer ' + key } : {}) }, signal: opt.signal || tmo(30000) });
        if (r.status === 404 || r.status >= 502) { last = new Error('Kie.ai: HTTP ' + r.status + ' (обновите код воркера proxy/worker.js)'); continue; }
        return await r.json();
      } catch (e) { last = e; }
    }
    throw new Error((last && last.message && !/Failed to fetch|NetworkError|Load failed/i.test(last.message)) ? last.message : 'Kie.ai недоступен из вашей сети — обновите воркер (proxy/worker.js) или попробуйте позже');
  }
  const hasKieKey = () => !!A.kieKey();
  function buildJob(tab) {
    const f = SF[tab === 'video' ? 'v' : tab === 'image' ? 'i' : 'a'];
    const custom = f.model === 'custom';
    let model, input;
    if (custom) {
      model = (f.custom || '').trim(); if (!model) throw new Error('Укажите id модели (его видно на странице модели в docs.kie.ai)');
      try { input = f.json.trim() ? JSON.parse(f.json) : {}; } catch { throw new Error('Параметры — некорректный JSON'); }
      if (tab === 'audio') { if (!input.text && f.text) input.text = f.text; } else if (!input.prompt && f.prompt) input.prompt = f.prompt;
      if (tab === 'video' && f.img && !input.image_url && !input.image_urls) input.image_urls = [f.img];
    } else if (tab === 'video') {
      if (!f.prompt.trim()) throw new Error('Опишите видео');
      model = 'kling-3.0/video';
      input = { prompt: f.prompt.trim(), sound: !!f.sound, duration: String(f.dur), mode: f.q, multi_shots: false };
      if (f.img) input.image_urls = [f.img]; else input.aspect_ratio = f.ratio;
    } else if (tab === 'image') {
      if (!f.prompt.trim()) throw new Error('Опишите картинку');
      model = 'grok-imagine/text-to-image'; input = { prompt: f.prompt.trim(), aspect_ratio: f.ratio };
    } else {
      if (!f.text.trim()) throw new Error('Введите текст для озвучки');
      model = 'elevenlabs/text-to-speech-multilingual-v2';
      input = { text: f.text.trim(), voice: f.voice || 'Rachel', stability: 0.5, similarity_boost: 0.75, style: 0, speed: +f.speed || 1, language_code: '' };
    }
    return { model, input, title: (tab === 'audio' ? f.text : f.prompt) || model };
  }
  async function startJob(tab, b) {
    if (!hasKieKey()) { note('Нужен ключ Kie.ai: добавьте его в «Ещё → Kie.ai»'); return; }
    let spec; try { spec = buildJob(tab); } catch (e) { note(e.message); return; }
    if (!sessionStorage.getItem('kieOk')) { if (!confirm('Генерация расходует кредиты вашего аккаунта Kie.ai. Продолжить?')) return; sessionStorage.setItem('kieOk', '1'); }
    if (b) { b.disabled = true; b.classList.add('ld'); }
    try {
      const j = await kie('/api/v1/jobs/createTask', { method: 'POST', body: JSON.stringify({ model: spec.model, input: spec.input }) });
      if (j.code !== 200 || !j.data || !j.data.taskId) throw new Error(j.msg ? 'Kie.ai: ' + j.msg + (j.code ? ' (' + j.code + ')' : '') : 'Kie.ai не принял задачу — проверьте ключ и баланс');
      jobs.unshift({ id: 'j' + Date.now().toString(36), taskId: j.data.taskId, kind: tab, model: spec.model, title: String(spec.title).slice(0, 200), state: 'created', t: Date.now(), urls: [] });
      jobsSave(); ensurePoll(); SF.tab = 'jobs'; sfSave(); if (curView && curView.name === 'studio') render(); note('Задача отправлена — результат появится здесь');
    } catch (e) { note(e.message || 'Не удалось отправить задачу'); }
    if (b) { b.disabled = false; b.classList.remove('ld'); }
  }
  let pollT = null;
  function ensurePoll() { if (!pollT) { pollT = setInterval(pollAll, 5000); setTimeout(pollAll, 1500); } }
  async function pollAll() {
    const act = jobs.filter(j => ACTIVE.includes(j.state) && Date.now() - j.t < 4 * 3600e3);
    if (!act.length) { clearInterval(pollT); pollT = null; return; }
    for (const j of act) {
      try {
        const r = await kie('/api/v1/jobs/recordInfo?taskId=' + encodeURIComponent(j.taskId), { signal: tmo(20000) });
        if (r.code !== 200) { if (+r.code === 422) { j.state = 'fail'; j.err = 'задача не найдена в вашем аккаунте'; } continue; }
        const d = r.data || {}; j.state = d.state || j.state; j.progress = d.progress;
        if (d.state === 'success') {
          let rj = {}; try { rj = JSON.parse(d.resultJson || '{}'); } catch {}
          j.urls = rj.resultUrls || (rj.resultUrl ? [rj.resultUrl] : []); j.cost = d.creditsConsumed;
          note('Готово: ' + KINDS_ST[j.kind].toLowerCase() + ' «' + j.title.slice(0, 30) + '»');
        } else if (d.state === 'fail') { j.err = d.failMsg || d.failCode || 'ошибка генерации'; note('Не получилось: ' + String(j.err).slice(0, 80)); }
      } catch (e) { /* сеть моргнула — повторим на следующем круге */ }
    }
    jobsSave(); if (curView && curView.name === 'studio' && SF.tab === 'jobs') $('#st-jobs') && ($('#st-jobs').innerHTML = jobsHTML());
  }
  if (jobs.some(j => ACTIVE.includes(j.state) && Date.now() - j.t < 4 * 3600e3)) ensurePoll();
  const isVid = u => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(u), isAud = u => /\.(mp3|wav|ogg|m4a|aac|flac)(\?|$)/i.test(u);
  const mediaHTML = (j, u) => j.kind === 'video' || isVid(u) ? `<video controls playsinline preload="metadata" src="${esc(u)}"></video>`
    : j.kind === 'audio' || isAud(u) ? `<audio controls preload="none" src="${esc(u)}"></audio>`
    : `<img loading="lazy" src="${esc(u)}" alt="" data-act="st-view" data-u="${esc(u)}">`;
  function jobsHTML() {
    if (!jobs.length) return '<p class="empty">Задач пока нет. Создайте первое видео, картинку или озвучку — они появятся здесь.</p>';
    return jobs.map(j => {
      const act = ACTIVE.includes(j.state);
      return `<div class="jb ${j.state}"><div class="jh"><b>${esc(KINDS_ST[j.kind] || j.kind)}</b><span title="${esc(j.title)}">${esc(j.title.slice(0, 90))}</span><em>${esc(STATE_RU[j.state] || j.state)}</em></div>
        ${act ? `<div class="bar"><i style="width:${Math.max(8, Math.min(97, +j.progress || 8))}%"></i></div><small>Видео обычно занимает 1–5 минут. Можно закрыть окно — задача продолжится.</small>` : ''}
        ${j.state === 'fail' ? `<p class="err">${esc(String(j.err || 'ошибка').slice(0, 220))}</p>` : ''}
        ${(j.urls || []).map(u => `<div class="jm">${mediaHTML(j, u)}<div class="ja"><a class="btn alt sm" href="${esc(u)}" target="_blank" rel="noopener noreferrer" download>Скачать</a>${j.kind === 'image' ? `<button type="button" class="btn alt sm" data-act="st-attach" data-u="${esc(u)}" data-t="${esc(j.title.slice(0, 40))}">В чат</button>` : ''}</div></div>`).join('')}
        <div class="ja">${j.state === 'fail' ? `<button type="button" class="btn alt sm" data-act="st-retry" data-id="${j.id}">Повторить</button>` : ''}${j.cost ? `<small>${esc(j.cost)} кр.</small>` : ''}<button type="button" class="icb" data-act="st-del" data-id="${j.id}" title="Убрать из списка">${ic('delete')}</button></div></div>`;
    }).join('');
  }
  const opts = (cur, list) => list.map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`).join('');
  const segF = (key, cur, list) => `<div class="seg wrap">${list.map(([v, l]) => `<button type="button" data-act="sf" data-k="${key}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const customBox = (f) => f.model === 'custom' ? `<label class="fld">Id модели<input data-ty="sf" data-k="custom" placeholder="например kling-3.0/video" value="${esc(f.custom)}"></label>
      <label class="fld">Параметры (JSON, поле input из документации)<textarea data-ty="sf" data-k="json" rows="4" placeholder='{"prompt": "…", "duration": "5"}'>${esc(f.json)}</textarea></label>
      <p class="sub2">Скопируйте id и пример input со страницы модели на docs.kie.ai (Wan, Hailuo, Seedance, Veo-через-Market, Flux, Nano Banana и др.). Поле prompt подставится из описания выше.</p>` : '';
  VIEWS.studio = {
    title: 'Видеостудия',
    html: () => {
      const T = [['video', 'Видео'], ['image', 'Картинки'], ['audio', 'Звук'], ['jobs', 'Задачи' + (jobs.some(j => ACTIVE.includes(j.state)) ? ' •' : '')]];
      const f = SF.v, g = SF.i, h = SF.a;
      let body = '';
      if (SF.tab === 'video') body = `<label class="fld">Модель<select data-ty="sf" data-k="model">${opts(f.model, [['kling-3.0/video', 'Kling 3.0 — видео со звуком, 3–15 с'], ['custom', 'Другая модель Kie.ai…']])}</select></label>
        <label class="fld">Описание видео<textarea data-ty="sf" data-k="prompt" rows="4" placeholder="Что происходит, камера, свет, стиль. Например: «Рассвет над горным озером, медленный пролёт камеры, туман, кинематографично»">${esc(f.prompt)}</textarea></label>
        <button type="button" class="btn alt sm" data-act="st-enh" data-tab="video">Улучшить описание</button>
        ${f.model !== 'custom' ? `<div class="fld"><span>Формат</span>${segF('ratio', f.ratio, [['16:9', '16:9'], ['9:16', '9:16'], ['1:1', '1:1']])}</div>
        <div class="fld"><span>Длительность, сек</span>${segF('dur', f.dur, [['3', '3'], ['5', '5'], ['8', '8'], ['10', '10'], ['15', '15']])}</div>
        <div class="fld"><span>Качество</span>${segF('q', f.q, [['std', 'Стандарт 720p'], ['pro', 'Про'], ['4K', '4K']])}</div>
        ${sw('sf-sound', f.sound, 'Звук и речь в видео', 'Дороже: с озвучкой и шумами')}` : ''}
        <div class="fld"><span>Стартовый кадр (необязательно) — «оживить» картинку</span>
          <input data-ty="sf" data-k="img" placeholder="https://… ссылка на картинку" value="${esc(f.img)}">
          <div class="rowb"><button type="button" class="btn alt sm" data-act="st-up">Загрузить фото</button><button type="button" class="btn alt sm" data-act="st-lib">Из библиотеки</button>${f.img ? '<button type="button" class="btn alt sm" data-act="st-noimg">Убрать</button>' : ''}</div>
          <input type="file" id="st-file" accept="image/*" hidden></div>
        ${customBox(f)}
        <button type="button" class="btn big" data-act="st-go" data-tab="video">Создать видео</button>`;
      else if (SF.tab === 'image') body = `<label class="fld">Модель<select data-ty="sf" data-k="model" data-t="i">${opts(g.model, [['grok-imagine/text-to-image', 'Grok Imagine'], ['custom', 'Другая модель Kie.ai…']])}</select></label>
        <label class="fld">Описание картинки<textarea data-ty="sf" data-k="prompt" data-t="i" rows="4" placeholder="Что на картинке, стиль, свет, композиция">${esc(g.prompt)}</textarea></label>
        <button type="button" class="btn alt sm" data-act="st-enh" data-tab="image">Улучшить описание</button>
        ${g.model !== 'custom' ? `<div class="fld"><span>Формат</span>${segF('ratio', g.ratio, [['1:1', '1:1'], ['3:2', '3:2'], ['2:3', '2:3'], ['16:9', '16:9'], ['9:16', '9:16']]).replace(/data-act="sf"/g, 'data-act="sf" data-t="i"')}</div>` : ''}
        ${customBox(g).replace(/data-ty="sf"/g, 'data-ty="sf" data-t="i"')}
        <button type="button" class="btn big" data-act="st-go" data-tab="image">Создать картинку</button>`;
      else if (SF.tab === 'audio') body = `<label class="fld">Модель<select data-ty="sf" data-k="model" data-t="a">${opts(h.model, [['elevenlabs/text-to-speech-multilingual-v2', 'ElevenLabs — озвучка текста (много языков)'], ['custom', 'Другая модель Kie.ai…']])}</select></label>
        <label class="fld">Текст для озвучки<textarea data-ty="sf" data-k="text" data-t="a" rows="5" placeholder="Что должен произнести голос">${esc(h.text)}</textarea></label>
        ${h.model !== 'custom' ? `<label class="fld">Голос<input data-ty="sf" data-k="voice" data-t="a" placeholder="Rachel" value="${esc(h.voice)}"></label>
        <div class="fld"><span>Скорость</span>${segF('speed', h.speed, [['0.8', '0.8×'], ['1', '1×'], ['1.2', '1.2×']]).replace(/data-act="sf"/g, 'data-act="sf" data-t="a"')}</div>` : ''}
        ${customBox(h).replace(/data-ty="sf"/g, 'data-ty="sf" data-t="a"')}
        <p class="sub2">Музыка Suno и другие звуковые модели с отдельным API пока не подключены. Через «Другая модель» работают модели Market с общим форматом задач.</p>
        <button type="button" class="btn big" data-act="st-go" data-tab="audio">Озвучить</button>`;
      else body = `<div id="st-jobs" class="jobs">${jobsHTML()}</div>`;
      return `<div class="seg wrap tabs">${T.map(([k, l]) => `<button type="button" data-act="st-tab" data-v="${k}" class="${SF.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        ${hasKieKey() ? '' : '<p class="warn">Ключ Kie.ai не задан. Добавьте его в «Ещё → Kie.ai» — без него студия не работает.</p>'}
        ${body}<p class="sub2">Результаты на серверах Kie.ai хранятся около 14 дней — скачивайте нужное. Кредиты списываются с вашего аккаунта Kie.ai.</p>`;
    },
    after: () => {
      const fl = $('#st-file');
      if (fl) fl.onchange = async () => { const x = fl.files[0]; if (!x) return; note('Загружаю фото…'); try { SF.v.img = await A.uploadImg(x); sfSave(); render(); } catch (e) { note(e.message || 'Не удалось загрузить фото'); } };
      if (SF.tab === 'jobs' && jobs.some(j => ACTIVE.includes(j.state))) ensurePoll();
    }
  };
  const sfObj = el => SF[({ i: 'i', a: 'a' })[el.dataset.t] || 'v'];
  ACT['st-tab'] = b => { SF.tab = b.dataset.v; sfSave(); render(); };
  ACT['ty:sf'] = el => { const o = sfObj(el); o[el.dataset.k] = el.value; sfSave(); if (el.dataset.k === 'model') render(); };
  ACT['sf'] = b => { const o = sfObj(b); o[b.dataset.k] = b.dataset.v; sfSave(); render(); };
  ACT['in:sf-sound'] = i => { SF.v.sound = i.checked; sfSave(); };
  ACT['st-go'] = b => startJob(b.dataset.tab, b);
  ACT['st-up'] = () => $('#st-file').click();
  ACT['st-noimg'] = () => { SF.v.img = ''; sfSave(); render(); };
  ACT['st-lib'] = () => {
    const imgs = collect().filter(x => x.url && (x.kind === 'img' || x.kind === 'gen') && /^https?:/.test(x.url)).slice(0, 12);
    if (!imgs.length) { note('В библиотеке нет картинок с публичной ссылкой — загрузите фото'); return; }
    const box = document.createElement('div'); box.className = 'libpick';
    box.innerHTML = imgs.map((x, i) => `<button type="button" data-i="${i}"><img src="${esc(x.url)}" alt=""></button>`).join('');
    const host = $('[data-act=st-lib]').closest('.fld'); const old = $('.libpick', host); if (old) { old.remove(); return; } host.appendChild(box);
    box.onclick = e => { const bt = e.target.closest('[data-i]'); if (!bt) return; SF.v.img = imgs[+bt.dataset.i].url; sfSave(); render(); };
  };
  ACT['st-enh'] = async b => {
    const tab = b.dataset.tab, o = SF[tab === 'video' ? 'v' : 'i'];
    if (!o.prompt.trim()) { note('Сначала напишите хотя бы пару слов'); return; }
    b.disabled = true; b.classList.add('ld');
    try {
      const sys = tab === 'video' ? 'Rewrite the user idea as ONE detailed English prompt for an AI video generator: subject, action, camera movement, lighting, style, mood; 40–90 words; no lists. If speech or text must appear, keep it verbatim in quotes. Output only the prompt.' : 'Rewrite the user idea as ONE detailed English prompt for an AI image generator: subject, style, lighting, composition, details; 30–70 words. If text must appear in the image, keep it verbatim in quotes. Output only the prompt.';
      const r = await A.askLLM(sys, o.prompt.trim().slice(0, 800), { out: 400 });
      if (r) { o.prompt = r.replace(/^["«]|["»]$/g, ''); sfSave(); render(); note('Описание улучшено'); }
    } catch (e) { note('Не удалось улучшить описание'); }
    b.disabled = false; b.classList.remove('ld');
  };
  ACT['st-view'] = b => A.lbOpen([b.dataset.u], 0);
  ACT['st-attach'] = b => { S.files.push({ k: 'img', n: b.dataset.t || 'картинка', url: b.dataset.u, urlP: b.dataset.u, data: b.dataset.u, ok: true }); A.chips(); closeSheet(); note('Картинка прикреплена к сообщению'); };
  ACT['st-del'] = b => { jobs = jobs.filter(j => j.id !== b.dataset.id); jobsSave(); render(); };
  ACT['st-retry'] = b => { const j = jobs.find(x => x.id === b.dataset.id); if (!j) return; j.state = 'created'; j.err = ''; j.t = Date.now(); j.urls = []; jobsSave(); ensurePoll(); render(); };
  hooks.openStudio = o => {
    if (o && o.prompt) { SF.v.prompt = o.prompt; if (SF.v.model !== 'custom') SF.v.model = 'kling-3.0/video'; }
    SF.tab = (o && o.tab) || 'video'; sfSave(); openSheet('studio');
  };
  const VIDEO_RE = /(?:сгенерируй|сгенерировать|сделай|сделать|создай|создать|сними|запусти|хочу|нужн[оы]|сотвори)\s+(?:мне\s+|нам\s+)?(?:\S+\s+){0,3}?(?:видео|видеоролик|ролик|клип|анимаци\w+)|(?:generate|make|create)\s+(?:me\s+)?(?:an?\s+)?(?:\w+\s+){0,2}video/i;
  hooks.videoIntent = (text, att) => {
    if (!hasKieKey() || !VIDEO_RE.test(text || '') || /код|сайт|скрипт|программ|монтаж\s+в\s+|ffmpeg/i.test(text)) return false;
    const clean = text.trim();
    setTimeout(() => hooks.openStudio({ tab: 'video', prompt: clean.slice(0, 500) }), 250);
    return true;
  };
  /* настройки Kie.ai (используются в «Ещё») */
  const kieKeyState = () => lsGet('bart_kie_key') ? 'ваш личный ключ (хранится в этом браузере)' : A.kieKey() ? 'ключ из config.js' : 'не задан — можно добавить секрет KIE_KEY в воркере или ввести ключ ниже';
  ACT['kie-key'] = () => { const v = ($('#kie-key').value || '').trim(); if (!v) { try { localStorage.removeItem('bart_kie_key'); } catch {} note('Личный ключ удалён'); } else { lsSet('bart_kie_key', v); note('Ключ сохранён'); } render(); };
  ACT['kiem'] = b => { lsSet('bart_kie', b.dataset.v); render(); };
  ACT['open-studio'] = () => go('studio', 'settings');
  ACT['kie-models'] = () => { lsSet('bart_kie_models', ($('#kie-models').value || '').trim()); note('Список моделей сохранён'); };
  ACT['kie-bal'] = async b => {
    b.disabled = true; try { const r = await kie('/api/v1/chat/credit'); b.textContent = (r.code === 200 && r.data != null) ? 'Баланс: ' + r.data : 'Баланс недоступен'; } catch { b.textContent = 'Баланс недоступен'; } b.disabled = false;
  };

  /* ---------- 10. Вход пользователя ---------- */
  document.addEventListener('bart:enter', () => { pload().catch(() => {}); if (geoNow()) geoRefresh().catch(() => {}); });
  pload().catch(() => {});

  A.hooks = hooks;
  return hooks;
}
