// Cloudflare Worker: прокси для Groq / OpenRouter / imgbb / ModelScope + картинки через Workers AI (бесплатно, без ключей).
// Bart 1.4: добавлены /web/search и /web/fetch (интернет-агент), /geo (геолокация → адрес) и /gh/ (прокси GitHub API). Обновите код воркера и нажмите Deploy.
// Деплой: dash.cloudflare.com → Workers & Pages → ваш воркер → Edit code → вставить этот код → Deploy.
// Без VPN: Settings → General → Placement → Smart (или placement.region в proxy/wrangler.toml) — чтобы воркер не исполнялся на узле в РФ, откуда Groq/OpenRouter отвечают 403.
// Для запасной генерации картинок (Flux): Settings → Bindings → Add → Workers AI → имя переменной: AI.
// По желанию: Settings → Variables → Secret MS_KEY = ключ ModelScope (тогда ключ из js/config.js не нужен).
const ALLOW = 'Authorization, Content-Type, X-ModelScope-Async-Mode, X-ModelScope-Task-Type';

export default {
  async fetch(req, env) {
    // Важно: Access-Control-Allow-Headers: "*" НЕ покрывает Authorization, поэтому перечисляем явно
    const CORS = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
      'Access-Control-Allow-Headers': req.headers.get('Access-Control-Request-Headers') || ALLOW,
      'Access-Control-Max-Age': '86400',
      'Vary': 'Access-Control-Request-Headers'
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const u = new URL(req.url);
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

    // /cf/chat/completions — текст через Workers AI (бесплатно, без ключей); ответ в формате OpenAI (SSE)
    if (u.pathname === '/cf/chat/completions') {
      if (!env.AI) return json({ error: 'Не подключена привязка Workers AI (Bindings → Workers AI → имя AI)' }, 501);
      let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
      try {
        const out = await env.AI.run(String(b.model || '@cf/meta/llama-3.3-70b-instruct-fp8-fast'),
          { messages: b.messages, max_tokens: Math.min(+b.max_tokens || 1024, 4096), stream: true });
        const enc = new TextEncoder(), dec = new TextDecoder(); let buf = '';
        const ts = new TransformStream({
          transform(chunk, ctl) {
            buf += dec.decode(chunk, { stream: true });
            const lines = buf.split('\n'); buf = lines.pop();
            for (const l of lines) {
              if (!l.startsWith('data:')) continue;
              const d = l.slice(5).trim();
              if (d === '[DONE]') { ctl.enqueue(enc.encode('data: [DONE]\n\n')); continue; }
              try {
                const j = JSON.parse(d);
                const t = j.response != null ? j.response : (j.choices && j.choices[0] && (j.choices[0].delta && j.choices[0].delta.content || j.choices[0].text));
                if (t) ctl.enqueue(enc.encode('data: ' + JSON.stringify({ choices: [{ delta: { content: t } }] }) + '\n\n'));
              } catch (e) { /* служебные строки пропускаем */ }
            }
          }
        });
        return new Response(out.pipeThrough(ts), { headers: { ...CORS, 'Content-Type': 'text/event-stream' } });
      } catch (e) {
        const m = String(e && e.message || e);
        return json({ error: m }, /no such model|not found/i.test(m) ? 404 : 500);
      }
    }

    // /ai/image — картинка через Workers AI (Flux schnell)
    if (u.pathname === '/ai/image') {
      if (!env.AI) return json({ error: 'Не подключена привязка Workers AI (Bindings → Workers AI → имя AI)' }, 501);
      try {
        const { prompt } = await req.json();
        const r = await env.AI.run('@cf/black-forest-labs/flux-1-schnell', { prompt: String(prompt || '').slice(0, 2000), steps: 6 });
        return json({ image: r.image, type: 'jpeg' });
      } catch (e) { return json({ error: String(e && e.message || e) }, 500); }
    }

    // /ai/edit — правка картинки (img2img, Workers AI): {prompt, image_b64, strength}
    if (u.pathname === '/ai/edit') {
      if (!env.AI) return json({ error: 'Не подключена привязка Workers AI' }, 501);
      try {
        const { prompt, image_b64, strength } = await req.json();
        const out = await env.AI.run('@cf/runwayml/stable-diffusion-v1-5-img2img', {
          prompt: String(prompt || '').slice(0, 1000), image_b64,
          strength: Math.min(1, Math.max(0.1, +strength || 0.6)), guidance: 7.5, num_steps: 20
        });
        const buf = new Uint8Array(await new Response(out).arrayBuffer());
        let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        return json({ image: btoa(bin), type: 'png' });
      } catch (e) { return json({ error: String(e && e.message || e) }, 500); }
    }


    // ───────── Bart 1.4: инструменты агента (поиск в интернете, чтение страниц, геокодер, GitHub) ─────────
    const UA = 'Mozilla/5.0 (compatible; BartAgent/1.4; +https://github.com)';
    const privateHost = h => /^(localhost|.*\.local|.*\.internal|.*\.localhost)$/i.test(h) || /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /^\[?(::1?|fc|fd|fe80)/i.test(h) || /^\d+$/.test(h);
    const unent = s => String(s || '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
    const plain = s => unent(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

    // /web/search?q=…&n=6 — поиск (DuckDuckGo HTML, запасной — Википедия). Без ключей.
    if (u.pathname === '/web/search') {
      const q = (u.searchParams.get('q') || '').trim().slice(0, 300), n = Math.min(Math.max(+u.searchParams.get('n') || 6, 1), 10);
      if (!q) return json({ results: [] });
      const out = [];
      try {
        const r = await fetch('https://html.duckduckgo.com/html/?kl=wt-wt&q=' + encodeURIComponent(q), { headers: { 'User-Agent': UA, 'Accept-Language': 'ru,en;q=0.8' } });
        const h = await r.text();
        const tags = [...h.matchAll(/<a\s[^>]*class="[^"]*result__a[^"]*"[^>]*>/g)];
        for (let i = 0; i < tags.length && out.length < n; i++) {
          const m = tags[i], hrefM = m[0].match(/href="([^"]+)"/); if (!hrefM) continue;
          let href = unent(hrefM[1]); if (href.startsWith('//')) href = 'https:' + href;
          try { const x = new URL(href); if (x.searchParams.get('uddg')) href = x.searchParams.get('uddg'); } catch {}
          if (!/^https?:\/\//.test(href) || /duckduckgo\.com\/y\.js/.test(href)) continue;
          const from = m.index + m[0].length, end = h.indexOf('</a>', from);
          const title = plain(h.slice(from, end));
          const nextA = i + 1 < tags.length ? tags[i + 1].index : h.length;
          const sn = h.slice(end, nextA).match(/class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/);
          out.push({ title, url: href, snippet: sn ? plain(sn[1]).slice(0, 300) : '' });
        }
      } catch (e) { /* пойдём в запасной источник */ }
      if (!out.length) {
        for (const lang of ['ru', 'en']) {
          try {
            const r = await fetch('https://' + lang + '.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=' + Math.min(n, 5) + '&srsearch=' + encodeURIComponent(q), { headers: { 'User-Agent': UA } });
            const j = await r.json();
            (j.query && j.query.search || []).forEach(x => out.push({ title: x.title, url: 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')), snippet: plain(x.snippet) }));
            if (out.length) break;
          } catch (e) {}
        }
      }
      return json({ results: out.slice(0, n) });
    }

    // /web/fetch?u=<url> — текст страницы без разметки (до ~14 000 символов). Локальные адреса запрещены.
    if (u.pathname === '/web/fetch') {
      let t; try { t = new URL(u.searchParams.get('u') || ''); } catch { return json({ error: 'bad url' }, 400); }
      if (!/^https?:$/.test(t.protocol) || privateHost(t.hostname)) return json({ error: 'forbidden' }, 403);
      try {
        const r = await fetch(t, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,application/json;q=0.8,*/*;q=0.3', 'Accept-Language': 'ru,en;q=0.8' }, redirect: 'follow' });
        let fin; try { fin = new URL(r.url); } catch { fin = t; }
        if (privateHost(fin.hostname)) return json({ error: 'forbidden' }, 403);
        const ct = r.headers.get('Content-Type') || '';
        if (!/text|json|xml/i.test(ct)) return json({ error: 'тип ' + ct.slice(0, 40) + ' не поддерживается' }, 415);
        let h = (await r.text()).slice(0, 1500000);
        const title = plain((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').slice(0, 200);
        h = h.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|iframe|template|nav|footer|form)\b[\s\S]*?<\/\1>/gi, ' ')
             .replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|pre)>|<br\s*\/?>/gi, '\n');
        const text = unent(h.replace(/<[^>]+>/g, ' ')).replace(/[ \t\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 14000);
        return json({ url: r.url, title, text });
      } catch (e) { return json({ error: String(e && e.message || e) }, 502); }
    }

    // /geo?lat=…&lon=… — координаты → адрес (OpenStreetMap Nominatim)
    if (u.pathname === '/geo') {
      const lat = +u.searchParams.get('lat'), lon = +u.searchParams.get('lon');
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json({ error: 'bad coords' }, 400);
      try {
        const r = await fetch('https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&accept-language=ru&lat=' + lat + '&lon=' + lon, { headers: { 'User-Agent': UA } });
        const j = await r.json(), a = j.address || {};
        return json({ display: j.display_name || '', city: a.city || a.town || a.village || a.municipality || a.state || '', road: a.road || '', country: a.country || '' });
      } catch (e) { return json({ error: String(e && e.message || e) }, 502); }
    }

    // /gh/… — прокси к api.github.com (токен пользователя приходит в Authorization). Нужен, если GitHub API недоступен из сети пользователя.
    if (u.pathname.startsWith('/gh/')) {
      const h = new Headers();
      ['authorization', 'accept', 'content-type', 'x-github-api-version'].forEach(k => { const v = req.headers.get(k); if (v) h.set(k, v); });
      h.set('User-Agent', UA);
      const r = await fetch('https://api.github.com' + u.pathname.slice(3) + u.search, { method: req.method, headers: h, body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : req.body });
      const rh = new Headers(r.headers);
      Object.entries(CORS).forEach(([k, v]) => rh.set(k, v));
      return new Response(r.body, { status: r.status, headers: rh });
    }

    // /fetch?u=<url> — скачать готовую картинку (только домены ModelScope / Alibaba OSS / imgbb / pollinations)
    if (u.pathname === '/fetch') {
      let t; try { t = new URL(u.searchParams.get('u') || ''); } catch { return json({ error: 'bad url' }, 400); }
      if (!/(^|\.)(modelscope\.cn|aliyuncs\.com|ibb\.co|pollinations\.ai)$/.test(t.hostname)) return json({ error: 'forbidden' }, 403);
      const r = await fetch(t);
      return new Response(r.body, { status: r.status, headers: { ...CORS, 'Content-Type': r.headers.get('Content-Type') || 'image/png' } });
    }

    // /stt — голос в текст (Whisper на Workers AI): тело — WAV 16 кГц, ответ {text}. Нужен, когда Groq недоступен в регионе пользователя.
    if (u.pathname === '/stt' && req.method === 'POST') {
      if (!env.AI) return json({ error: 'Workers AI не подключён к воркеру' }, 501);
      const buf = new Uint8Array(await req.arrayBuffer());
      if (buf.length < 1000 || buf.length > 6e6) return json({ error: 'неверный размер аудио' }, 413);
      const lang = (u.searchParams.get('lang') || 'ru').slice(0, 5);
      let b64 = ''; for (let i = 0; i < buf.length; i += 0x8000) b64 += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); b64 = btoa(b64);
      try { const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: b64, language: lang }); return json({ text: String(r.text || '').trim() }); }
      catch (e1) { try { const r = await env.AI.run('@cf/openai/whisper', { audio: [...buf] }); return json({ text: String(r.text || '').trim() }); } catch (e2) { return json({ error: String((e2 && e2.message) || e2) }, 502); } }
    }

    // /x/deepseek|mistral|zai|qwen/… — провайдеры, которые не закрыты по региону (работают без VPN из РФ).
    // Ключи — секретами воркера: DEEPSEEK_KEY, MISTRAL_KEY, ZAI_KEY, QWEN_KEY, CEREBRAS_KEY, NVIDIA_KEY, GEMINI_KEY, KIMI_KEY (или их присылает сайт в Authorization).
    const xm = u.pathname.match(/^\/x\/(deepseek|mistral|zai|qwen|cerebras|nvidia|gemini|kimi)(\/.*)?$/);
    if (xm) {
      const xb = { deepseek: 'https://api.deepseek.com/v1', mistral: 'https://api.mistral.ai/v1', zai: 'https://api.z.ai/api/paas/v4', qwen: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', cerebras: 'https://api.cerebras.ai/v1', nvidia: 'https://integrate.api.nvidia.com/v1', gemini: 'https://generativelanguage.googleapis.com/v1beta/openai', kimi: 'https://api.moonshot.ai/v1' }[xm[1]];
      const xs = { deepseek: env.DEEPSEEK_KEY, mistral: env.MISTRAL_KEY, zai: env.ZAI_KEY, qwen: env.QWEN_KEY, cerebras: env.CEREBRAS_KEY, nvidia: env.NVIDIA_KEY, gemini: env.GEMINI_KEY, kimi: env.KIMI_KEY }[xm[1]];
      if (!xs && !req.headers.get('Authorization')) return json({ error: 'ключ ' + xm[1] + ' не задан' }, 401);
      const xh = new Headers(req.headers);
      ['host', 'origin', 'referer', 'cf-connecting-ip', 'x-forwarded-for'].forEach(k => xh.delete(k));
      if (xs) xh.set('Authorization', 'Bearer ' + xs);
      const xbody = req.method === 'GET' ? undefined : (xm[1] === 'kimi' ? await req.arrayBuffer() : req.body);
      let xr = await fetch(xb + (xm[2] || '/') + u.search, { method: req.method, headers: xh, body: xbody });
      // ключ Kimi с platform.moonshot.cn не подходит к .ai — пробуем китайский адрес
      if (xm[1] === 'kimi' && xr.status === 401) xr = await fetch('https://api.moonshot.cn/v1' + (xm[2] || '/') + u.search, { method: req.method, headers: xh, body: xbody });
      const xrh = new Headers(xr.headers);
      Object.entries(CORS).forEach(([k, v]) => xrh.set(k, v));
      return new Response(xr.body, { status: xr.status, headers: xrh });
    }

    // /groq/…, /or/… (OpenRouter), /imgbb/…, /kie/… (Kie.ai: видео, картинки, звук, чат; секрет KIE_KEY) — прокси к API, закрытым в ряде стран.
    // Запрос уходит с серверов Cloudflare, поэтому VPN пользователю не нужен.
    // Ключи можно хранить здесь (Settings → Variables → Secrets: GROQ_KEY, OR_KEY, IMGBB_KEY, MS_KEY) —
    // тогда в js/config.js их держать не нужно.
    const pm = u.pathname.match(/^\/(groq|or|imgbb|kie)(\/.*)?$/);
    if (pm) {
      const base = { groq: 'https://api.groq.com', or: 'https://openrouter.ai', imgbb: 'https://api.imgbb.com', kie: 'https://api.kie.ai' }[pm[1]];
      const h = new Headers(req.headers);
      ['host', 'origin', 'referer', 'cf-connecting-ip', 'x-forwarded-for'].forEach(k => h.delete(k));
      const secret = { groq: env.GROQ_KEY, or: env.OR_KEY, kie: env.KIE_KEY }[pm[1]];
      if (secret) h.set('Authorization', 'Bearer ' + secret);
      let search = u.search;
      if (pm[1] === 'imgbb' && env.IMGBB_KEY && !u.searchParams.get('key')) search = '?key=' + env.IMGBB_KEY;
      const r = await fetch(base + (pm[2] || '/') + search, { method: req.method, headers: h, body: req.method === 'GET' ? undefined : req.body });
      const rh = new Headers(r.headers);
      Object.entries(CORS).forEach(([k, v]) => rh.set(k, v));
      return new Response(r.body, { status: r.status, headers: rh });
    }

    // всё остальное — прозрачный прокси на ModelScope
    const h = new Headers(req.headers);
    ['host', 'origin', 'referer', 'cf-connecting-ip', 'x-forwarded-for'].forEach(k => h.delete(k));
    if (env.MS_KEY) h.set('Authorization', 'Bearer ' + env.MS_KEY);
    const r = await fetch('https://api-inference.modelscope.cn' + u.pathname + u.search, {
      method: req.method, headers: h, body: req.method === 'GET' ? undefined : req.body
    });
    const rh = new Headers(r.headers);
    Object.entries(CORS).forEach(([k, v]) => rh.set(k, v));
    return new Response(r.body, { status: r.status, headers: rh });
  }
};
