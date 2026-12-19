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
// كل رسالة بتروح عبر ntfy و GitHub (broadcast.json) بنفس الوقت. ntfy.sh بيرفض الإرسال من صفحات الويب (403)، فـ GitHub هو اللي بيمشي فعلياً:
// ويدجت الكمبيوتر بيشوفه خلال دقيقتين، وإذا خطوة «Instant relay» موجودة بالمستودع بتنقله عالقناة الفورية لحالها.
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
// سكريبت Google (google-relay.gs) بينقل الرسالة لـ ntfy خلال ثواني. الرابط بينحفظ عالتلفون بس
const GS_OK = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
async function googleSend(body, ms = 60000) { // أوقات ntfy بيتأخّر بالرد على Google، فمنعطيه وقت بلا ما نوقّف الشاشة
  const url = ls.get('gsUrl', ''); if (!url) return { ok: false, err: '' };
  try {
    const r = await fetch(url, { method: 'POST', body, signal: AbortSignal.timeout(ms) }); // text/plain: بلا preflight
    const j = await r.json(); return j.ok ? { ok: true } : { ok: false, err: 'Google: ' + (j.err || 'ما زبط') };
  } catch (e) { return { ok: false, err: 'Google: ' + (e.name === 'SyntaxError' ? 'الرابط ما بيرد صح' : e.name === 'TimeoutError' || e.name === 'AbortError' ? 'تأخّر كتير' : e.message) }; }
}
async function publish(msg) {
  const payload = JSON.stringify(msg);
  const sig = b64(await crypto.subtle.sign({ name: 'Ed25519' }, signKey, enc.encode(payload)));
  const env = JSON.stringify({ payload, sig });
  // كلهم سوا: ntfy دغري (هلّق بيرفض صفحات الويب)، وسكريبت Google، و GitHub بالمفتاح. نفس الرقم (id)، فما بتطلع مرتين
  // أول وحدة بتوصّل فوراً بتكفّي. إذا GitHub خلّص وبعده Google عم يتأخّر، منكمّل بعد ٦ ثواني بلا ما ننطره
  const tn = ntfySend(env), tgs = googleSend(env), tg = githubPut(env, msg.type);
  const win = (p, r, hold) => p.then(async (x) => { if (!x.ok) throw x; if (hold) await sleep(hold); return r; });
  const first = await Promise.any([win(tn, 'n'), win(tgs, 'n'), win(tg, 'g', ls.get('gsUrl', '') ? 6000 : 0)]).catch(() => '');
  const n = { ok: first === 'n' }, g = n.ok ? { ok: false } : await tg, gs = first ? { err: '' } : await tgs;
  const result = { id: msg.id, ntfy: n.ok, github: g.ok, errors: n.ok || g.ok ? [] : [gs.err, g.err].filter(Boolean), queued: false };
  if (n.ok) return result;
  if (!g.ok && (!g.noRetry || ls.get('gsUrl', '')) && msg.type !== 'clear') { queuePending(env, msg); result.queued = true; }
  return result;
}
function queuePending(env, msg) {
  const q = ls.get('pending', []).filter((p) => p.id !== msg.id);
  q.push({ id: msg.id, type: msg.type, env, at: Date.now() }); ls.set('pending', q);
}
let flushing = false;
async function flushPending() {
  if (flushing) return; flushing = true;
  try {
    let q = ls.get('pending', []).filter((p) => Date.now() - p.at < 30 * 60e3);
    for (const p of [...q]) { const [a, b] = await Promise.all([googleSend(p.env, 15000), githubPut(p.env, p.type || 'urgent')]); if (a.ok || b.ok) { q = q.filter((x) => x.id !== p.id); if ($('status')) { $('status').className = 'ok'; $('status').textContent = '✓ الرسالة يلي ما كانت وصلت انبعتت هلق'; } } else break; }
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
    $('histCount').textContent = live ? AR(live) : '';
    $('hist').innerHTML = out.length ? shown.map((x) => '<div class="h' + (x.del ? ' del' : '') + '"><time>' + hm(x.at) + '</time><span class="x">' + (x.country ? '<span class="c">' + esc(x.country) + '</span> ' : '') + '<span class="tx">' + esc(x.text) + '</span></span>' + (x.del ? '<span class="gone">انحذفت</span>' : '') + '</div>').join('') + (out.length > 3 ? `<button class="more" id="histMore">${histOpen ? 'أقل' : 'كل عاجل اليوم'}</button>` : '') : '<div class="empty">ما في عاجل اليوم.</div>';
    const mb = $('histMore'); if (mb) mb.onclick = () => { histOpen = !histOpen; loadHist(); };
  } catch { if ($('hist').textContent.includes('عم يحمّل')) $('hist').innerHTML = '<div class="empty">ما قدرت حمّل الرسائل. شوف الإنترنت.</div>'; }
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
  // بلا p = كمبيوتر (نسخ الكمبيوتر ما بتبعت p)
  const cnt = (l) => ({ online: l.filter((u) => now - u.seen < 15 * 60e3).length, today: l.filter((u) => now - u.seen < 864e5).length, total: l.length });
  const all = cnt(list), row = (name, c, cls) => `<tr class="${cls || ''}"><td>${name}</td><td>${AR(c.online)}</td><td>${AR(c.today)}</td><td>${AR(c.total)}</td></tr>`;
  $('stats').innerHTML = '<span class="dot"></span>' + AR(all.online) + ' أونلاين · ' + AR(all.total) + ' جهاز';
  $('statsBox').innerHTML = '<table><tr><th></th><th>أونلاين</th><th>اليوم</th><th>الأجهزة</th></tr>' + row('كمبيوتر', cnt(list.filter((u) => u.p !== 'android'))) + row('أندرويد', cnt(list.filter((u) => u.p === 'android'))) + row('الكل', all, 'all') + '</table><div class="note">أونلاين: آخر ١٥ دقيقة · اليوم: آخر ٢٤ ساعة · الأجهزة: كل جهاز شافه هالتلفون</div>';
}
$('stats').onclick = (e) => { e.stopPropagation(); $('statsBox').hidden = !$('statsBox').hidden; };
document.addEventListener('click', (e) => { if (!e.target.closest('#statsBox')) $('statsBox').hidden = true; });

