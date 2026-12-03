/* =====================================================================
   Bart Brain — общая память ответов (js/brain.js)

   Идея: пока Bart отвечает через чужие модели, он запоминает удачные ответы на ОБЩИЕ вопросы в общую базу
   (Firestore, коллекция `brain`, не привязана к устройству) и копию на устройстве. Когда похожий вопрос повторяется,
   Bart отвечает из памяти — без запросов к моделям и без VPN. Чем больше подтверждений у записи, тем реже её перепроверяют
   моделями, поэтому чужие модели «глохнут» постепенно и только там, где память уже надёжна.

   Как это защищено от мусора:
   · запись попадает в выдачу только после подтверждения: другой запрос независимо получил похожий ответ (ok ≥ 1);
   · часть обращений (чем надёжнее запись, тем реже) всё равно уходит в модели для перепроверки;
   · кнопка «Неточно» под ответом из памяти снижает доверие, спорный ответ заменяется;
   · в общую базу не попадают личные вопросы (местоимения «я/мой», числа-идентификаторы, почта, ссылки, вложения, проекты).
   Это поисковая память (retrieval), а не обучение нейросети.
   ===================================================================== */
export default function createBrain(A) {
  const K = { local: 'bart_brain_v1', mode: 'bart_brain_mode', share: 'bart_brain_share', stats: 'bart_brain_stats' };
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
  const jget = (k, d) => { try { const v = JSON.parse(lsGet(k)); return v == null ? d : v; } catch { return d; } };

  const STOP = new Set(('и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между расскажи объясни напиши скажи пожалуйста подскажи помоги the a an is are of to in and or for on what how why please tell explain write').split(' '));
  const stem = w => w.length <= 4 ? w : w.replace(/(ыми|ими|ого|его|ому|ему|ать|ять|еть|ить|ают|яют|ует|ами|ями|ов|ев|ей|ом|ем|ам|ям|ах|ях|ою|ею|ий|ый|ой|ая|яя|ое|ее|ые|ие|ую|юю|а|я|ы|и|о|е|у|ю|ь)$/, '');
  const toks = s => [...new Set(String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9+#]+/g, ' ').split(' ').filter(w => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem))];
  const jac = (a, b) => { const x = new Set(a), y = new Set(b); let i = 0; x.forEach(t => y.has(t) && i++); return i / ((x.size + y.size - i) || 1); };
  const nums = t => t.filter(w => /\d/.test(w)).sort().join(',');
  const h53 = s => { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36); };
  const idOf = t => 'b' + h53([...t].sort().join(' '));

  /* ---------- настройки и счётчики ---------- */
  const mode = () => { const m = lsGet(K.mode); return m === 'off' || m === 'first' ? m : 'auto'; };       // off | auto | first (приоритет памяти)
  const share = () => lsGet(K.share) !== '0';
  const stat = () => ({ asked: 0, served: 0, learned: 0, confirmed: 0, ...jget(K.stats, {}) });
  const bump = k => { const s = stat(); s[k] = (s[k] || 0) + 1; lsSet(K.stats, JSON.stringify(s)); };

  /* ---------- локальная копия ---------- */
  let local = jget(K.local, {});
  const saveLocal = () => {
    const ids = Object.keys(local);
    if (ids.length > 250) { ids.sort((a, b) => (local[a].u || local[a].t || 0) - (local[b].u || local[b].t || 0)).slice(0, ids.length - 250).forEach(i => delete local[i]); }
    lsSet(K.local, JSON.stringify(local));
  };

  /* ---------- что можно кормить общей базе ---------- */
  const PERSONAL = /(^|\s)(я|мне|меня|мой|моя|моё|мое|мои|моих|моим|мною|у\s+меня|мы|нас|нам|наш|наша|наше|наши|i|i'm|im|my|me|mine|we|our)(\s|$|[,.!?])/i;
  const generic = q => {
    q = String(q || '').trim();
    if (q.length < 8 || q.length > 280) return false;
    if (/\d{5,}|@|https?:|www\.|\.(com|ru|org|net)\b|[\\/]{2}/i.test(q)) return false;
    if (PERSONAL.test(q)) return false;
    if (/пароль|password|паспорт|карт[аыу]\s+\d|токен|token|api.?key|секрет/i.test(q)) return false;
    return true;
  };
  const volatile = q => A.needsWeb ? A.needsWeb(q) : /сегодня|сейчас|новост|курс|погод|последн/i.test(q);

  /* ---------- облако (Firestore) ---------- */
  const fsx = () => { try { return A.fs && A.fs(); } catch { return null; } };
  const timeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);
  async function cloudFind(T) {
    const fs = fsx(); if (!fs || !fs.getDocs) return [];
    const kw = [...T].sort((a, b) => b.length - a.length).slice(0, 10);
    try {
      const snap = await timeout(fs.getDocs(fs.query(fs.collection(fs.db, 'brain'), fs.where('kw', 'array-contains-any', kw), fs.limit(25))), 1800);
      const out = []; snap.forEach(d => out.push({ ...d.data(), id: d.id, cloud: 1 })); return out;
    } catch (e) { return []; }
  }
  const canWrite = () => { const fs = fsx(); return !!(fs && fs.setDoc && A.uid && A.uid() && A.uid() !== 'local' && share()); };
  const cloudCreate = e => canWrite() ? fsx().setDoc(fsx().doc(fsx().db, 'brain', e.id), { id: e.id, q: e.q, a: e.a, kw: e.kw, kind: e.kind, ok: 0, bad: 0, n: 1, t: Date.now(), v: 1 }).catch(() => {}) : Promise.resolve();
  const cloudInc = (id, field) => { if (!canWrite()) return Promise.resolve(); const fs = fsx(); return fs.updateDoc(fs.doc(fs.db, 'brain', id), { [field]: fs.increment(1), n: fs.increment(1), t: Date.now() }).catch(() => {}); };
  const cloudReplace = (id, a) => { if (!canWrite()) return Promise.resolve(); const fs = fsx(); return fs.updateDoc(fs.doc(fs.db, 'brain', id), { a, ok: 1, bad: 0, t: Date.now() }).catch(() => {}); };

  /* ---------- поиск ответа ---------- */
  async function lookup(q) {
    const m = mode(); if (m === 'off') return null;
    if (!generic(q) || volatile(q)) return null;
    const T = toks(q); if (T.length < 3 || T.length > 16) return null;
    bump('asked');
    const thr = m === 'first' ? 0.62 : 0.75;
    let best = null;
    const consider = e => {
      if (!e || !e.a || !e.kw) return;
      const et = e.kw.length >= 3 ? e.kw : toks(e.q);
      if (nums(et) !== nums(T)) return;
      const s = jac(T, toks(e.q));
      if (s >= thr && (!best || s > best.sim || (s === best.sim && (e.ok - e.bad) > (best.e.ok - best.e.bad)))) best = { e, sim: s };
    };
    Object.values(local).forEach(consider);
    if (!best || (best.e.ok - best.e.bad) < 1) (await cloudFind(T)).forEach(consider);
    if (!best) return null;
    if (best.e.cloud && !local[best.e.id]) { local[best.e.id] = { ...best.e, cloud: 0, u: Date.now() }; saveLocal(); }   // зеркало: дальше подтверждения считаются по этой записи
    const conf = (best.e.ok || 0) - (best.e.bad || 0);
    if ((best.e.bad || 0) >= 3 && conf < 1) return null;
    const pv = Math.max(0.06, 0.5 / (1 + Math.max(0, conf)));       // доля перепроверок моделями
    const serve = conf >= 1 && Math.random() >= pv;
    return { serve, entry: best.e, sim: best.sim, conf };
  }

  /* ---------- запись и подтверждение после ответа модели ---------- */
  const looksLikeError = a => /^Ошибка:|не удалось|сервис недоступен/i.test(String(a).slice(0, 80));
  async function after(c, am) {
    try {
      if (mode() === 'off' || !c || !am || am.brain) return;
      const ms = c.msgs || [];
      if (ms.length !== 2 || c.pid) return;
      const um = ms[0], q = um.t || '';
      if (am.vc || am.ab || (um.a && um.a.length) || am.srcs || am.img || am.gen || am.warn || am.hold) return;
      const a = String(am.t || '').trim();
      if (a.length < 40 || a.length > 8000 || looksLikeError(a) || /\[ИНТЕРНЕТ|Видеостуд/i.test(a)) return;
      if (!generic(q) || volatile(q)) return;
      const T = toks(q); if (T.length < 3 || T.length > 16) return;
      const id = idOf(T), kind = /```/.test(a) ? 'code' : 'text';
      const cand = am.bc ? (local[am.bc] || null) : null;
      const have = local[id] || cand;
      if (have) {
        const sa = jac(toks(have.a), toks(a));
        if (sa >= 0.3) { have.ok = (have.ok || 0) + 1; have.n = (have.n || 0) + 1; have.u = Date.now(); bump('confirmed'); cloudInc(have.id, 'ok'); }
        else {
          have.bad = (have.bad || 0) + 1; have.n = (have.n || 0) + 1; cloudInc(have.id, 'bad');
          if (have.bad >= (have.ok || 0) + 2) { have.a = a; have.ok = 1; have.bad = 0; cloudReplace(have.id, a); }
        }
        local[have.id] = have; saveLocal(); return;
      }
      const e = { id, q: q.trim(), a, kw: T.slice(0, 12), kind, ok: 0, bad: 0, n: 1, t: Date.now(), u: Date.now() };
      local[id] = e; saveLocal(); bump('learned'); cloudCreate(e);
    } catch (e) { console.warn('brain.after', e); }
  }

  /* ---------- пометки при выдаче из памяти ---------- */
  function noteServed(entry) {
    bump('served'); const e = local[entry.id] || { ...entry };
    e.u = Date.now(); e.n = (e.n || 0) + 1; local[e.id] = e; saveLocal();
  }
  async function report(id) {
    const e = local[id]; if (e) { e.bad = (e.bad || 0) + 2; e.ok = Math.max(0, (e.ok || 0) - 1); saveLocal(); }
    cloudInc(id, 'bad');
  }
  const clear = () => { local = {}; saveLocal(); };
  const size = () => Object.keys(local).length;

  return { lookup, after, noteServed, report, clear, size, stat, mode, share, generic, setMode: m => lsSet(K.mode, m), setShare: v => lsSet(K.share, v ? '1' : '0'), _toks: toks, _jac: jac };
}
