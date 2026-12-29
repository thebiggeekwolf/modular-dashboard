(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { reminders: [], showCompleted: false, editingId: null, refreshTimer: null, loading: false };
  const loginView = $('login-view');
  const appView = $('app-view');
  const loginMessage = $('login-message');
  const appMessage = $('app-message');
  const list = $('reminders-list');
  const empty = $('empty-state');

  function message(target, text = '', kind = '') {
    target.textContent = text;
    target.className = `message${kind ? ` ${kind}` : ''}`;
  }
  async function api(path, options = {}) {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options,
      headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok || data.ok === false) {
      const error = new Error(data.message || data.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  }
  function showApp() {
    loginView.classList.add('hidden');
    appView.classList.remove('hidden');
    $('logout-button').classList.remove('hidden');
    if (!state.refreshTimer) state.refreshTimer = window.setInterval(() => refresh(false), 60000);
  }
  function showLogin() {
    loginView.classList.remove('hidden');
    appView.classList.add('hidden');
    $('logout-button').classList.add('hidden');
    if (state.refreshTimer) window.clearInterval(state.refreshTimer);
    state.refreshTimer = null;
  }
  function dateLabel(value) {
    if (!value) return '';
    const date = new Date(`${value}T12:00:00`);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  }
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function render() {
    list.replaceChildren();
    const active = state.reminders.filter(item => !item.done);
    const visible = state.reminders.filter(item => !item.done || state.showCompleted);
    $('reminder-count').textContent = `${active.length} active`;
    empty.classList.toggle('hidden', visible.length > 0);
    empty.textContent = state.reminders.length === 0 ? 'Nothing here yet. Add your first reminder below.' : 'No reminders match this view.';
    $('completed-button').textContent = state.showCompleted ? '✓ Showing completed' : '＋ Show completed';
    for (const reminder of visible) {
      const card = element('article', `reminder-card${reminder.done ? ' done' : ''}`);
      const check = element('button', `check-button${reminder.done ? ' checked' : ''}`, reminder.done ? '✓' : '');
      check.type = 'button';
      check.setAttribute('aria-label', reminder.done ? `Mark ${reminder.title} active` : `Mark ${reminder.title} completed`);
      check.addEventListener('click', () => setDone(reminder, !reminder.done));
      const content = element('div', 'reminder-content');
      content.append(element('div', 'reminder-title', reminder.title));
      const meta = element('div', 'reminder-meta');
      if (reminder.dueDate) meta.append(element('span', 'due-date', `Due ${dateLabel(reminder.dueDate)}`));
      if (reminder.done) meta.append(element('span', 'status-label', 'Completed'));
      if (meta.childNodes.length) content.append(meta);
      if (reminder.notes) content.append(element('div', 'reminder-notes', reminder.notes));
      const actions = element('div', 'reminder-actions');
      const edit = element('button', 'mini-action', 'Edit'); edit.type = 'button'; edit.addEventListener('click', () => beginEdit(reminder));
      const del = element('button', 'mini-action delete', 'Delete'); del.type = 'button'; del.addEventListener('click', () => deleteReminder(reminder));
      actions.append(edit, del);
      card.append(check, content, actions);
      list.append(card);
    }
  }
  async function refresh(showStatus = true) {
    if (state.loading) return;
    state.loading = true;
    if (showStatus) message(appMessage, 'Refreshing…');
    try {
      const data = await api('/api/reminders');
      state.reminders = Array.isArray(data.reminders) ? data.reminders : [];
      render();
      $('last-updated').textContent = `Updated ${new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date())}`;
      if (showStatus) message(appMessage, 'Reminders are up to date.', 'success');
    } catch (error) {
      if (error.status === 401) { showLogin(); message(loginMessage, 'Your session expired. Please sign in again.', 'error'); }
      else message(appMessage, `Could not load reminders: ${error.message}`, 'error');
    } finally { state.loading = false; }
  }
  async function setDone(reminder, done) {
    try {
      await api('/api/reminders', { method: 'POST', body: JSON.stringify({ action: 'update', reminder: { ...reminder, done } }) });
      await refresh(false);
      message(appMessage, done ? 'Reminder marked completed.' : 'Reminder restored to active.', 'success');
    } catch (error) { message(appMessage, `Could not update reminder: ${error.message}`, 'error'); }
  }
  function resetForm() {
    $('reminder-form').reset();
    $('reminder-id').value = '';
    state.editingId = null;
    $('save-reminder').textContent = 'Save reminder';
    $('cancel-edit').classList.add('hidden');
  }
  function beginEdit(reminder) {
    state.editingId = reminder.id;
    $('reminder-id').value = reminder.id;
    $('reminder-title').value = reminder.title;
    $('reminder-date').value = reminder.dueDate || '';
    $('reminder-notes').value = reminder.notes || '';
    $('save-reminder').textContent = 'Save changes';
    $('cancel-edit').classList.remove('hidden');
    $('manage-panel').classList.remove('hidden');
    $('manage-toggle').setAttribute('aria-expanded', 'true');
    $('manage-toggle').innerHTML = 'Hide reminder tools <span id="manage-chevron" aria-hidden="true">−</span>';
    $('manage-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('reminder-title').focus({ preventScroll: true });
  }
  async function deleteReminder(reminder) {
    if (!window.confirm(`Permanently delete “${reminder.title}”?`)) return;
    try {
      await api('/api/reminders', { method: 'POST', body: JSON.stringify({ action: 'delete', id: reminder.id }) });
      if (state.editingId === reminder.id) resetForm();
      await refresh(false);
      message(appMessage, 'Reminder deleted.', 'success');
    } catch (error) { message(appMessage, `Could not delete reminder: ${error.message}`, 'error'); }
  }

  $('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('login-form').querySelector('button[type="submit"]');
    button.disabled = true;
    message(loginMessage, 'Signing in…');
    try {
      await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: $('username').value, password: $('password').value }) });
      $('password').value = '';
      showApp();
      message(loginMessage, '');
      await refresh(false);
    } catch (error) { message(loginMessage, error.message === 'INVALID_CREDENTIALS' ? 'Incorrect username or password.' : error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('logout-button').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch {}
    state.reminders = [];
    resetForm();
    showLogin();
    message(loginMessage, 'You have been signed out.', 'success');
  });
  $('refresh-button').addEventListener('click', () => refresh(true));
  $('completed-button').addEventListener('click', () => { state.showCompleted = !state.showCompleted; render(); });
  $('manage-toggle').addEventListener('click', () => {
    const panel = $('manage-panel');
    const opening = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !opening);
    $('manage-toggle').setAttribute('aria-expanded', String(opening));
    $('manage-toggle').textContent = opening ? 'Hide reminder tools −' : 'Manage reminders ＋';
  });
  $('cancel-edit').addEventListener('click', resetForm);
  $('reminder-form').addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('reminder-title').value.trim();
    if (!title) { message(appMessage, 'Enter a reminder title.', 'error'); return; }
    const existing = state.reminders.find(item => item.id === state.editingId);
    const reminder = {
      id: state.editingId || (crypto.randomUUID ? crypto.randomUUID() : `R-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`),
      title,
      dueDate: $('reminder-date').value,
      notes: $('reminder-notes').value,
      done: existing ? existing.done : false,
      updatedAt: existing?.updatedAt || ''
    };
    const action = state.editingId ? 'update' : 'create';
    const button = $('save-reminder'); button.disabled = true;
    try {
      await api('/api/reminders', { method: 'POST', body: JSON.stringify({ action, reminder }) });
      resetForm();
      await refresh(false);
      message(appMessage, action === 'create' ? 'Reminder created.' : 'Reminder updated.', 'success');
    } catch (error) { message(appMessage, `Could not save reminder: ${error.message}`, 'error'); }
    finally { button.disabled = false; }
  });

  async function init() {
    try {
      const session = await api('/api/auth/session');
      if (session.authenticated) { showApp(); await refresh(false); }
      else showLogin();
    } catch { showLogin(); }
  }
  init();
})();