// ---------- أيقونة التطبيق (نفس أيقونات الويدجت) ----------
const ICONS = ['ya-ali-indigo', 'ya-ali-azure', 'zahra-gold', 'zahra-violet', 'ruqayya-crimson', 'abbas-royal-gold', 'aba-abdillah-crimson', 'hussain-script-ring', 'hussain-classic'];
function renderIcons() {
  const cur = ls.get('icon', 'ya-ali-indigo');
  $('brandIcon').src = $('touchIcon').href = 'icons/' + cur + '.png'; // لـ «إضافة إلى الشاشة الرئيسية» من Safari كمان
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
  $('needKey').hidden = !!(ls.get('ghTok', '') || ls.get('gsUrl', ''));
  $('gsState').textContent = ls.get('gsUrl', '') ? '✓ محفوظ' : 'ما في';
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
$('ghSave').onclick = () => { const v = $('ghTok').value.trim(); if (!v) return; ls.set('ghTok', v); $('ghTok').value = ''; refreshSettings(); checkKey(); };
$('ghCheck').onclick = () => checkKey();
$('gsSave').onclick = () => {
  const v = $('gsUrl').value.trim(), st = $('gsMsg'); if (!v) return;
  if (!GS_OK.test(v)) { st.className = 'err'; st.textContent = 'هيدا مش الرابط الصحيح. لازم يبلّش بـ script.google.com ويخلص بـ /exec'; return; }
  ls.set('gsUrl', v); $('gsUrl').value = ''; refreshSettings(); checkGoogle();
};
$('gsDel').onclick = () => { ls.set('gsUrl', ''); $('gsMsg').textContent = ''; refreshSettings(); };
$('gsCheck').onclick = () => checkGoogle();
// تجربة على قناة عشوائية فاضية: ما بتوصل لحدا. ما منقول «شغّال» إلا إذا شفنا الرسالة عالقناة
async function checkGoogle() {
  const st = $('gsMsg'), say = (c, t) => { st.className = c; st.textContent = t; };
  if (!ls.get('gsUrl', '')) return say('err', 'ما في رابط محفوظ.');
  say('', 'عم نجرّب على قناة فاضية…');
  const id = 'test' + newId(), topic = 'lsw-test-' + crypto.randomUUID().replace(/-/g, '').slice(0, 20), t0 = Date.now();
  const r = await googleSend(JSON.stringify({ test: topic, message: id }));
  if (!r.ok) return say('err', 'ما زبطت (' + r.err + '). ' + (r.err.includes('تأخّر') ? 'ntfy بطيء على Google هلّق، جرّب كمان بعد شوي. رسائلك بتوصل عبر GitHub.' : r.err.includes('ntfy') ? 'جرّب كمان بعد شوي.' : 'تأكد إنو Who has access: Anyone.'));
  const secs = Math.max(1, Math.round((Date.now() - t0) / 1000));
  for (let i = 0; i < 6; i++) {
    try { if ((await ntfyPoll(topic)).some((m) => m.message === id)) return say('ok', '✓ شغّال، وأخد ' + (secs === 1 ? 'ثانية.' : secs === 2 ? 'ثانيتين.' : AR(secs) + (secs > 10 ? ' ثانية.' : ' ثواني.'))); } catch {}
    await sleep(1000);
  }
  say('err', 'السكريبت قال إنو بعت، بس الرسالة ما بيّنت عالقناة. جرّب كمان.');
}
$('goKey').onclick = () => { setTab('set'); scrollTo(0, 0); };
// فحص المفتاح بلا ما يتغيّر شي: منطلب كتابة نفس الملف بـ sha غلط. 409 = إله صلاحية كتابة، 403/404 = ما إله
async function checkKey() {
  const st = $('ghMsg'), tok = ls.get('ghTok', ''), say = (c, t) => { st.className = c; st.textContent = t; };
  if (!tok) return say('err', 'ما في مفتاح محفوظ.');
  say('', 'عم نفحص المفتاح…');
  const H = { Authorization: 'Bearer ' + tok, Accept: 'application/vnd.github+json' }, url = `https://api.github.com/repos/${REPO}/contents/broadcast.json`;
  try {
    const g = await fetch(url, { headers: H, cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (g.status === 401) return say('err', 'المفتاح غلط أو خلصت مدته.');
    if (!g.ok) return say('err', 'المفتاح ما بيوصل للمستودع lebanese-shia-widget (' + g.status + ').');
    const p = await fetch(url, { method: 'PUT', headers: H, signal: AbortSignal.timeout(15000), body: JSON.stringify({ message: 'key check', content: (await g.json()).content.replace(/\s/g, ''), sha: '0'.repeat(40) }) });
    if (p.status === 409 || p.ok) return say('ok', '✓ المفتاح شغّال، وفيك تبعت.');
    say('err', p.status === 403 || p.status === 404 ? 'المفتاح بيقرا بس. لازم Contents تكون Read and write، وعلى مستودع lebanese-shia-widget.' : 'ما قدرت إتأكد (GitHub ' + p.status + ').');
  } catch { say('err', 'ما قدرت أوصل لـ GitHub. شوف الإنترنت وجرّب كمان.'); }
}
$('ghDel').onclick = () => { ls.set('ghTok', ''); $('ghMsg').textContent = ''; refreshSettings(); };
$('ckSave').onclick = () => { const v = $('ckey').value.trim(); if (v) ls.set('ckey', v); $('ckey').value = ''; refreshSettings(); };
$('ckDel').onclick = () => { ls.set('ckey', ''); refreshSettings(); };
document.querySelectorAll('#tabs button').forEach((b) => b.onclick = () => setTab(b.dataset.t));
document.querySelectorAll('.kinds button').forEach((b) => b.onclick = () => {
  kind = b.dataset.k;
  document.querySelectorAll('.kinds button').forEach((x) => x.classList.toggle('on', x === b));
  $('compose').dataset.kind = kind; $('signBox').hidden = kind === 'urgent'; $('countryRow').hidden = kind !== 'urgent'; // العاجل بلا توقيع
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
  watchNo++; $('status').className = ''; $('status').textContent = 'عم يبعت…';
  const r = await send(type);
  $('send').disabled = $('clear').disabled = $('purge').disabled = false;
  const st = $('status'), bare = type === 'clear' || type === 'purge';
  const head = type === 'clear' ? 'انبعت طلب الإيقاف' : type === 'purge' ? 'انبعت طلب حذف الأرشيف' : 'انبعتت الرسالة';
  if (r.ntfy || r.github) {
    if (!bare) clearCompose();
    st.className = 'ok'; st.textContent = '✓ ' + head + (r.ntfy ? '، ووصلت فوراً.' : ' عبر GitHub. عم نشوف إذا وصلت عالقناة الفورية…');
    setTimeout(loadHist, 1500); if (!r.ntfy) watchInstant(r.id, head);
  } else { st.className = 'err'; st.textContent = 'مشكلة: ' + r.errors.join(' | ') + (r.queued ? '. حفظتها، ورح ترجع تنبعت لحالها أول ما يرجع الاتصال (خلّي الصفحة مفتوحة).' : ''); }
}
// بعد GitHub: منقرا القناة الفورية، وإذا وصلت الرسالة عليها منقول هيك. ما منقول «فوراً» إلا إذا شفناها.
let watchNo = 0;
async function watchInstant(id, head) {
  const no = ++watchNo, t0 = Date.now(), st = $('status');
  while (Date.now() - t0 < 75000) {
    await sleep(4000); if (no !== watchNo) return;
    let hit = false; try { hit = (await ntfyPoll(TOPIC, '10m')).some((m) => String(m.message).includes(id)); } catch {}
    if (no !== watchNo) return;
    if (hit) { st.textContent = '✓ ' + head + '، ووصلت عالقناة الفورية.'; loadHist(); return; }
  }
  st.textContent = '✓ ' + head + ' عبر GitHub. الكمبيوتر بيستلمها خلال دقيقتين، والأندرويد ربع ساعة أو أكتر.';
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
  pollUsers(); loadHist(); pollInbox(); localStorage.removeItem('sc'); localStorage.removeItem('scWait');
  setInterval(pollUsers, 60 * 1000); setInterval(pollInbox, 60 * 1000); setInterval(loadHist, 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { pollUsers(); loadHist(); pollInbox(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
