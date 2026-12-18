// مرسل الويدجت — نسخة التلفون (تطبيق ويب). نفس عمل برنامج الكمبيوتر:
// بيوقّع بالمفتاح الخاص (Ed25519) وبيبعت عبر ntfy.sh، بيفتح رسائل الوارد (RSA-OAEP + AES-GCM)، وبيعدّ الأجهزة.
// المفاتيح بتنحفظ بالتلفون بس (IndexedDB، وما بتنقرا لبرّا)، وما في ولا سرّ بهالملف.
const TOPIC = 'lsw-94c1d567f803809d3c2bb6f5';
const REPO = 'ShiftProduction/lebanese-shia-widget';
const FB_TOPIC = TOPIC + '-fb', HB_TOPIC = TOPIC + '-hb', ACK_TOPIC = TOPIC + '-ack';
const PUBLIC_B64 = 'MCowBQYDK2VwAyEAjfbdCXQ2WobYiTzSqSODEcOPwcMSfRNNYajIFX8nWoI='; // مفتاح التحقق العام (مش سرّ)

const $ = (id) => document.getElementById(id);
const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const esc = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const hm = (iso) => { const d = new Date(iso); return AR(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')); };
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (buf) => { let s = ''; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// ---------- المفاتيح (IndexedDB) ----------
const idb = () => new Promise((res, rej) => { const r = indexedDB.open('sender', 1); r.onupgradeneeded = () => r.result.createObjectStore('keys'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function kvGet(k) { const db = await idb(); return new Promise((res) => { const q = db.transaction('keys').objectStore('keys').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); }
async function kvSet(k, v) { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('keys', 'readwrite'); v == null ? t.objectStore('keys').delete(k) : t.objectStore('keys').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
const pemBody = (pem) => unb64(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
let signKey = null, fbKey = null, verifyKey = null;

async function importKeyFiles(files) {
  const got = [];
  for (const f of files) {
    const text = await f.text();
    if (!/BEGIN PRIVATE KEY/.test(text)) continue;
    const der = pemBody(text);
    try { const k = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']); await kvSet('sign', k); signKey = k; got.push('الإرسال'); continue; } catch {}
    try { const k = await crypto.subtle.importKey('pkcs8', der, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt']); await kvSet('fb', k); fbKey = k; got.push('الوارد'); continue; } catch {}
  }
  return got;
}

// ---------- الإرسال ----------
// أول شي ntfy (فوري). إذا تعذّر (ntfy.sh صار أحياناً يمنع الإرسال من صفحات الويب) منبعت عبر GitHub (broadcast.json)،
// والويدجتات بتشوفه خلال دقيقتين.
// إذا ما في إنترنت: منحفظ الرسالة ومنرجع نبعتها لحالنا أول ما يرجع (لحد نص ساعة).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function githubPut(env, type) {
  const tok = ls.get('ghTok', '');
  if (!tok) return { ok: false, err: 'ما في مفتاح GitHub — زيده من الإعدادات', noRetry: true };
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' };
  const url = `https://api.github.com/repos/${REPO}/contents/broadcast.json`;
  let err = '';
  for (const wait of [0, 1500, 4000]) {
    if (wait) await sleep(wait);
    try {
      let sha = ''; const g = await fetch(url, { headers: H, cache: 'no-store', signal: AbortSignal.timeout(15000) }); if (g.ok) sha = (await g.json()).sha;
      const p = await fetch(url, { method: 'PUT', headers: H, signal: AbortSignal.timeout(20000), body: JSON.stringify({ message: `broadcast: ${type}`, content: b64(enc.encode(env)), ...(sha ? { sha } : {}) }) });
      if (p.ok) return { ok: true };
      err = p.status === 401 || p.status === 403 ? 'مفتاح GitHub مش صالح أو ما إله صلاحية (' + p.status + ')' : 'GitHub ' + p.status;
      if (p.status === 401 || p.status === 403) return { ok: false, err, noRetry: true };
    } catch (e) { err = navigator.onLine === false ? 'ما في إنترنت عالتلفون' : 'ما قدرت أوصل لـ GitHub (' + e.message + ')'; }
  }
  return { ok: false, err };
}
async function ntfySend(env) {
  try {
    const r = await fetch(`https://ntfy.sh/${TOPIC}`, { method: 'POST', body: env, signal: AbortSignal.timeout(10000) });
    return r.ok ? { ok: true } : { ok: false, err: 'ntfy ' + r.status };
  } catch (e) { return { ok: false, err: 'ntfy: ' + e.message }; }
}
async function publish(msg) {
  const payload = JSON.stringify(msg);
  const sig = b64(await crypto.subtle.sign({ name: 'Ed25519' }, signKey, enc.encode(payload)));
  const env = JSON.stringify({ payload, sig });
  if (ls.get('sc', false)) { startShortcut({ topic: TOPIC, env, id: msg.id, type: msg.type }); return { shortcut: true, errors: [] }; }
  const n = await ntfySend(env);
  if (n.ok) return { ntfy: true, github: false, errors: [] };
  const g = await githubPut(env, msg.type);
  const result = { ntfy: false, github: g.ok, errors: g.ok ? [] : [n.err, g.err], queued: false };
  if (!g.ok && !g.noRetry && msg.type !== 'clear') { queuePending(env, msg); result.queued = true; }
  return result;
}
// ---------- إرسال فوري من الآيفون عبر تطبيق «الاختصارات» ----------
// ntfy.sh بيرفض الإرسال من صفحات الويب، فالصفحة بتوقّع الرسالة وبتسلّمها لاختصار «Widget Send»، وهو بيبعتها لـ https://ntfy.sh.
// الاختصار ما بيعرف شي عن المحتوى: منعطيه {topic, message} جاهزين. وبعدها منقرا القناة لنتأكد إنها وصلت عنجد.
const SC_NAME = 'Widget Send';
const scUrl = (topic, message) => 'shortcuts://run-shortcut?name=' + encodeURIComponent(SC_NAME) + '&input=text&text=' + encodeURIComponent(JSON.stringify({ topic, message }));
function openShortcut(p) { const a = document.createElement('a'); a.href = scUrl(p.topic, p.env); document.body.appendChild(a); a.click(); a.remove(); }
function startShortcut(p) { ls.set('scWait', { ...p, at: Date.now() }); openShortcut(p); scTries = 0; watchShortcut(); }
let scTries = 0, scBusy = false;
const lockSend = (on) => { $('send').disabled = $('clear').disabled = $('purge').disabled = on; };
function scEnd(p, cls, text) {
  ls.set('scWait', null); lockSend(false);
  const st = $(p.test ? 'scState' : 'status'); st.className = cls; st.textContent = text;
}
async function watchShortcut() {
  const p = ls.get('scWait', null);
  if (!p || scBusy || document.hidden) return;
  scBusy = true; if (!p.test) lockSend(true);
  const st = $(p.test ? 'scState' : 'status');
  try {
    st.className = ''; st.textContent = 'عم نتأكد إنها وصلت…';
    for (; scTries < 8; scTries++) {
      if (document.hidden) return; // منكمّل لمّا ترجع عالصفحة
      let hit = false; try { hit = (await ntfyPoll(p.topic)).some((m) => String(m.message).includes(p.id)); } catch {}
      if (hit) {
        if (p.test) { ls.set('sc', true); refreshSettings(); return scEnd(p, 'ok', '✓ زبط! من هلق الإرسال فوري'); }
        if (p.type !== 'clear' && p.type !== 'purge') clearCompose();
        scEnd(p, 'ok', p.type === 'clear' ? '✓ انوقفت الرسالة عند الكل' : p.type === 'purge' ? '✓ انبعت طلب حذف الأرشيف' : '✓ انبعتت فوراً');
        setTimeout(loadHist, 1500); return;
      }
      await sleep(1500);
    }
    st.className = 'err'; st.textContent = p.test ? 'ما وصلت التجربة. تأكد من اسم الاختصار والخطوات. ' : 'ما وصلت لهلق. ';
    const btn = (t, f) => { const b = document.createElement('button'); b.className = 'mini'; b.style.margin = '6px 4px 0'; b.textContent = t; b.onclick = f; st.append(b); };
    btn('جرّب كمان', () => { scTries = 0; openShortcut(p); watchShortcut(); });
    if (!p.test) btn('ابعتها عبر GitHub', async () => {
      st.className = ''; st.textContent = 'عم يبعت…';
      const g = await githubPut(p.env, p.type);
      if (g.ok && p.type !== 'clear' && p.type !== 'purge') clearCompose();
      scEnd(p, g.ok ? 'ok' : 'err', g.ok ? '✓ انبعتت عبر GitHub: بتوصل للكمبيوتر خلال دقيقتين' : 'مشكلة: ' + g.err);
    });
    btn('إلغاء', () => scEnd(p, '', ''));
  } finally { scBusy = false; }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { scTries = 0; watchShortcut(); } });
function queuePending(env, msg) {
  const q = ls.get('pending', []).filter((p) => p.id !== msg.id);
  q.push({ id: msg.id, type: msg.type, env, at: Date.now() }); ls.set('pending', q);
}
let flushing = false;
async function flushPending() {
  if (flushing) return; flushing = true;
  try {
    let q = ls.get('pending', []).filter((p) => Date.now() - p.at < 30 * 60e3);
    for (const p of [...q]) { const n = await githubPut(p.env, p.type || 'urgent'); if (n.ok) { q = q.filter((x) => x.id !== p.id); if ($('status')) { $('status').className = 'ok'; $('status').textContent = '✓ الرسالة يلي ما كانت وصلت انبعتت هلق'; } } else break; }
    ls.set('pending', q);
  } finally { flushing = false; }
}
window.addEventListener('online', flushPending);
setInterval(() => { if (ls.get('pending', []).length) flushPending(); }, 20000);
setTimeout(flushPending, 3000);
function newId() { const r = crypto.getRandomValues(new Uint8Array(3)); return Date.now().toString(36) + [...r].map((x) => x.toString(16).padStart(2, '0')).join(''); }
async function send(type) {
  const [cAr, cEn] = String(type === 'urgent' ? $('country').value : '').split('|');
  const secs = +$('secs').value || 10, now = new Date();
  const msg = { id: newId(), type, text: $('text').value.trim(), textEn: $('textEn').value.trim(), from: 'علي شعيب', fromEn: 'Ali Shoaib', country: cAr || '', countryEn: cEn || '',
    secs, at: now.toISOString(), until: new Date(now.getTime() + secs * 1000).toISOString() };
  const bare = type === 'clear' || type === 'purge'; // «إيقاف» و«حذف الأرشيف» بلا نص
  if (type !== 'urgent' && !bare && !$('withSign').checked) { msg.noSign = true; msg.from = ''; msg.fromEn = ''; } // التعزية والتبريك بلا توقيع
  if (!bare && !msg.text) return { errors: ['اكتب نص الرسالة'] };
  if (bare) { msg.text = ''; msg.textEn = ''; msg.country = msg.countryEn = ''; msg.until = now.toISOString(); }
  return publish(msg);
}

// ---------- الترجمة: Claude (إذا في مفتاح) ثم Google ثم MyMemory ----------
let AnthropicCls = null;
async function claudeTr(q, sl, tl) {
  const key = ls.get('ckey', '');
  if (!key) return '';
  if (!AnthropicCls) AnthropicCls = (await import('https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.21.0/+esm')).default;
  const client = new AnthropicCls({ apiKey: key, dangerouslyAllowBrowser: true, timeout: 20000, maxRetries: 0 });
  const N = { ar: 'Arabic', en: 'English', auto: 'the source language' };
  const r = await client.beta.messages.create({
    model: 'claude-opus-5-5', max_tokens: 2000, output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: 'You translate short news alerts and user messages for a Lebanese Shia community desktop widget. Translate faithfully and naturally, in the style of a news ticker when the text is news. Keep names of people, places and religious terms accurate (e.g. Sayyed, Imam, Hezbollah, Islamic Resistance). Reply with the translation only, no quotes and no notes.',
    messages: [{ role: 'user', content: `Translate from ${N[sl] || sl} to ${N[tl] || tl}:\n\n${q}` }]
  });
  if (r.stop_reason === 'refusal') return '';
  return r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}
async function trans(text, sl, tl) {
  const q = String(text || '').trim(); if (!q) return '';
  try { const o = await claudeTr(q, sl, tl); if (o) return o; } catch (e) { console.log('claude', e.message); }
  const E = encodeURIComponent(q);
  const tries = [
    [`https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${E}`, (j) => (j[0] || []).map((x) => x[0]).join('')],
    [`https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=${sl}&tl=${tl}&q=${E}`, (j) => (Array.isArray(j[0]) ? j[0][0] : j[0]) || ''],
    [`https://api.mymemory.translated.net/get?q=${E}&langpair=${sl === 'auto' ? 'en' : sl}|${tl}`, (j) => (j.responseStatus == 200 && j.responseData && j.responseData.translatedText) || '']
  ];
  for (const [u, pick] of tries) {
    try { const r = await fetch(u, { signal: AbortSignal.timeout(12000) }); const o = String(pick(await r.json()) || '').trim(); if (o) return o; } catch {}
  }
  return null;
}

// ---------- ntfy ----------
async function ntfyPoll(topic, since = '12h') {
  const r = await fetch(`https://ntfy.sh/${topic}/json?poll=1&since=${since}`);
  return (await r.text()).split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((m) => m && m.event === 'message');
}

// ---------- عاجل اليوم (من القناة نفسها، فبيبيّن اللي انبعت من الكمبيوتر كمان) ----------
let histOpen = false;
async function loadHist() {
  try {
    if (!verifyKey) verifyKey = await crypto.subtle.importKey('spki', unb64(PUBLIC_B64), { name: 'Ed25519' }, false, ['verify']);
    const today = new Date().toDateString(), out = [], dels = [];
    for (const m of await ntfyPoll(TOPIC)) {
      try {
        const e = JSON.parse(m.message);
        if (!(await crypto.subtle.verify({ name: 'Ed25519' }, verifyKey, unb64(e.sig), enc.encode(e.payload)))) continue;
        const p = JSON.parse(e.payload);
        if (p.type === 'urgent' && new Date(p.at).toDateString() === today) out.push(p);
        else if (p.type === 'delete') dels.push(p); // رسالة انحذفت من عند الكل
      } catch {}
    }
    out.reverse();
    for (const x of out) x.del = dels.some((d) => (d.delId && d.delId === x.id) || (d.delAt && d.delAt === x.at));
    const live = out.filter((x) => !x.del).length;
    const shown = histOpen ? out : out.slice(0, 3);
    $('hist').innerHTML = out.length ? '<div class="h-title">عاجل اليوم (' + AR(live) + ')</div>' + shown.map((x) => '<div class="h' + (x.del ? ' del' : '') + '"><time>' + hm(x.at) + '</time>' + (x.country ? '<span class="c">' + esc(x.country) + '</span>' : '') + '<span class="tx">' + esc(x.text) + '</span>' + (x.del ? '<span class="gone">محذوفة</span>' : '') + '</div>').join('') + (out.length > 3 ? `<button class="more" id="histMore">${histOpen ? 'أقل' : 'كل عاجل اليوم'}</button>` : '') : '';
    const mb = $('histMore'); if (mb) mb.onclick = () => { histOpen = !histOpen; loadHist(); };
  } catch {}
}

// ---------- الوارد ----------
async function openFeedback(txt) {
  const e = JSON.parse(txt);
  const raw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, fbKey, unb64(e.k));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const data = new Uint8Array([...unb64(e.d), ...unb64(e.t)]); // WebCrypto: النص المشفّر + الختم مع بعض
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(e.iv) }, key, data)));
}
const isArabic = (t) => (t.match(/[؀-ۿ]/g) || []).length > t.replace(/\s/g, '').length * 0.3;
let lastAck = 0;
async function pollInbox() {
  if (!fbKey) return showInbox(ls.get('inbox', []));
  const inbox = ls.get('inbox', []), have = new Set(inbox.map((m) => m.id));
  let added = 0;
  try {
    for (const m of await ntfyPoll(FB_TOPIC)) {
      let f; try { f = await openFeedback(m.message); } catch { continue; }
      if (!f.id || have.has(f.id)) continue;
      f.text = String(f.text || '').slice(0, 1000);
      if (!isArabic(f.text)) f.textAr = await trans(f.text, 'auto', 'ar');
      inbox.unshift({ ...f, read: false }); have.add(f.id); added++;
    }
  } catch {}
  if (added) ls.set('inbox', inbox.slice(0, 1000));
  const recent = inbox.filter((m) => Date.now() - new Date(m.at) < 7 * 864e5).map((m) => m.id);
  if (recent.length && (added || Date.now() - lastAck > 3 * 36e5)) { try { await fetch(`https://ntfy.sh/${ACK_TOPIC}`, { method: 'POST', body: recent.join(',') }); lastAck = Date.now(); } catch {} }
  showInbox(inbox);
}
const KIND = { suggestion: 'اقتراح', note: 'ملاحظة', complaint: 'شكوى' };
function showInbox(b) {
  const unread = b.filter((m) => !m.read).length;
  $('unread').hidden = !unread; $('unread').textContent = AR(unread);
  $('inboxCount').textContent = !fbKey ? 'ما في مفتاح الوارد' : b.length ? AR(b.length) + ' رسالة' : 'ما في رسائل لهلق';
  $('inbox').innerHTML = b.map((m) => '<div class="msg' + (m.read ? '' : ' new') + '" data-id="' + esc(m.id) + '"><div class="top"><span class="k ' + esc(m.kind) + '">' + (KIND[m.kind] || esc(m.kind)) + '</span><span>' + AR(new Date(m.at).toLocaleDateString('en-GB')) + ' — ' + hm(m.at) + ' · ' + (m.lang === 'en' ? 'مستخدم إنكليزي' : 'مستخدم عربي') + ' · v' + esc(m.v) + '</span></div><div class="txt" dir="auto">' + esc(m.text) + '</div>' + (m.textAr ? '<div class="ar">الترجمة: ' + esc(m.textAr) + '</div>' : '') + '</div>').join('');
}
function markRead(id) { const b = ls.get('inbox', []); b.forEach((m) => { if (!id || m.id === id) m.read = true; }); ls.set('inbox', b); showInbox(b); }

// ---------- عدد الأجهزة ----------
async function pollUsers() {
  const users = ls.get('users', {}), gone = ls.get('gone', {});
  try {
    for (const m of await ntfyPoll(HB_TOPIC)) {
      try {
        const h = JSON.parse(m.message);
        if (/^[a-f0-9]{16}$/.test(h.o || '') && h.o !== h.u) { gone[h.o] = h.u; delete users[h.o]; }
        if (/^[a-f0-9]{16}$/.test(h.u) && !gone[h.u]) { const t = m.time * 1000; if (!users[h.u] || users[h.u].seen < t) users[h.u] = { seen: t, v: h.v, l: h.l, p: h.p === 'android' ? 'android' : 'desktop' }; }
      } catch {}
    }
  } catch {}
  ls.set('users', users); ls.set('gone', gone);
  const list = Object.values(users), now = Date.now();
  const isOn = (u) => now - u.seen < 15 * 60 * 1000, isAnd = (u) => u.p === 'android'; // بلا p = كمبيوتر (نسخ الكمبيوتر ما بتبعت p)
  const online = list.filter(isOn), today = list.filter((u) => now - u.seen < 864e5).length;
  const and = list.filter(isAnd).length, andOn = online.filter(isAnd).length;
  $('stats').innerHTML = '<span class="dot"></span>' + AR(online.length) + ' أونلاين · ' + AR(list.length) + ' جهاز'
    + '<small class="plat">كمبيوتر ' + AR(list.length - and) + ' · أندرويد ' + AR(and) + '</small>';
  $('stats').title = 'أونلاين: كمبيوتر ' + (online.length - andOn) + ' · أندرويد ' + andOn + ' · اليوم: ' + today;
}

// ---------- أيقونة التطبيق (نفس أيقونات الويدجت) ----------
const ICONS = ['ya-ali-indigo', 'ya-ali-azure', 'zahra-gold', 'zahra-violet', 'ruqayya-crimson', 'abbas-royal-gold', 'aba-abdillah-crimson', 'hussain-script-ring', 'hussain-classic'];
function renderIcons() {
  const cur = ls.get('icon', 'ya-ali-indigo');
  $('touchIcon').href = 'icons/' + cur + '.png'; // لـ «إضافة إلى الشاشة الرئيسية» من Safari كمان
  document.querySelectorAll('[data-icons]').forEach((box) => {
    box.innerHTML = ICONS.map((i) => `<button data-icon="${i}" class="${i === cur ? 'on' : ''}"><img src="icons/${i}.png" alt=""></button>`).join('');
  });
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-icon]'); if (b) { ls.set('icon', b.dataset.icon); renderIcons(); } });
// ملف تعريف (Profile): بيحط أيقونة «Widget Sender» عالشاشة الرئيسية من الإعدادات
async function installProfile() {
  const icon = ls.get('icon', 'ya-ali-indigo');
  const png = b64(await (await fetch('icons/' + icon + '.png')).arrayBuffer());
  const u = () => crypto.randomUUID().toUpperCase();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>PayloadContent</key><array><dict>
<key>PayloadType</key><string>com.apple.webClip.managed</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>lb.alishoaib.widgetsender.webclip</string><key>PayloadUUID</key><string>${u()}</string>
<key>PayloadDisplayName</key><string>Widget Sender</string><key>Label</key><string>Widget Sender</string>
<key>URL</key><string>${new URL('./', location.href).href}</string>
<key>FullScreen</key><true/><key>IgnoreManifestScope</key><true/><key>IsRemovable</key><true/><key>Precomposed</key><true/>
<key>Icon</key><data>${png}</data>
</dict></array>
<key>PayloadType</key><string>Configuration</string><key>PayloadVersion</key><integer>1</integer>
<key>PayloadIdentifier</key><string>lb.alishoaib.widgetsender</string><key>PayloadUUID</key><string>${u()}</string>
<key>PayloadDisplayName</key><string>Widget Sender</string><key>PayloadOrganization</key><string>Ali Shoaib</string>
<key>PayloadDescription</key><string>بيحط أيقونة Widget Sender على الشاشة الرئيسية. تنفيذ: علي شعيب</string>
</dict></plist>`;
  const url = URL.createObjectURL(new Blob([xml], { type: 'application/x-apple-aspen-config' }));
  const a = document.createElement('a'); a.href = url; a.download = 'Widget-Sender.mobileconfig'; document.body.appendChild(a); a.click(); a.remove();
  alert('بعدها: الإعدادات ← «تم تنزيل ملف التعريف» (تحت اسمك) ← تثبيت.\nإذا نزل كملف: افتح تطبيق «الملفات» ← التنزيلات وكبوس عليه.');
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-install]')) installProfile(); });

// ---------- الواجهة ----------
let kind = 'urgent';
function setTab(t) {
  document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('on', x.dataset.t === t));
  for (const s of ['send', 'inbox', 'set']) $('t-' + s).hidden = s !== t;
  if (t === 'inbox') pollInbox();
}
function refreshSettings() {
  $('kSign').className = 'pill ' + (signKey ? 'yes' : 'no'); $('kSign').textContent = signKey ? '✓ مفتاح الإرسال' : '✗ مفتاح الإرسال';
  $('kFb').className = 'pill ' + (fbKey ? 'yes' : 'no'); $('kFb').textContent = fbKey ? '✓ مفتاح الوارد' : '✗ مفتاح الوارد';
  $('ghState').textContent = ls.get('ghTok', '') ? '✓ محفوظ' : 'ما في';
  $('scOn').checked = !!ls.get('sc', false);
  $('ckState').textContent = ls.get('ckey', '') ? '✓ محفوظ' : 'ما في';
}
function showApp() {
  const ready = !!signKey;
  $('setup').hidden = ready; $('tabs').hidden = !ready;
  if (ready) setTab('send'); else for (const s of ['send', 'inbox', 'set']) $('t-' + s).hidden = true;
  refreshSettings();
}
async function onKeyFiles(input, msgEl) {
  const got = await importKeyFiles([...input.files]);
  input.value = '';
  if (msgEl) msgEl.textContent = got.length ? '✓ انحفظ: ' + got.join(' و') : 'ما لقيت مفتاح بهالملفات — اختار private-key.pem و feedback-private.pem';
  showApp(); pollInbox();
}

$('keyFiles').onchange = (e) => onKeyFiles(e.target, $('setupMsg'));
$('keyFiles2').onchange = (e) => onKeyFiles(e.target, null);
$('kDel').onclick = async () => { if (!confirm('أكيد بدك تمسح المفاتيح من هالتلفون؟')) return; await kvSet('sign', null); await kvSet('fb', null); signKey = fbKey = null; showApp(); };
$('ghSave').onclick = () => { const v = $('ghTok').value.trim(); if (v) ls.set('ghTok', v); $('ghTok').value = ''; refreshSettings(); };
$('ghDel').onclick = () => { ls.set('ghTok', ''); refreshSettings(); };
$('scTest').onclick = () => { // تجربة على قناة عشوائية فاضية: ما بتوصل لحدا
  const id = 'test' + newId(); startShortcut({ topic: 'lsw-test-' + crypto.randomUUID().replace(/-/g, '').slice(0, 20), env: id, id, test: true });
};
$('scOn').onchange = () => ls.set('sc', $('scOn').checked);
$('scCopy').onclick = async () => { try { await navigator.clipboard.writeText(SC_NAME); $('scCopy').textContent = '✓ انتسخ'; } catch {} };
$('ckSave').onclick = () => { const v = $('ckey').value.trim(); if (v) ls.set('ckey', v); $('ckey').value = ''; refreshSettings(); };
$('ckDel').onclick = () => { ls.set('ckey', ''); refreshSettings(); };
document.querySelectorAll('#tabs button').forEach((b) => b.onclick = () => setTab(b.dataset.t));
document.querySelectorAll('.kinds button').forEach((b) => b.onclick = () => {
  kind = b.dataset.k;
  document.querySelectorAll('.kinds button').forEach((x) => x.classList.toggle('on', x === b));
  $('sign').textContent = 'العاجل يظهر بلا توقيع'; $('sign').hidden = kind !== 'urgent'; $('signRow').hidden = kind === 'urgent';
  $('countryRow').style.visibility = kind === 'urgent' ? 'visible' : 'hidden';
});
$('inbox').addEventListener('click', (e) => { const m = e.target.closest('.msg.new'); if (m) markRead(m.dataset.id); });
$('readAll').onclick = () => markRead('');

// التوقيع على التعزية والتبريك: اختياري، والاختيار بينحفظ
$('withSign').checked = localStorage.getItem('withSign') !== '0';
$('withSign').onchange = () => localStorage.setItem('withSign', $('withSign').checked ? '1' : '0');
async function go(type) {
  if (type === 'clear' && !confirm('توقف الرسالة الظاهرة هلق عند كل الناس؟')) return;
  if (type === 'purge' && !confirm('تحذف أرشيف الأخبار والتعازي والتبريكات من تطبيقات كل المستخدمين؟ ما فيك ترجّعه.')) return;
  $('send').disabled = $('clear').disabled = $('purge').disabled = true;
  $('status').className = ''; $('status').textContent = 'عم يبعت…';
  const r = await send(type);
  if (r.shortcut) return; // watchShortcut بيكمّل: بيتأكد وبيفتح الأزرار
  $('send').disabled = $('clear').disabled = $('purge').disabled = false;
  const parts = [];
  if (r.ntfy) parts.push(type === 'clear' ? 'وقفت عند الكل' : type === 'purge' ? 'انحذف الأرشيف عند التطبيقات المفتوحة، والباقي أول ما يفتحوا' : 'وصلت فوراً للويدجتات المفتوحة');
  if (r.github) parts.push((type === 'purge' ? 'ntfy ما مشي، فبعتّها عبر GitHub: الأرشيف بينحذف عند الكل خلال دقائق' : type === 'clear' ? 'ntfy ما مشي، فبعتّها عبر GitHub: بتوقف عند الكل خلال دقيقتين' : 'ntfy ما مشي، فبعتّها عبر GitHub: بتطلع عند الكل خلال دقيقتين'));
  if (r.github) r.errors = [];
  $('status').textContent = '';
  if (parts.length) { $('status').className = 'ok'; $('status').textContent = (type === 'clear' ? 'انوقفت الرسالة — ' : type === 'purge' ? 'انحذف الأرشيف — ' : '✓ ') + parts.join('، '); if (type !== 'clear' && type !== 'purge') clearCompose(); setTimeout(loadHist, 1500); }
  if (r.errors && r.errors.length) { $('status').className = parts.length ? 'ok' : 'err'; $('status').textContent += (parts.length ? ' — ' : '') + 'مشكلة: ' + r.errors.join(' | ') + (r.queued ? ' — حفظتها، ورح ترجع تنبعت لحالها أول ما يرجع الاتصال (خلّي الصفحة مفتوحة)' : ''); }
}
let trTimer = null, enEdited = false;
function clearCompose() { $('text').value = ''; $('textEn').value = ''; enEdited = false; enFor = ''; }
let enFor = ''; // النص العربي يلي ترجمته بالخانة هلّق؛ إذا غير النص الحالي، الترجمة ناقصة أو قديمة
$('textEn').addEventListener('input', () => { enEdited = !!$('textEn').value.trim(); });
$('text').addEventListener('input', () => {
  clearTimeout(trTimer); if (enEdited) return;
  trTimer = setTimeout(translateNow, 700);
});
async function translateNow() {
  clearTimeout(trTimer);
  const t = $('text').value.trim();
  if (!t) { $('textEn').value = ''; enFor = ''; $('trState').textContent = ''; return; }
  $('trState').textContent = 'عم يترجم…';
  let en = null; try { en = await trans(t, 'ar', 'en'); } catch {}
  if ($('text').value.trim() !== t) return; // النص تغيّر وهو عم يترجم: في ترجمة جديدة جاية
  $('trState').innerHTML = en || enEdited ? '' : 'ما زبطت — <a href="#" id="trRetry">جرّب كمان</a>';
  const rt = $('trRetry'); if (rt) rt.onclick = (ev) => { ev.preventDefault(); enEdited = false; translateNow(); };
  if (en && !enEdited) { $('textEn').value = en; enFor = t; }
}
// قبل الإرسال: معاينة الرسالة كما ستظهر على الويدجت، ثم تأكيد
$('send').onclick = async () => {
  const text = $('text').value.trim();
  if (!text) { $('status').className = 'err'; $('status').textContent = 'اكتب نص الرسالة أولاً.'; $('text').focus(); return; }
  // ما منبعت قبل ما توصل ترجمة النص الحالي (كان الخبر يطلع بالعربي عند مستخدم الإنكليزي)
  if (!enEdited && (enFor !== text || !$('textEn').value.trim())) {
    const label = $('send').textContent;
    $('send').disabled = true; $('send').textContent = 'عم يترجم…'; if (enFor !== text) $('textEn').value = '';
    await translateNow();
    $('send').disabled = false; $('send').textContent = label;
    if ($('text').value.trim() !== text) { $('status').className = 'err'; $('status').textContent = 'النص تغيّر وهو عم يترجم. كبوس إرسال مرة تانية.'; return; }
    if (!$('textEn').value.trim() && !confirm('ما زبطت الترجمة. إذا كمّلت، مستخدمي الإنكليزي رح يشوفوا الخبر بالعربي. بدّك تكمّل؟')) return;
  }
  const [cAr, cEn] = (kind === 'urgent' ? $('country').value : '').split('|');
  const ok = await window.LSWPreview.open({ type: kind, text, textEn: $('textEn').value.trim(), country: cAr || '', countryEn: cEn || '', secs: +$('secs').value, noSign: kind !== 'urgent' && !$('withSign').checked });
  if (ok) go(kind);
};
$('clear').onclick = () => go('clear');
$('purge').onclick = () => go('purge');

(async function init() {
  if (!crypto.subtle || !window.indexedDB) { $('setup').hidden = false; $('setup').innerHTML = '<h2>هالمتصفح ما بيدعم التشفير</h2><p>افتح الرابط من Safari (iOS 17 وطالع).</p>'; return; }
  signKey = await kvGet('sign'); fbKey = await kvGet('fb');
  renderIcons(); showApp(); showInbox(ls.get('inbox', []));
  pollUsers(); loadHist(); pollInbox(); watchShortcut();
  setInterval(pollUsers, 60 * 1000); setInterval(pollInbox, 60 * 1000); setInterval(loadHist, 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { pollUsers(); loadHist(); pollInbox(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
