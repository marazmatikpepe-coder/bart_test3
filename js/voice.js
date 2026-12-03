/* =====================================================================
   Голосовой режим Bart (js/voice.js) — «звонок» с нейросферой

   · Речь пользователя → текст: Web Speech API (SpeechRecognition; Chrome, Edge, Safari).
   · Ответ Bart озвучивается по предложениям прямо во время набора текста (speechSynthesis), голос выбирается в настройках звонка.
   · По центру — сфера из нейронов: реагирует на уровень микрофона (на компьютере), слова распознавания и произносимые слова.
   · Кнопка «чат» переводит звонок в компактный режим: сфера уезжает вниз по центру, чат остаётся на экране.
   · Камера: к каждой голосовой реплике прикладывается свежий кадр, Bart разбирает его как фото (это не непрерывный видеопоток).
   ===================================================================== */
export default function createVoice(A, hooks) {
  const $ = (s, e = document) => e.querySelector(s), S = A.S, R = document.documentElement;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, synth = window.speechSynthesis;
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const cfg = () => ({ name: '', rate: 1, pitch: 1, lang: 'ru-RU', ...(() => { try { return JSON.parse(lsGet('bart_voice')) || {}; } catch { return {}; } })() });
  const saveCfg = c => lsSet('bart_voice', JSON.stringify(c));
  const coarse = matchMedia('(pointer:coarse)').matches;
  const note = m => { const t = $('#toast'); if (!t) return; t.textContent = m; t.hidden = false; clearTimeout(note.t); note.t = setTimeout(() => t.hidden = true, 3200); };
  const ic = A.ic;

  const st = { on: false, mini: false, muted: false, cam: false, facing: 'user', state: 'idle', buf: '', interim: '', rec: null, recWant: false, silenceT: 0, curAm: null, spoken: 0, queue: [], speaking: false, genDone: true, codeSaid: false, micStream: null, camStream: null, an: null, actx: null, lvMic: 0, lvSpeak: 0, fatal: '' };

  /* ---------- сфера из нейронов ---------- */
  function makeOrb(canvas) {
    const ctx = canvas.getContext('2d'), lite = R.dataset.lite === '1';
    const N = lite ? 62 : 108, nodes = [], edges = [], pulses = [];
    for (let i = 0; i < N; i++) { const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963; nodes.push({ x: Math.cos(th) * r, y, z: Math.sin(th) * r, ph: Math.random() * 6.283, sx: 0, sy: 0, d: 0 }); }
    const seen = new Set();
    nodes.forEach((a, i) => {
      nodes.map((b, j) => [j, (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2]).filter(x => x[0] !== i).sort((p, q) => p[1] - q[1]).slice(0, 3).forEach(([j]) => { const k = i < j ? i + '-' + j : j + '-' + i; if (!seen.has(k)) { seen.add(k); edges.push([i, j]); } });
    });
    let W = 0, H = 0, dpr = 1, rot = 0, last = performance.now(), raf = 0, state = 'idle', level = 0, target = 0, ca = [31, 198, 230], cb = [59, 139, 255], ring = 0;
    const hex = s => { s = (s || '').trim(); const m = /^#?([0-9a-f]{6})$/i.exec(s); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
    const readColors = () => { const cs = getComputedStyle(R); ca = hex(cs.getPropertyValue('--a')) || ca; cb = hex(cs.getPropertyValue('--a2')) || cb; };
    const resize = () => { dpr = Math.min(window.devicePixelRatio || 1, 2); const r = canvas.getBoundingClientRect(); W = canvas.width = Math.max(2, Math.round((canvas.offsetWidth || r.width) * dpr)); H = canvas.height = Math.max(2, Math.round((canvas.offsetHeight || r.height) * dpr)); };
    const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + Math.max(0, Math.min(1, a)).toFixed(3) + ')';
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      level += (target - level) * 0.16; target *= 0.9;
      const spd = { idle: 0.14, listen: 0.2 + level * 0.7, think: 0.95, speak: 0.28 + level * 0.55 }[state] || 0.14;
      rot += dt * spd;
      const cx = W / 2, cy = H / 2, R0 = Math.min(W, H) * 0.31 * (1 + level * 0.14), cr = Math.cos(rot), sr = Math.sin(rot), tilt = 0.38 + Math.sin(now * 0.0003) * 0.1, ct = Math.cos(tilt), stl = Math.sin(tilt), tt = now * 0.003;
      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      const gr = Math.min(R0 * 1.9, Math.min(W, H) * 0.5), g = ctx.createRadialGradient(cx, cy, R0 * 0.1, cx, cy, gr);
      const mixc = state === 'think' ? cb : ca;
      g.addColorStop(0, rgba(mixc, 0.2 + level * 0.3)); g.addColorStop(0.55, rgba(mixc, 0.06 + level * 0.1)); g.addColorStop(1, rgba(mixc, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (const n of nodes) {
        const wob = 1 + level * 0.2 * Math.sin(n.ph + tt * (state === 'think' ? 2.4 : 1.3)) + (state === 'think' ? 0.04 * Math.sin(n.ph * 2 + tt * 3) : 0);
        const x1 = n.x * cr + n.z * sr, z1 = -n.x * sr + n.z * cr, y2 = n.y * ct - z1 * stl, z2 = n.y * stl + z1 * ct, p = 1 / (1.9 - z2 * 0.5);
        n.sx = cx + x1 * R0 * wob * p * 1.55; n.sy = cy + y2 * R0 * wob * p * 1.55; n.d = (z2 + 1) / 2;
      }
      ctx.lineWidth = Math.max(1, dpr * 0.9);
      for (const [i, j] of edges) {
        const a = nodes[i], b = nodes[j], al = (0.05 + 0.26 * ((a.d + b.d) / 2)) * (1 + level * 1.4);
        ctx.strokeStyle = rgba(ca, al); ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
      }
      for (const n of nodes) {
        const r = (1.1 + 2 * n.d + level * 1.6) * dpr;
        ctx.fillStyle = rgba(n.d > 0.55 ? cb : ca, 0.35 + 0.65 * n.d); ctx.beginPath(); ctx.arc(n.sx, n.sy, r, 0, 6.283); ctx.fill();
      }
      /* импульсы по связям */
      const rate = { idle: 0.8, listen: 1 + level * 22, think: 16, speak: 4 + level * 24 }[state] || 1;
      if (Math.random() < rate * dt && pulses.length < (lite ? 24 : 60)) pulses.push({ e: edges[(Math.random() * edges.length) | 0], t: 0, v: 0.7 + Math.random() * 0.9 });
      for (let k = pulses.length - 1; k >= 0; k--) {
        const p = pulses[k]; p.t += dt * p.v * (1 + level);
        if (p.t >= 1) { pulses.splice(k, 1); continue; }
        const a = nodes[p.e[0]], b = nodes[p.e[1]], x = a.sx + (b.sx - a.sx) * p.t, y = a.sy + (b.sy - a.sy) * p.t, f = Math.sin(p.t * Math.PI);
        ctx.fillStyle = rgba(cb, 0.85 * f); ctx.beginPath(); ctx.arc(x, y, (1.6 + 2.4 * f) * dpr, 0, 6.283); ctx.fill();
      }
      if (state === 'think') { ring = (ring + dt * 0.55) % 1; ctx.strokeStyle = rgba(cb, 0.35 * (1 - ring)); ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(cx, cy, R0 * (0.5 + ring * 0.9), 0, 6.283); ctx.stroke(); }
      ctx.globalCompositeOperation = 'source-over';
    }
    return {
      start() { readColors(); resize(); cancelAnimationFrame(raf); last = performance.now(); raf = requestAnimationFrame(frame); },
      stop() { cancelAnimationFrame(raf); },
      resize, readColors,
      state(s) { state = s; },
      kick(v) { target = Math.max(target, Math.min(1, v)); },
      level(v) { target = Math.max(target, v); }
    };
  }

  /* ---------- интерфейс ---------- */
  let ui = null, orb = null;
  function build() {
    if (ui) return ui;
    const d = document.createElement('div');
    d.id = 'call'; d.className = 'call'; d.hidden = true;
    d.innerHTML = `<div class="call-bg"></div><canvas id="orb"></canvas><div class="cstat" id="cstat"></div><div class="ccap" id="ccap"></div>
      <video id="cvid" playsinline muted></video>
      <div class="cpop" id="cpop" hidden>
        <label>Голос<select id="cp-voice"></select></label>
        <label>Язык распознавания<select id="cp-lang"><option value="ru-RU">Русский</option><option value="en-US">English</option><option value="uk-UA">Українська</option><option value="de-DE">Deutsch</option><option value="es-ES">Español</option><option value="fr-FR">Français</option><option value="tr-TR">Türkçe</option></select></label>
        <label>Скорость речи <b id="cp-rv"></b><input type="range" id="cp-rate" min="0.7" max="1.5" step="0.05"></label>
        <button type="button" class="cpb" id="cp-test">Проверить голос</button>
      </div>
      <div class="cbar">
        <button type="button" class="cb" id="c-mic" aria-label="Микрофон" title="Микрофон вкл/выкл">${ic('mic')}</button>
        <button type="button" class="cb" id="c-cam" aria-label="Камера" title="Камера вкл/выкл">${ic('camera')}</button>
        <button type="button" class="cb" id="c-chat" aria-label="Чат" title="Открыть чат">${ic('chat')}</button>
        <button type="button" class="cb" id="c-set" aria-label="Голос" title="Голос и язык">${ic('speaker')}</button>
        <button type="button" class="cb end" id="c-end" aria-label="Завершить" title="Завершить звонок">${ic('hangup')}</button>
      </div>`;
    document.body.appendChild(d); ui = d;
    orb = makeOrb($('#orb', d));
    $('#c-mic', d).onclick = toggleMic; $('#c-cam', d).onclick = toggleCam; $('#c-chat', d).onclick = toggleMini; $('#c-end', d).onclick = end;
    $('#c-set', d).onclick = () => { const p = $('#cpop', d); p.hidden = !p.hidden; if (!p.hidden) fillVoices(); };
    $('#orb', d).onclick = tapOrb;
    $('#cp-voice', d).onchange = e => { const c = cfg(); c.name = e.target.value; const v = voices().find(x => x.name === c.name); if (v && /^(ru|en|uk|de|es|fr|tr)/i.test(v.lang)) c.lang = langOf(v.lang); saveCfg(c); $('#cp-lang', d).value = c.lang; };
    $('#cp-lang', d).onchange = e => { const c = cfg(); c.lang = e.target.value; saveCfg(c); restartRec(); };
    $('#cp-rate', d).oninput = e => { const c = cfg(); c.rate = +e.target.value; saveCfg(c); $('#cp-rv', d).textContent = c.rate.toFixed(2) + '×'; };
    $('#cp-test', d).onclick = () => { cancelSpeech(); say('Привет! Я Bart. Так звучит выбранный голос.', true); };
    document.addEventListener('pointerdown', e => { const p = $('#cpop', d); if (!p.hidden && !e.target.closest('#cpop,#c-set')) p.hidden = true; });
    window.addEventListener('resize', () => { if (st.on) orb.resize(); });
    new MutationObserver(() => orb && orb.readColors()).observe(R, { attributes: true, attributeFilter: ['data-ver', 'data-theme'] });
    return d;
  }
  const langOf = l => { const m = /^(ru|en|uk|de|es|fr|tr)/i.exec(l || ''); return ({ ru: 'ru-RU', en: 'en-US', uk: 'uk-UA', de: 'de-DE', es: 'es-ES', fr: 'fr-FR', tr: 'tr-TR' })[(m ? m[1] : 'ru').toLowerCase()]; };
  const voices = () => { try { return synth ? synth.getVoices() : []; } catch { return []; } };
  function fillVoices() {
    const sel = $('#cp-voice', ui), c = cfg(), vs = voices().slice().sort((a, b) => (/^ru/i.test(b.lang) - /^ru/i.test(a.lang)) || a.name.localeCompare(b.name));
    sel.innerHTML = '<option value="">Автовыбор (лучший русский)</option>' + vs.map(v => `<option value="${A.esc(v.name)}">${A.esc(v.name)} — ${A.esc(v.lang)}</option>`).join('');
    sel.value = c.name || ''; $('#cp-lang', ui).value = c.lang; $('#cp-rate', ui).value = c.rate; $('#cp-rv', ui).textContent = c.rate.toFixed(2) + '×';
  }
  const STATUS = { idle: 'Нажмите на сферу, чтобы говорить', listen: 'Слушаю…', think: 'Думаю…', speak: 'Говорю…', muted: 'Микрофон выключен' };
  function setState(s) {
    st.state = s; orb && orb.state(s === 'muted' ? 'idle' : s);
    const el = $('#cstat'); if (el) el.textContent = st.fatal || STATUS[s] || '';
    if (ui) { ui.dataset.state = s; $('#c-mic', ui).classList.toggle('off', st.muted); }
  }
  const caption = t => { const e = $('#ccap'); if (e) { e.textContent = t || ''; e.classList.toggle('on', !!t); } };

  /* ---------- распознавание речи ---------- */
  function startRec() {
    if (!st.on || st.muted || st.speaking || S.busy || !SR || st.fatal) return;
    stopRec(true);
    const rec = new SR(), c = cfg();
    rec.lang = c.lang; rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1;
    rec.onresult = e => {
      let fin = '', int = '';
      for (let i = e.resultIndex; i < e.results.length; i++) { const r = e.results[i]; if (r.isFinal) fin += r[0].transcript; else int += r[0].transcript; }
      if (fin) st.buf += fin + ' ';
      st.interim = int; caption((st.buf + int).trim()); orb && orb.kick(0.3 + Math.min(0.5, (int.length % 14) / 28));
      clearTimeout(st.silenceT); st.silenceT = setTimeout(commit, fin ? 160 : 750);   /* окончание фразы: итоговый результат — почти сразу, промежуточный — после короткой паузы */
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') fatal('Нет доступа к микрофону. Разрешите его для сайта в настройках браузера.');
      else if (e.error === 'network') fatal('Распознавание речи недоступно: браузер не достучался до сервиса распознавания (нужен интернет, Chrome/Edge/Safari).');
      else if (e.error === 'audio-capture') fatal('Микрофон не найден.');
    };
    rec.onend = () => { if (st.rec === rec) { st.rec = null; if (st.recWant && st.on && !st.muted && !st.speaking && !S.busy && !st.fatal) setTimeout(startRec, 220); } };
    st.rec = rec; st.recWant = true;
    try { rec.start(); setState('listen'); } catch (e) { st.rec = null; }
  }
  function stopRec(keepWant) { clearTimeout(st.silenceT); if (!keepWant) st.recWant = false; const r = st.rec; st.rec = null; if (r) { r.onend = null; r.onresult = null; try { r.abort(); } catch { try { r.stop(); } catch {} } } }
  const restartRec = () => { if (st.on && !st.muted) { stopRec(true); setTimeout(startRec, 150); } };
  function fatal(msg) { st.fatal = msg; stopRec(); setState('idle'); note(msg); }
  function commit() {
    const text = (st.buf + ' ' + st.interim).replace(/\s+/g, ' ').trim(); st.buf = ''; st.interim = '';
    if (text.length < 2) { return; }
    stopRec(true); caption(text); sendTurn(text);
  }

  /* ---------- отправка реплики ---------- */
  async function sendTurn(text) {
    if (S.busy) { note('Bart ещё отвечает — подождите или нажмите на сферу, чтобы прервать'); startRec(); return; }
    setState('think');
    $('#inp').value = text;
    if (st.cam) { const f = grabFrame(); if (f) { S.files = S.files.filter(x => x.n !== 'камера.jpg'); S.files.push({ k: 'img', n: 'камера.jpg', s: 0, ok: true, data: f }); A.chips(); } }
    st.spoken = 0; st.queue = []; st.genDone = false; st.codeSaid = false;
    S.voiceTurn = true;   /* быстрый путь: короткие разговорные ответы, самые быстрые модели, без планирования и поиска */
    A.send();
    const ms = S.chat && S.chat.msgs; st.curAm = ms && ms.length ? ms[ms.length - 1] : null;
    if (!st.curAm || st.curAm.r !== 'assistant') { st.genDone = true; startRec(); }
  }

  /* ---------- озвучивание ответа по предложениям ---------- */
  function clean(raw, final) {
    let t = String(raw || '');
    let said = false;
    t = t.replace(/```[\s\S]*?(```|$)/g, () => { if (said || st.codeSaid) return ' '; said = true; return ' Код показан на экране. '; });
    if (said) st.codeSaid = true;
    t = t.replace(/`([^`]*)`/g, '$1').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ссылка ')
      .replace(/<[^>]+>/g, ' ').replace(/^\s*[-*•]\s+/gm, '').replace(/^\s*\d+[.)]\s+/gm, '').replace(/[#*_>|~]+/g, ' ').replace(/\s+/g, ' ');
    return t;
  }
  function pump(am, final) {
    if (!st.on || am !== st.curAm) return;
    const t = clean(am.t, final);
    if (t.length < st.spoken) st.spoken = Math.min(st.spoken, t.length);
    let end = -1;
    if (final) end = t.length;
    else if (st.spoken === 0 && !/[.!?…]\s/.test(t) && t.length >= 34) { const m = /^.{22,}?[,;:—–]\s/.exec(t); end = m ? m[0].length : (t.length >= 70 ? t.lastIndexOf(' ', 60) : -1); }   /* первое слово звучит, не дожидаясь конца предложения */
    else { const re = /[.!?…]+["»)]?(?=\s)|[:;]\s(?=\S)/g; let m; while ((m = re.exec(t.slice(st.spoken)))) end = st.spoken + m.index + m[0].length; if (end < 0 && t.length - st.spoken > 230) { const cut = t.lastIndexOf(' ', st.spoken + 200); if (cut > st.spoken) end = cut; } }
    if (end <= st.spoken) return;
    const piece = t.slice(st.spoken, end).trim(); st.spoken = end;
    piece.match(/.{1,220}(\s|$)/g)?.forEach(p => p.trim() && say(p.trim()));
  }
  hooks.onLive = am => pump(am, false);
  hooks.onDone = (c, am) => {
    if (!st.on || am !== st.curAm) return;
    pump(am, true); st.genDone = true;
    if (!st.speaking && !st.queue.length) afterSpeech();
  };
  function pickVoice() {
    const c = cfg(), vs = voices(); if (!vs.length) return null;
    if (c.name) { const v = vs.find(x => x.name === c.name); if (v) return v; }
    const lang = (c.lang || 'ru-RU').slice(0, 2).toLowerCase(), pool = vs.filter(v => v.lang && v.lang.toLowerCase().startsWith(lang));
    const pref = [/google/i, /natural|neural|online/i, /milena|yuri|svetlana|dmitry|irina|pavel|katya|alena/i];
    for (const re of pref) { const v = pool.find(x => re.test(x.name)); if (v) return v; }
    return pool[0] || null;
  }
  function say(text, test) {
    if (!synth || !text) return;
    const u = new SpeechSynthesisUtterance(text), c = cfg(), v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = c.lang;
    u.rate = c.rate || 1; u.pitch = c.pitch || 1;
    u.onstart = () => { st.speaking = true; stopRec(true); setState('speak'); if (!test) caption(text); };
    u.onboundary = () => { st.lvSpeak = 0.55 + Math.random() * 0.4; };
    u.onend = u.onerror = () => { st.speaking = false; next(); };
    st.queue.push(u); if (!st.speaking && st.queue.length === 1) next();
  }
  function next() {
    const u = st.queue.shift();
    if (u) { try { synth.speak(u); } catch { st.speaking = false; } return; }
    if (st.genDone) afterSpeech();
  }
  function afterSpeech() { st.speaking = false; if (!st.on) return; caption(''); if (st.muted) setState('muted'); else { setState('listen'); setTimeout(startRec, 120); } }
  function cancelSpeech() { st.queue = []; st.speaking = false; try { synth && synth.cancel(); } catch {} }

  /* ---------- уровень звука, камера ---------- */
  async function startMeter() {
    if (coarse || st.micStream || !navigator.mediaDevices) return;
    try {
      st.micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      st.actx = new (window.AudioContext || window.webkitAudioContext)(); const src = st.actx.createMediaStreamSource(st.micStream);
      st.an = st.actx.createAnalyser(); st.an.fftSize = 256; src.connect(st.an);
    } catch { /* без анимации по звуку — сфера всё равно реагирует на слова */ }
  }
  function stopMeter() { try { st.micStream && st.micStream.getTracks().forEach(t => t.stop()); st.actx && st.actx.close(); } catch {} st.micStream = st.an = st.actx = null; }
  let meterT = 0;
  function loop() {
    if (!st.on) return;
    let lv = 0;
    if (st.speaking) { st.lvSpeak *= 0.88; lv = Math.max(st.lvSpeak, 0.12 + 0.1 * Math.sin(performance.now() / 120)); }
    else if (st.an && !st.muted) { const a = new Uint8Array(st.an.frequencyBinCount); st.an.getByteTimeDomainData(a); let s = 0; for (const v of a) { const x = (v - 128) / 128; s += x * x; } lv = Math.min(1, Math.sqrt(s / a.length) * 5); }
    if (lv > 0.02) orb.level(lv);
    meterT = requestAnimationFrame(loop);
  }
  async function toggleCam() {
    const b = $('#c-cam');
    if (st.cam) { st.cam = false; try { st.camStream && st.camStream.getTracks().forEach(t => t.stop()); } catch {} st.camStream = null; ui.classList.remove('cam'); b.classList.remove('on'); return; }
    try {
      st.camStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: st.facing, width: { ideal: 800 }, height: { ideal: 600 } }, audio: false });
      const v = $('#cvid'); v.srcObject = st.camStream; await v.play().catch(() => {}); st.cam = true; ui.classList.add('cam'); b.classList.add('on');
      note('Камера включена: к каждой вашей реплике Bart приложит свежий кадр');
    } catch (e) { note('Нет доступа к камере: ' + (e && e.name === 'NotAllowedError' ? 'разрешите её в браузере' : 'камера недоступна')); }
  }
  function grabFrame() {
    const v = $('#cvid'); if (!v || !v.videoWidth) return null;
    const s = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * s); c.height = Math.round(v.videoHeight * s);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.72);
  }

  /* ---------- управление ---------- */
  function toggleMic() { st.muted = !st.muted; if (st.muted) { stopRec(); setState('muted'); caption(''); } else { st.fatal = ''; setState('listen'); startRec(); } }
  function toggleMini() {
    st.mini = !st.mini; ui.classList.toggle('mini', st.mini); document.body.classList.toggle('call-mini', st.mini);
    $('#c-chat').classList.toggle('on', st.mini); $('#c-chat').title = st.mini ? 'Развернуть сферу' : 'Открыть чат';
    $('#cpop').hidden = true; if (st.mini) caption('');
  }
  function tapOrb() {
    if (st.speaking || st.queue.length || S.busy) { cancelSpeech(); if (S.busy) A.stopGen(); st.genDone = true; setState('listen'); setTimeout(startRec, 200); return; }
    if (st.muted) toggleMic(); else if (!st.rec) { st.fatal = ''; startRec(); }
  }
  function start() {
    if (!synth || !SR) { note('Голосовой режим работает в Chrome, Edge и Safari: здесь нет распознавания или синтеза речи'); return; }
    build(); if (st.on) return;
    S.callOn = true; if (A.warm) A.warm();
    Object.assign(st, { on: true, mini: false, muted: false, fatal: '', buf: '', interim: '', queue: [], speaking: false, genDone: true });
    ui.hidden = false; ui.classList.remove('mini'); document.body.classList.add('call-on'); document.body.classList.remove('call-mini');
    requestAnimationFrame(() => { ui.classList.add('show'); orb.start(); });
    try { const u = new SpeechSynthesisUtterance(''); u.volume = 0; synth.speak(u); } catch {}    /* «разблокировка» речи жестом пользователя (iOS) */
    setState('listen'); startRec(); startMeter(); cancelAnimationFrame(meterT); meterT = requestAnimationFrame(loop);
    if (!lsGet('bart_voice_hint')) { lsSet('bart_voice_hint', '1'); note('Говорите — Bart ответит голосом. Нажмите на сферу, чтобы прервать его.'); }
  }
  function end() {
    if (!st.on) return;
    st.on = false; S.callOn = false; S.voiceTurn = false; stopRec(); cancelSpeech(); stopMeter(); cancelAnimationFrame(meterT);
    try { st.camStream && st.camStream.getTracks().forEach(t => t.stop()); } catch {} st.camStream = null; st.cam = false;
    ui.classList.remove('show', 'cam', 'mini'); $('#c-cam').classList.remove('on'); caption('');
    document.body.classList.remove('call-on', 'call-mini');
    setTimeout(() => { if (!st.on) { ui.hidden = true; orb.stop(); } }, 380);
  }
  const btn = $('#call-btn');
  if (btn) btn.onclick = () => st.on ? end() : start();
  if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', () => { if (ui && !$('#cpop').hidden) fillVoices(); });
  return { start, end, isOn: () => st.on, supported: !!(SR && synth) };
}
