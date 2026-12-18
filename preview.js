// معاينة الرسالة قبل الإرسال — نفس شكل رسالة الويدجت (الألوان، الخط، الحجم، الحركة).
// ملف واحد مشترك بين المرسل على الكمبيوتر (source/preview.js) وعلى الآيفون (phone/preview.js): أي تعديل لازم ينعمل بالنسختين.
// الاستعمال: const ok = await LSWPreview.open({ type, text, textEn, country, countryEn, secs, from, fromEn });
(function () {
  const BANNER_W = 640, BANNER_H = 66;
  const KIND = { urgent: ['عاجل', 'Urgent'], condolence: ['تعزية', 'Condolence'], congrats: ['تبريك', 'Congratulations'] };
  const AR = (n) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
  const secsText = (s) => s >= 86400 ? 'يوم' : s >= 3600 ? AR(s / 3600) + ' ساعة' : s >= 120 ? AR(Math.round(s / 60)) + ' دقائق' : s >= 60 ? 'دقيقة' : AR(s) + (s <= 10 ? ' ثوانٍ' : ' ثانية');

  const css = `
  .pv-back { position: fixed; inset: 0; z-index: 50; background: rgba(0,0,0,.72); display: flex; align-items: center; justify-content: center; padding: 16px; }
  .pv-card { width: min(720px, 100%); max-height: 100%; overflow-y: auto; background: #0e181a; border: 1px solid #23393a; border-radius: 16px; padding: 16px; color: #eef6f5; }
  .pv-card h2 { margin: 0 0 4px; font-size: 16px; color: #19d3c5; }
  .pv-sub { font-size: 12.5px; color: #8aa; margin-bottom: 12px; }
  .pv-lbl { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #9bb; margin: 12px 0 6px; }
  .pv-frame { position: relative; width: 100%; max-width: ${BANNER_W}px; margin: 0 auto; overflow: hidden; border-radius: 14px; background: #1a2628; }
  .pv-scale { position: absolute; top: 0; right: 0; width: ${BANNER_W}px; height: ${BANNER_H}px; transform-origin: top right; }
  .pv-meta { font-size: 12.5px; color: #9bb; margin-top: 12px; line-height: 1.7; }
  .pv-warn { margin-top: 10px; font-size: 13px; line-height: 1.6; padding: 8px 10px; border-radius: 10px; }
  .pv-warn.info { background: #11272a; color: #9fe; border: 1px solid #1f4448; }
  .pv-warn.bad { background: #2a1214; color: #ff9a92; border: 1px solid #5a2323; }
  .pv-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .pv-mini { background: none; border: 1px solid #23393a; color: #9bb; border-radius: 8px; padding: 4px 10px; font: inherit; font-size: 12px; cursor: pointer; }
  .pv-card select { background: #101b1d; color: #fff; border: 1px solid #23393a; border-radius: 8px; padding: 4px 6px; font: inherit; font-size: 12px; width: auto; }
  .pv-actions { display: flex; gap: 8px; margin-top: 14px; }
  .pv-ok { flex: 2; padding: 13px; border: 0; border-radius: 10px; background: #19d3c5; color: #04201d; font: inherit; font-weight: 700; font-size: 15px; cursor: pointer; }
  .pv-ok.urgent { background: #d0121f; color: #fff; }
  .pv-no { flex: 1; padding: 13px; border: 1px solid #23393a; border-radius: 10px; background: transparent; color: #cfe; font: inherit; font-size: 14px; cursor: pointer; }
  /* شكل رسالة الويدجت — منقول من lebanese shia widget/src/style.css */
  .pv .b-alert { position: absolute; inset: 0; border-radius: 14px; display: flex; align-items: center; gap: 12px; padding-inline: 14px 44px; overflow: hidden; color: #fff;
    font-family: 'Noto Kufi Arabic', 'Segoe UI', Tahoma, sans-serif; user-select: none; }
  .pv .alert-tag { flex: none; font-weight: 800; font-size: calc(var(--alert-fs, 18px) * .75); padding: 4px 12px; border-radius: 8px; white-space: nowrap;
    background: rgba(255,255,255,.18); transition: all 600ms cubic-bezier(.2,.8,.2,1); }
  .pv .alert-body { flex: 1; min-width: 0; overflow: hidden; display: flex; align-items: baseline; gap: 8px; opacity: 0; transform: translateX(-24px); transition: opacity 500ms ease 150ms, transform 500ms ease 150ms; }
  .pv .b-alert[dir=ltr]:not(.settled) .alert-body { transform: translateX(24px); }
  .pv .alert-text { white-space: nowrap; font-size: var(--alert-fs, 18px); font-weight: 700; display: inline-block; line-height: 1.3; }
  .pv .alert-sign { flex: none; font-size: calc(var(--alert-fs, 18px) * .7); opacity: .85; white-space: nowrap; }
  .pv .alert-src { font-size: .65em; font-weight: 400; opacity: .85; margin-inline-start: 4px; }
  .pv .alert-x { position: absolute; inset-inline-end: 12px; top: 50%; transform: translateY(-50%); opacity: .7; font-size: 18px; }
  .pv .b-alert.intro .alert-tag { position: absolute; right: 50%; transform: translateX(50%); font-size: 22px; padding: 6px 22px; max-width: calc(100% - 40px); overflow: hidden; text-overflow: ellipsis; }
  .pv .b-alert.intro .alert-tag.long { font-size: 17px; padding: 5px 18px; }
  .pv .b-alert.intro .alert-x { visibility: hidden; }
  .pv .b-alert.settled .alert-body { opacity: 1; transform: none; }
  .pv .alert-text.scroll { animation: pvScroll var(--dur, 12s) linear 1.2s infinite; }
  @keyframes pvScroll { 0%, 8% { transform: translateX(0); } 92%, 100% { transform: translateX(var(--dist)); } }
  .pv .b-alert.urgent { background: linear-gradient(90deg, #8f0b16, #d0121f); }
  .pv .b-alert.urgent .alert-tag { background: #fff; color: #c8101c; }
  .pv .b-alert.urgent.intro { animation: pvFlash 1.8s steps(1, end); }
  @keyframes pvFlash { 0% { background: #d0121f; } 12% { background: #fff; } 24% { background: #ff1f2d; } 36% { background: #6e0910; } 48% { background: #fff; } 60% { background: #ff1f2d; } 72%, 100% { background: #d0121f; } }
  .pv .b-alert.urgent.intro .alert-tag { animation: pvTag 1.8s steps(1, end); }
  @keyframes pvTag { 0%, 36%, 72%, 100% { background: #fff; color: #c8101c; } 12%, 48% { background: #c8101c; color: #fff; } }
  .pv .b-alert.condolence { background: radial-gradient(120% 120% at 100% 0%, rgba(120,0,0,.45), transparent 60%), #050505; color: #ff5c52; }
  .pv .b-alert.condolence .alert-tag { background: rgba(229,57,53,.22); color: #ff6b62; border: 1px solid rgba(229,57,53,.5); }
  .pv .b-alert.congrats { background: linear-gradient(120deg, #0e5a3a, #1c8a5a 60%, #2fb37a); color: #fff; }
  .pv .b-alert.congrats .alert-tag { background: rgba(255,255,255,.2); color: #eafff3; }
  .pv .b-alert.condolence.intro, .pv .b-alert.congrats.intro { animation: pvIn 600ms ease; }
  @keyframes pvIn { from { opacity: 0; } to { opacity: 1; } }`;

  // المصدر: النص بيوصل وبآخره «(المصدر)»؛ إذا في حقل source منشيله من النص ومنعرضه زغير حدّه
  const cut = (t, src) => { const e = src ? ' (' + src + ')' : ''; return e && String(t).endsWith(e) ? t.slice(0, -e.length) : t; };
  function banner(m, en, fs) {
    const k = KIND[m.type] || KIND.urgent;
    const place = m.type === 'urgent' ? (en ? (m.countryEn || m.country || '') : (m.country || '')) : '';
    const useEn = en && !!m.textEn;
    const box = document.createElement('div');
    box.className = 'b-alert ' + m.type + ' intro';
    box.dir = en ? 'ltr' : 'rtl';
    box.style.setProperty('--alert-fs', fs + 'px');
    const tag = document.createElement('span'); tag.className = 'alert-tag';
    tag.textContent = k[en ? 1 : 0] + (place ? ' | ' + place : '');
    tag.classList.toggle('long', tag.textContent.length > 14);
    const body = document.createElement('div'); body.className = 'alert-body';
    const t = document.createElement('span'); t.className = 'alert-text'; t.textContent = cut(useEn ? m.textEn : m.text, useEn ? m.sourceEn : m.source); t.dir = useEn ? 'ltr' : 'rtl'; body.dir = t.dir; // اتجاه المحل متل اتجاه النص: عربي بلا ترجمة بيبلّش من اليمين حتى بالواجهة الإنكليزية
    const s = document.createElement('span'); s.className = 'alert-sign';
    const src = useEn ? m.sourceEn : m.source;
    // جوّا النص نفسه، منشان يبيّن كمان لمّا الخبر طويل وبيمشي
    if (m.type === 'urgent' && src) { const c = document.createElement('span'); c.className = 'alert-src'; c.textContent = ' (' + src + ')'; t.append(c); }
    s.textContent = m.type === 'urgent' || m.noSign ? '' : '— ' + (en ? (m.fromEn || 'Ali Shoaib') : (m.from || 'علي شعيب'));
    const x = document.createElement('span'); x.className = 'alert-x'; x.textContent = '×';
    body.append(t, s); box.append(tag, body, x);
    return box;
  }

  // نفس حساب الويدجت (fitAlert): إذا النص أطول من محلّه بيمشي، والمدة = أكبر من ٨ ثواني أو المسافة ÷ ٣٠
  function settle(box) {
    box.classList.remove('intro'); box.classList.add('settled');
    const body = box.querySelector('.alert-body'), t = box.querySelector('.alert-text');
    t.classList.remove('scroll');
    const over = t.scrollWidth - body.clientWidth;
    if (over > 4) {
      const dur = Math.max(8, over / 30);
      t.style.setProperty('--dist', (t.dir === 'ltr' ? -1 : 1) * (over + 24) + 'px');
      t.style.setProperty('--dur', dur + 's');
      t.classList.add('scroll');
      return dur;
    }
    return 0;
  }

  let open = null;
  window.LSWPreview = {
    open(m) {
      if (open) open.close(false);
      if (!document.getElementById('pv-style')) { const st = document.createElement('style'); st.id = 'pv-style'; st.textContent = css; document.head.appendChild(st); }
      return new Promise((resolve) => {
        const back = document.createElement('div'); back.className = 'pv-back pv';
        const urgent = m.type === 'urgent';
        back.innerHTML = `<div class="pv-card" role="dialog" aria-modal="true">
          <h2>معاينة قبل الإرسال</h2>
          <div class="pv-sub">هكذا ستظهر الرسالة على شريط الويدجت عند المستخدمين. راجعها، ثم أكّد الإرسال.</div>
          <div class="pv-row" style="justify-content:space-between">
            <label style="font-size:12.5px;color:#9bb">حجم الخط عند المستخدم
              <select data-fs><option value="15">صغير</option><option value="18" selected>متوسط (الافتراضي)</option><option value="21">كبير</option><option value="24">كبير جداً</option></select>
            </label>
            <button class="pv-mini" data-replay>↻ إعادة العرض</button>
          </div>
          <div class="pv-lbl"><span>بالعربية</span></div><div class="pv-frame" data-ar></div>
          <div class="pv-lbl"><span>بالإنكليزية</span></div><div class="pv-frame" data-en></div>
          <div data-warns></div>
          <div class="pv-meta" data-meta></div>
          <div class="pv-actions"><button class="pv-ok${urgent ? ' urgent' : ''}" data-ok>تأكيد الإرسال</button><button class="pv-no" data-no>العودة للتعديل</button></div>
        </div>`;
        document.body.appendChild(back);
        const q = (s) => back.querySelector(s);
        let timers = [];
        const fit = () => {
          for (const f of back.querySelectorAll('.pv-frame')) {
            const sc = Math.min(1, f.clientWidth / BANNER_W);
            f.style.height = BANNER_H * sc + 'px';
            const inner = f.firstChild; if (inner) inner.style.transform = 'scale(' + sc + ')';
          }
        };
        const render = () => {
          timers.forEach(clearTimeout); timers = [];
          const fs = +q('[data-fs]').value;
          const durs = {};
          for (const [sel, en] of [['[data-ar]', false], ['[data-en]', true]]) {
            const f = q(sel); f.innerHTML = '';
            const wrap = document.createElement('div'); wrap.className = 'pv-scale';
            const b = banner(m, en, fs); wrap.appendChild(b); f.appendChild(wrap);
            timers.push(setTimeout(() => { durs[sel] = settle(b); if (Object.keys(durs).length === 2) warn(durs); }, urgent ? 2000 : 600));
          }
          fit();
        };
        // التنبيهات: الترجمة، طول النص، ومدة الظهور مقابل وقت القراءة
        const warn = (durs) => {
          const w = [], intro = urgent ? 2 : 0.6, secs = +m.secs || 10;
          if (m.source) w.push(['info', 'المصدر يظهر بخط صغير في نسخ الويدجت التي تدعمه، وبالحجم العادي في النسخ الأقدم.']);
          if (!m.textEn) w.push(['info', 'لا توجد ترجمة إنكليزية، فسيرى مستخدمو الإنكليزية النص العربي.']);
          const longest = Math.max(durs['[data-ar]'] || 0, m.textEn ? (durs['[data-en]'] || 0) : 0);
          if (longest) {
            const need = Math.ceil(intro + 1.2 + longest * 0.92);
            w.push(['info', 'النص أطول من الشريط، فسيتحرك ليُقرأ كاملاً، ويحتاج نحو ' + AR(need) + ' ثانية في كل مرة.']);
            if (need > secs) w.push(['bad', 'مدة الظهور (' + secsText(secs) + ') أقصر من الوقت اللازم لقراءة النص كاملاً (' + AR(need) + ' ثانية). اختر مدة أطول أو اختصر النص.']);
            if (longest > 30) w.push(['bad', 'النص طويل جداً على شريط واحد. يُفضَّل اختصاره.']);
          }
          q('[data-warns]').innerHTML = w.map(([c, t]) => `<div class="pv-warn ${c}"></div>`).join('');
          [...q('[data-warns]').children].forEach((el, i) => { el.textContent = w[i][1]; });
        };
        q('[data-meta]').textContent = 'مدة الظهور: ' + secsText(+m.secs || 10) + (urgent ? '، ' + (m.country ? 'البلد: ' + m.country : 'بلا بلد') + '، بلا توقيع' : (m.noSign ? '، بلا توقيع' : '، التوقيع: ' + (m.from || 'علي شعيب'))) + '. تصل إلى كل الأجهزة.';
        const close = (ok) => { timers.forEach(clearTimeout); removeEventListener('resize', fit); removeEventListener('keydown', key); back.remove(); open = null; resolve(ok); };
        const key = (e) => { if (e.key === 'Escape') close(false); };
        open = { close };
        q('[data-ok]').onclick = () => close(true);
        q('[data-no]').onclick = () => close(false);
        q('[data-replay]').onclick = render;
        q('[data-fs]').onchange = render;
        back.addEventListener('click', (e) => { if (e.target === back) close(false); });
        addEventListener('resize', fit); addEventListener('keydown', key);
        render();
        q('[data-ok]').focus();
      });
    },
  };
})();
