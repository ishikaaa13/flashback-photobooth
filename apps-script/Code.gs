/**
 * FLASHBACK feedback → Google Sheet.
 * Paste into the sheet's Extensions → Apps Script, then Deploy as a Web app.
 * Set the secret under Project Settings → Script properties:  SECRET = <long random text>
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var data = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || data.secret !== secret) return reply({ ok: false, error: 'unauthorized' });

    var category = clean(data.category, 60);
    var message = clean(data.message, 1000);
    if (!category || !message) return reply({ ok: false, error: 'empty' });

    lock.waitLock(10000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName('Feedback');
    if (!sheet) {
      sheet = ss.insertSheet('Feedback');
      sheet.appendRow(['Date', 'Category', 'Message']);
      sheet.setFrozenRows(1);
      sheet.getRange('A1:C1').setFontWeight('bold');
    }
    sheet.appendRow([new Date(), category, message]);
    sheet.getRange(sheet.getLastRow(), 1).setNumberFormat('dd MMM yyyy, hh:mm AM/PM');
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: 'bad request' });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

// stops a message that starts with = + - @ from being run as a spreadsheet formula
function clean(v, max) {
  v = String(v == null ? '' : v).slice(0, max);
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
