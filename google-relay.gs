// Widget Sender: بيستلم الرسالة من مرسل التلفون وبينقلها دغري عـ ntfy.
// ما في أسرار هون: الرسالة بتوصل موقّعة من التلفون، والويدجت بيتجاهل أي شي مش موقّع.
// التركيب: script.google.com ← New project ← الصق هالكود ← Deploy ← New deployment ← Web app
//   Execute as: Me   ·   Who has access: Anyone
var TOPIC = 'lsw-94c1d567f803809d3c2bb6f5';

function doPost(e) {
  try {
    var text = (e && e.postData && e.postData.contents) || '';
    if (!text || text.length > 8000) return out({ ok: false, err: 'size' });
    var d = JSON.parse(text);
    // تجربة من الإعدادات: قناة فاضية اسمها lsw-test-… بس
    if (d.test) {
      if (!/^lsw-test-[a-z0-9]{8,40}$/.test(d.test)) return out({ ok: false, err: 'test topic' });
      return out(send(d.test, String(d.message || '').slice(0, 100)));
    }
    var m = JSON.parse(d.payload);
    if (!d.sig || !m.id || !m.type) return out({ ok: false, err: 'format' });
    if (!(Math.abs(Date.now() - Date.parse(m.at)) < 35 * 60000)) return out({ ok: false, err: 'old' });
    return out(send(TOPIC, text));
  } catch (err) { return out({ ok: false, err: String(err && err.message || err).slice(0, 200) }); }
}

function doGet() { return out({ ok: true, name: 'Widget Sender relay' }); }

function send(topic, body) {
  var code = 0;
  for (var i = 0; i < 2; i++) {
    if (i) Utilities.sleep(1200);
    code = UrlFetchApp.fetch('https://ntfy.sh/' + topic, { method: 'post', contentType: 'text/plain; charset=utf-8', payload: body, muteHttpExceptions: true }).getResponseCode();
    if (code === 200) return { ok: true };
  }
  return { ok: false, err: 'ntfy ' + code };
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
