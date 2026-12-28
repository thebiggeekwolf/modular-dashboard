/**
 * Reminders bridge for the Modular Dashboard Reminders module.
 * Bind/deploy this Apps Script for the document owner. The document ID is pinned
 * here so a caller cannot make the bridge read or modify an arbitrary document.
 */
const REMINDERS_DOCUMENT_ID = '1-23I55FWWwhLe_0v2NG1TQY0oQkPHrjKHndrU-8-H2c';
const START_MARKER = '<!-- REMINDERS:START -->';
const END_MARKER = '<!-- REMINDERS:END -->';
const MAX_REMINDERS = 500;

function doGet(e) {
  try {
    requireKey_(e && e.parameter ? e.parameter.key : '');
    const action = e && e.parameter ? e.parameter.action : 'list';
    if (action !== 'list') return json_({ok:false, error:'unsupported_action'});
    return json_({ok:true, reminders:readReminders_()});
  } catch (err) {
    return json_({ok:false, error:safeError_(err)});
  }
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : '{}');
    requireKey_(body.key || '');
    if (body.action !== 'replace') throw new Error('unsupported_action');
    const reminders = validateReminders_(body.reminders);
    const lock = LockService.getScriptLock();
    lock.waitLock(15000);
    try {
      // Reread under lock before writing; preserve text outside the marked section.
      replaceReminderSection_(reminders);
      return json_({ok:true, reminders:readReminders_()});
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ok:false, error:safeError_(err)});
  }
}

function readReminders_() {
  const body = DocumentApp.openById(REMINDERS_DOCUMENT_ID).getBody();
  const text = body.getText();
  const start = text.indexOf(START_MARKER);
  const end = text.indexOf(END_MARKER);
  if (start < 0 || end < 0 || end <= start) throw new Error('missing_markers');
  const section = text.slice(start + START_MARKER.length, end);
  const records = section.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const reminders = [];
  for (const line of records) {
    if (!line.startsWith('- [ ]') && !line.startsWith('- [x]') && !line.startsWith('- [X]')) {
      throw new Error('invalid_record_format');
    }
    const fields = splitFields_(line);
    const map = {};
    for (const field of fields.slice(1)) {
      const ix = field.indexOf('=');
      if (ix > 0) map[field.slice(0, ix).trim()] = unescapeValue_(field.slice(ix + 1).trim());
    }
    if (!map.id || typeof map.title !== 'string') throw new Error('invalid_record_fields');
    reminders.push({
      id: map.id,
      title: map.title,
      dueDate: map.due || '',
      notes: map.notes || '',
      done: /^- \[[xX]\]/.test(line),
      updatedAt: ''
    });
  }
  return validateReminders_(reminders);
}

function replaceReminderSection_(reminders) {
  const body = DocumentApp.openById(REMINDERS_DOCUMENT_ID).getBody();
  const text = body.editAsText();
  const full = text.getText();
  const start = full.indexOf(START_MARKER);
  const end = full.indexOf(END_MARKER);
  if (start < 0 || end < 0 || end <= start) throw new Error('missing_markers');
  const lines = reminders.map(serializeReminder_).join('\n');
  const replaceStart = start + START_MARKER.length;
  const replaceEnd = end - 1;
  if (replaceEnd >= replaceStart) text.deleteText(replaceStart, replaceEnd);
  text.insertText(replaceStart, '\n' + lines + '\n');
}

function validateReminders_(items) {
  if (!Array.isArray(items) || items.length > MAX_REMINDERS) throw new Error('invalid_reminders');
  const seen = {};
  return items.map(item => {
    if (!item || typeof item !== 'object') throw new Error('invalid_reminder');
    const id = String(item.id || '');
    const title = String(item.title || '').trim();
    const dueDate = String(item.dueDate || '');
    const notes = String(item.notes || '');
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || seen[id]) throw new Error('invalid_or_duplicate_id');
    seen[id] = true;
    if (!title || title.length > 180 || notes.length > 1200) throw new Error('invalid_text_length');
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('invalid_due_date');
    if (typeof item.done !== 'boolean') throw new Error('invalid_done_flag');
    return {id:id, title:title, dueDate:dueDate, notes:notes, done:item.done,
      updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt.slice(0,40) : ''};
  });
}

function serializeReminder_(r) {
  return '- [' + (r.done ? 'x' : ' ') + '] | id=' + escapeValue_(r.id) +
    ' | due=' + escapeValue_(r.dueDate || '') +
    ' | title=' + escapeValue_(r.title) +
    ' | notes=' + escapeValue_(r.notes || '');
}

function splitFields_(line) {
  const result = [];
  let current = '', escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) { current += '\\' + ch; escaped = false; }
    else if (ch === '\\') escaped = true;
    else if (ch === '|') { result.push(current.trim()); current = ''; }
    else current += ch;
  }
  if (escaped) current += '\\\\';
  result.push(current.trim());
  return result;
}
function escapeValue_(s) { return String(s).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' '); }
function unescapeValue_(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length && (s[i+1] === '\\' || s[i+1] === '|')) out += s[++i];
    else out += s[i];
  }
  return out;
}
function requireKey_(provided) {
  const expected = PropertiesService.getScriptProperties().getProperty('REMINDERS_SHARED_KEY');
  if (!expected || !provided || String(provided) !== expected) throw new Error('unauthorized');
}
function safeError_(err) {
  const message = err && err.message ? String(err.message) : 'request_failed';
  return /^[a-z_]+$/.test(message) ? message : 'request_failed';
}
function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the Apps Script editor to initialize the marked section.
 * This intentionally appends markers only when neither marker exists.
 * Review the target document before running it.
 */
function initializeReminderSection() {
  const body = DocumentApp.openById(REMINDERS_DOCUMENT_ID).getBody();
  const text = body.getText();
  if (text.includes(START_MARKER) || text.includes(END_MARKER)) {
    throw new Error('Markers already exist or are incomplete; inspect the document manually.');
  }
  body.appendParagraph('');
  body.appendParagraph(START_MARKER);
  body.appendParagraph(END_MARKER);
}
