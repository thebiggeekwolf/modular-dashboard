(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const translations = {
    en: {
      documentTitle: 'Your Reminders', description: 'Private reminder manager', homeLabel: 'Your Reminders home', brand: 'YOUR REMINDERS', languageLabel: 'Language', languageEnglish: 'Switch language to English', languageSpanish: 'Switch language to Spanish',
      logout: 'Log out', privateDashboard: 'PRIVATE DASHBOARD', welcome: 'Welcome back.', signInIntro: 'Sign in to view and manage your reminders.', username: 'Username', password: 'Password', signIn: 'Sign in', signingIn: 'Signing in…',
      personalDashboard: 'YOUR PERSONAL DASHBOARD', reminders: 'Reminders', pageIntro: 'A clear list of what needs your attention.', refresh: 'Refresh reminders', yourList: 'YOUR LIST', yourReminders: 'Your reminders', activeCount: '{count} active', nothingYet: 'Nothing here yet. Add your first reminder below.', noMatch: 'No reminders match this view.', showCompleted: '＋ Show completed', showingCompleted: '✓ Showing completed', manageReminders: 'Manage reminders', hideTools: 'Hide reminder tools', reminderTools: 'REMINDER TOOLS', createOrEdit: 'Create or edit', reminder: 'Reminder', reminderPlaceholder: 'What do you need to remember?', dueDate: 'Due date', optional: '(optional)', notes: 'Notes', notesPlaceholder: 'Add details…', saveReminder: 'Save reminder', saveChanges: 'Save changes', cancelEdit: 'Cancel edit', cancel: 'Cancel', updated: 'Updated {time}', notRefreshed: 'Not refreshed yet', autoRefresh: 'Refreshes automatically every minute', due: 'Due {date}', completed: 'Completed', markActive: 'Mark {title} active', markCompleted: 'Mark {title} completed', edit: 'Edit', delete: 'Delete', confirmDelete: 'Permanently delete “{title}”?', refreshing: 'Refreshing…', upToDate: 'Reminders are up to date.', sessionExpired: 'Your session expired. Please sign in again.', incorrectCredentials: 'Incorrect username or password.', signedOut: 'You have been signed out.', enterTitle: 'Enter a reminder title.', created: 'Reminder created.', updatedReminder: 'Reminder updated.', deleted: 'Reminder deleted.', markedCompleted: 'Reminder marked completed.', restored: 'Reminder restored to active.', couldNotLoad: 'Could not load reminders: {error}', couldNotUpdate: 'Could not update reminder: {error}', couldNotDelete: 'Could not delete reminder: {error}', couldNotSave: 'Could not save reminder: {error}', genericError: 'Something went wrong. Please try again.', tooManyAttempts: 'Too many login attempts. Please wait 15 minutes and try again.', serverNotConfigured: 'Website login is not configured yet. Please contact the administrator.', validationReminder: 'Reminder data is invalid.', invalidId: 'The reminder ID is invalid.', titleLength: 'The title must contain 1–180 characters.', dateInvalid: 'The due date must be empty or a valid date.', notesLength: 'Notes must be no longer than 1,200 characters.', requestTooLarge: 'The request is too large.', invalidRequest: 'The request could not be understood.', unauthorized: 'Your session may have expired. Please sign in again.', networkError: 'Could not connect to the server. Check your connection and try again.'
    },
    es: {
      documentTitle: 'Tus recordatorios', description: 'Gestor privado de recordatorios', homeLabel: 'Inicio de Tus recordatorios', brand: 'TUS RECORDATORIOS', languageLabel: 'Idioma', languageEnglish: 'Cambiar idioma a inglés', languageSpanish: 'Cambiar idioma a español',
      logout: 'Cerrar sesión', privateDashboard: 'PANEL PRIVADO', welcome: 'Qué gusto verte.', signInIntro: 'Inicia sesión para ver y administrar tus recordatorios.', username: 'Usuario', password: 'Contraseña', signIn: 'Iniciar sesión', signingIn: 'Iniciando sesión…',
      personalDashboard: 'TU PANEL PERSONAL', reminders: 'Recordatorios', pageIntro: 'Una lista clara de lo que requiere tu atención.', refresh: 'Actualizar recordatorios', yourList: 'TU LISTA', yourReminders: 'Tus recordatorios', activeCount: '{count} activos', nothingYet: 'Todavía no hay nada. Añade tu primer recordatorio abajo.', noMatch: 'No hay recordatorios que coincidan con esta vista.', showCompleted: '＋ Mostrar completados', showingCompleted: '✓ Mostrando completados', manageReminders: 'Administrar recordatorios', hideTools: 'Ocultar herramientas', reminderTools: 'HERRAMIENTAS DE RECORDATORIOS', createOrEdit: 'Crear o editar', reminder: 'Recordatorio', reminderPlaceholder: '¿Qué necesitas recordar?', dueDate: 'Fecha límite', optional: '(opcional)', notes: 'Notas', notesPlaceholder: 'Añade detalles…', saveReminder: 'Guardar recordatorio', saveChanges: 'Guardar cambios', cancelEdit: 'Cancelar edición', cancel: 'Cancelar', updated: 'Actualizado {time}', notRefreshed: 'Aún no se ha actualizado', autoRefresh: 'Se actualiza automáticamente cada minuto', due: 'Fecha: {date}', completed: 'Completado', markActive: 'Marcar {title} como activo', markCompleted: 'Marcar {title} como completado', edit: 'Editar', delete: 'Eliminar', confirmDelete: '¿Eliminar definitivamente “{title}”?', refreshing: 'Actualizando…', upToDate: 'Los recordatorios están actualizados.', sessionExpired: 'Tu sesión caducó. Inicia sesión de nuevo.', incorrectCredentials: 'El usuario o la contraseña son incorrectos.', signedOut: 'Has cerrado sesión.', enterTitle: 'Escribe el título del recordatorio.', created: 'Recordatorio creado.', updatedReminder: 'Recordatorio actualizado.', deleted: 'Recordatorio eliminado.', markedCompleted: 'Recordatorio marcado como completado.', restored: 'Recordatorio restaurado a activo.', couldNotLoad: 'No se pudieron cargar los recordatorios: {error}', couldNotUpdate: 'No se pudo actualizar el recordatorio: {error}', couldNotDelete: 'No se pudo eliminar el recordatorio: {error}', couldNotSave: 'No se pudo guardar el recordatorio: {error}', genericError: 'Ocurrió un error. Inténtalo de nuevo.', tooManyAttempts: 'Demasiados intentos de inicio de sesión. Espera 15 minutos e inténtalo de nuevo.', serverNotConfigured: 'El inicio de sesión del sitio aún no está configurado. Contacta con quien lo administra.', validationReminder: 'Los datos del recordatorio no son válidos.', invalidId: 'El identificador del recordatorio no es válido.', titleLength: 'El título debe tener entre 1 y 180 caracteres.', dateInvalid: 'La fecha límite debe estar vacía o ser una fecha válida.', notesLength: 'Las notas no pueden superar los 1.200 caracteres.', requestTooLarge: 'La solicitud es demasiado grande.', invalidRequest: 'No se pudo interpretar la solicitud.', unauthorized: 'Tu sesión quizá haya caducado. Inicia sesión de nuevo.', networkError: 'No se pudo conectar con el servidor. Comprueba tu conexión e inténtalo de nuevo.'
    }
  };
  const LANG_KEY = 'md-reminders-language';
  function preferredLanguage() {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === 'en' || saved === 'es') return saved;
    } catch {}
    return /^es(?:-|$)/i.test(navigator.language || '') ? 'es' : 'en';
  }
  const state = { reminders: [], showCompleted: false, editingId: null, refreshTimer: null, loading: false, lang: preferredLanguage() };
  const loginView = $('login-view');
  const appView = $('app-view');
  const loginMessage = $('login-message');
  const appMessage = $('app-message');
  const list = $('reminders-list');
  const empty = $('empty-state');

  function t(key, values = {}) {
    const template = translations[state.lang][key] ?? translations.en[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
  }
  function setLanguage(lang) {
    if (lang !== 'en' && lang !== 'es') return;
    state.lang = lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch {}
    document.documentElement.lang = lang;
    document.title = t('documentTitle');
    const description = document.querySelector('meta[name="description"]');
    if (description) description.content = t('description');
    document.querySelectorAll('[data-i18n]').forEach(node => { node.textContent = t(node.dataset.i18n); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(node => { node.placeholder = t(node.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-i18n-aria]').forEach(node => { node.setAttribute('aria-label', t(node.dataset.i18nAria)); });
    document.querySelectorAll('[data-i18n-title]').forEach(node => { node.title = t(node.dataset.i18nTitle); });
    $('lang-en').setAttribute('aria-pressed', String(lang === 'en'));
    $('lang-es').setAttribute('aria-pressed', String(lang === 'es'));
    $('lang-en').classList.toggle('selected', lang === 'en');
    $('lang-es').classList.toggle('selected', lang === 'es');
    $('language-switch').setAttribute('aria-label', t('languageLabel'));
    if (state.editingId) $('save-reminder').textContent = t('saveChanges');
    else $('save-reminder').textContent = t('saveReminder');
    updateManageToggle(!$('manage-panel').classList.contains('hidden'));
    render();
    const updated = $('last-updated');
    if (updated.dataset.timestamp) {
      const date = new Date(Number(updated.dataset.timestamp));
      updated.textContent = t('updated', { time: new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(date) });
    }
  }
  function locale() { return state.lang === 'es' ? 'es-MX' : 'en-US'; }
  function message(target, text = '', kind = '') {
    target.textContent = text;
    target.className = `message${kind ? ` ${kind}` : ''}`;
  }
  function errorText(error) {
    const raw = String(error?.message || '');
    const validation = {
      'Title must contain 1–180 characters.': 'titleLength',
      'Due date must be empty or a real YYYY-MM-DD date.': 'dateInvalid',
      'Notes must be at most 1200 characters.': 'notesLength',
      'Reminder must be an object.': 'validationReminder',
      'Invalid reminder id.': 'invalidId',
      'Request body is too large.': 'requestTooLarge',
      'Request body must be valid JSON.': 'invalidRequest'
    };
    if (validation[raw]) return t(validation[raw]);
    const codes = {
      INVALID_CREDENTIALS: 'incorrectCredentials', TOO_MANY_ATTEMPTS: 'tooManyAttempts', WEB_LOGIN_NOT_CONFIGURED: 'serverNotConfigured',
      VALIDATION_ERROR: 'validationReminder', INVALID_ID: 'invalidId', NOT_FOUND: 'genericError', BODY_TOO_LARGE: 'requestTooLarge',
      INVALID_JSON: 'invalidRequest', INVALID_REQUEST: 'invalidRequest', UNAUTHORIZED: 'unauthorized', SERVER_NOT_CONFIGURED: 'genericError',
      INTERNAL_ERROR: 'genericError', DATABASE_ERROR: 'genericError', ORIGIN_NOT_ALLOWED: 'genericError', UNKNOWN_ACTION: 'genericError'
    };
    if (error?.code && codes[error.code]) return t(codes[error.code]);
    if (!raw || raw.startsWith('Request failed (')) return t('genericError');
    return raw;
  }
  async function api(path, options = {}) {
    let response;
    try {
      response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options,
        headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
      });
    } catch { throw Object.assign(new Error(t('networkError')), { code: 'NETWORK_ERROR' }); }
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok || data.ok === false) {
      const error = new Error(data.message || data.error || `Request failed (${response.status})`);
      error.status = response.status;
      error.code = data.error || '';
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
    return new Intl.DateTimeFormat(locale(), { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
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
    $('reminder-count').textContent = t('activeCount', { count: active.length });
    empty.classList.toggle('hidden', visible.length > 0);
    empty.textContent = state.reminders.length === 0 ? t('nothingYet') : t('noMatch');
    $('completed-button').textContent = state.showCompleted ? t('showingCompleted') : t('showCompleted');
    for (const reminder of visible) {
      const card = element('article', `reminder-card${reminder.done ? ' done' : ''}`);
      const check = element('button', `check-button${reminder.done ? ' checked' : ''}`, reminder.done ? '✓' : '');
      check.type = 'button';
      check.setAttribute('aria-label', t(reminder.done ? 'markActive' : 'markCompleted', { title: reminder.title }));
      check.addEventListener('click', () => setDone(reminder, !reminder.done));
      const content = element('div', 'reminder-content');
      content.append(element('div', 'reminder-title', reminder.title));
      const meta = element('div', 'reminder-meta');
      if (reminder.dueDate) meta.append(element('span', 'due-date', t('due', { date: dateLabel(reminder.dueDate) })));
      if (reminder.done) meta.append(element('span', 'status-label', t('completed')));
      if (meta.childNodes.length) content.append(meta);
      if (reminder.notes) content.append(element('div', 'reminder-notes', reminder.notes));
      const actions = element('div', 'reminder-actions');
      const edit = element('button', 'mini-action', t('edit')); edit.type = 'button'; edit.addEventListener('click', () => beginEdit(reminder));
      const del = element('button', 'mini-action delete', t('delete')); del.type = 'button'; del.addEventListener('click', () => deleteReminder(reminder));
      actions.append(edit, del);
      card.append(check, content, actions);
      list.append(card);
    }
  }
  function updateManageToggle(opening) {
    const label = $('manage-label');
    if (label) label.textContent = opening ? t('hideTools') : t('manageReminders');
    const chevron = $('manage-chevron');
    if (chevron) chevron.textContent = opening ? '−' : '＋';
    $('manage-toggle').setAttribute('aria-expanded', String(opening));
  }
  async function refresh(showStatus = true) {
    if (state.loading) return;
    state.loading = true;
    if (showStatus) message(appMessage, t('refreshing'));
    try {
      const data = await api('/api/reminders');
      state.reminders = Array.isArray(data.reminders) ? data.reminders : [];
      render();
      const now = Date.now();
      $('last-updated').dataset.timestamp = String(now);
      $('last-updated').textContent = t('updated', { time: new Intl.DateTimeFormat(locale(), { hour: 'numeric', minute: '2-digit' }).format(new Date(now)) });
      if (showStatus) message(appMessage, t('upToDate'), 'success');
    } catch (error) {
      if (error.status === 401) { showLogin(); message(loginMessage, t('sessionExpired'), 'error'); }
      else message(appMessage, t('couldNotLoad', { error: errorText(error) }), 'error');
    } finally { state.loading = false; }
  }
  async function setDone(reminder, done) {
    try {
      await api('/api/reminders', { method: 'POST', body: JSON.stringify({ action: 'update', reminder: { ...reminder, done } }) });
      await refresh(false);
      message(appMessage, done ? t('markedCompleted') : t('restored'), 'success');
    } catch (error) { message(appMessage, t('couldNotUpdate', { error: errorText(error) }), 'error'); }
  }
  function resetForm() {
    $('reminder-form').reset();
    $('reminder-id').value = '';
    state.editingId = null;
    $('save-reminder').textContent = t('saveReminder');
    $('cancel-edit').classList.add('hidden');
  }
  function beginEdit(reminder) {
    state.editingId = reminder.id;
    $('reminder-id').value = reminder.id;
    $('reminder-title').value = reminder.title;
    $('reminder-date').value = reminder.dueDate || '';
    $('reminder-notes').value = reminder.notes || '';
    $('save-reminder').textContent = t('saveChanges');
    $('cancel-edit').classList.remove('hidden');
    $('manage-panel').classList.remove('hidden');
    updateManageToggle(true);
    $('manage-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('reminder-title').focus({ preventScroll: true });
  }
  async function deleteReminder(reminder) {
    if (!window.confirm(t('confirmDelete', { title: reminder.title }))) return;
    try {
      await api('/api/reminders', { method: 'POST', body: JSON.stringify({ action: 'delete', id: reminder.id }) });
      if (state.editingId === reminder.id) resetForm();
      await refresh(false);
      message(appMessage, t('deleted'), 'success');
    } catch (error) { message(appMessage, t('couldNotDelete', { error: errorText(error) }), 'error'); }
  }

  $('lang-en').addEventListener('click', () => setLanguage('en'));
  $('lang-es').addEventListener('click', () => setLanguage('es'));
  $('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('login-form').querySelector('button[type="submit"]');
    button.disabled = true;
    message(loginMessage, t('signingIn'));
    try {
      await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: $('username').value, password: $('password').value }) });
      $('password').value = '';
      showApp();
      message(loginMessage, '');
      await refresh(false);
    } catch (error) { message(loginMessage, errorText(error), 'error'); }
    finally { button.disabled = false; }
  });
  $('logout-button').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch {}
    state.reminders = [];
    resetForm();
    showLogin();
    message(loginMessage, t('signedOut'), 'success');
  });
  $('refresh-button').addEventListener('click', () => refresh(true));
  $('completed-button').addEventListener('click', () => { state.showCompleted = !state.showCompleted; render(); });
  $('manage-toggle').addEventListener('click', () => {
    const panel = $('manage-panel');
    const opening = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !opening);
    updateManageToggle(opening);
  });
  $('cancel-edit').addEventListener('click', resetForm);
  $('reminder-form').addEventListener('submit', async event => {
    event.preventDefault();
    const title = $('reminder-title').value.trim();
    if (!title) { message(appMessage, t('enterTitle'), 'error'); return; }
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
      message(appMessage, action === 'create' ? t('created') : t('updatedReminder'), 'success');
    } catch (error) { message(appMessage, t('couldNotSave', { error: errorText(error) }), 'error'); }
    finally { button.disabled = false; }
  });

  setLanguage(state.lang);
  async function init() {
    try {
      const session = await api('/api/auth/session');
      if (session.authenticated) { showApp(); await refresh(false); }
      else showLogin();
    } catch { showLogin(); }
  }
  init();
})();
