const loginPanel = document.getElementById('login-panel');
const adminPanel = document.getElementById('admin-panel');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');

const spaceForm = document.getElementById('space-form');
const formTitle = document.getElementById('form-title');
const formError = document.getElementById('form-error');
const cancelEditBtn = document.getElementById('cancel-edit');
const reloadListBtn = document.getElementById('reload-list');
const spacesBody = document.getElementById('spaces-body');

const ruleModeSelect = document.getElementById('rule-mode');
const weekdayPicker = document.getElementById('weekday-picker');
const weekdayInputs = [...weekdayPicker.querySelectorAll('input[type="checkbox"]')];
const hoursPicker = document.getElementById('hours-picker');
const startTimeInput = document.getElementById('start-time');
const endTimeInput = document.getElementById('end-time');
const perDayPicker = document.getElementById('per-day-picker');
const perDayRows = [...perDayPicker.querySelectorAll('.per-day-row')];

const AUTH_STORAGE_KEY = 'shoham-safe-spaces-admin-auth';

let authHeader = '';
let spacesCache = [];
let editingId = null;

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((value) => {
    binary += String.fromCharCode(value);
  });
  return btoa(binary);
}

function setLoginError(message) {
  if (!message) {
    loginError.classList.add('hidden');
    loginError.textContent = '';
    return;
  }

  loginError.textContent = message;
  loginError.classList.remove('hidden');
}

function setFormError(message) {
  if (!message) {
    formError.classList.add('hidden');
    formError.textContent = '';
    return;
  }

  formError.textContent = message;
  formError.classList.remove('hidden');
}

function showAdmin() {
  loginPanel.classList.add('hidden');
  adminPanel.classList.remove('hidden');
}

function showLogin() {
  loginPanel.classList.remove('hidden');
  adminPanel.classList.add('hidden');
}

async function adminRequest(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader,
      ...(options.headers || {})
    }
  });

  if (response.status === 401) {
    throw new Error('UNAUTHORIZED');
  }

  if (response.status === 204) {
    return null;
  }

  const json = await response.json().catch(() => null);

  if (!response.ok) {
    const errorText = Array.isArray(json?.errors)
      ? json.errors.join(' | ')
      : json?.error || `שגיאה ${response.status}`;
    throw new Error(errorText);
  }

  return json;
}

function resetForm() {
  editingId = null;
  formTitle.textContent = 'הוספת מקום';
  cancelEditBtn.classList.add('hidden');
  spaceForm.reset();
  ruleModeSelect.value = 'always';
  startTimeInput.value = '08:00';
  endTimeInput.value = '20:00';
  weekdayInputs.forEach((input) => {
    input.checked = false;
  });
  perDayRows.forEach((row) => {
    const cb = row.querySelector('.per-day-enabled');
    const start = row.querySelector('.per-day-start');
    const end = row.querySelector('.per-day-end');
    cb.checked = false;
    start.value = '08:00';
    end.value = '20:00';
    start.disabled = true;
    end.disabled = true;
  });
  setFormError('');
  updateRuleVisibility();
}

function setFormFromSpace(space) {
  editingId = space.id;
  formTitle.textContent = `עריכת מקום: ${space.name}`;
  cancelEditBtn.classList.remove('hidden');

  spaceForm.elements.name.value = space.name;
  spaceForm.elements.category.value = space.category;
  spaceForm.elements.latitude.value = space.latitude;
  spaceForm.elements.longitude.value = space.longitude;
  spaceForm.elements.description.value = space.description;

  const rule = space.openingRule || { mode: 'always' };
  ruleModeSelect.value = rule.mode;

  weekdayInputs.forEach((input) => {
    input.checked = Array.isArray(rule.weekdays) && rule.weekdays.includes(Number(input.value));
  });

  startTimeInput.value = rule.start || '08:00';
  endTimeInput.value = rule.end || '20:00';

  perDayRows.forEach((row) => {
    const weekday = Number(row.dataset.weekday);
    const cb = row.querySelector('.per-day-enabled');
    const start = row.querySelector('.per-day-start');
    const end = row.querySelector('.per-day-end');
    const dayEntry = Array.isArray(rule.days) ? rule.days.find((d) => d.weekday === weekday) : null;
    cb.checked = Boolean(dayEntry);
    start.value = dayEntry?.start || '08:00';
    end.value = dayEntry?.end || '20:00';
    start.disabled = !dayEntry;
    end.disabled = !dayEntry;
  });

  setFormError('');
  updateRuleVisibility();
}

function updateRuleVisibility() {
  const mode = ruleModeSelect.value;
  const needsWeekdays = mode === 'weekdays' || mode === 'weekdays_hours';
  const needsHours = mode === 'hours' || mode === 'weekdays_hours';

  weekdayPicker.classList.toggle('hidden', !needsWeekdays);
  hoursPicker.classList.toggle('hidden', !needsHours);
  perDayPicker.classList.toggle('hidden', mode !== 'per_day_hours');
}

function collectOpeningRule() {
  const mode = ruleModeSelect.value;
  const rule = { mode };

  if (mode === 'weekdays' || mode === 'weekdays_hours') {
    rule.weekdays = weekdayInputs
      .filter((input) => input.checked)
      .map((input) => Number(input.value));
  }

  if (mode === 'hours' || mode === 'weekdays_hours') {
    rule.start = startTimeInput.value;
    rule.end = endTimeInput.value;
  }

  if (mode === 'per_day_hours') {
    rule.days = perDayRows
      .filter((row) => row.querySelector('.per-day-enabled').checked)
      .map((row) => ({
        weekday: Number(row.dataset.weekday),
        start: row.querySelector('.per-day-start').value,
        end: row.querySelector('.per-day-end').value
      }));
  }

  return rule;
}

function renderRows() {
  if (!spacesCache.length) {
    spacesBody.innerHTML = '<tr><td colspan="5">אין רשומות כרגע</td></tr>';
    return;
  }

  const rows = spacesCache
    .map((space) => {
      const openState = space.isOpenNow ? 'פתוח עכשיו' : 'סגור עכשיו';
      const safeName = escapeHtml(space.name);
      const safeCategoryLabel = escapeHtml(space.categoryLabel);
      const safeOpenState = escapeHtml(openState);
      const safeOpeningSummary = escapeHtml(space.openingSummary);
      const isVisible = !space.hidden;
      return `
        <tr>
          <td>
            <strong>${safeName}</strong><br />
            <code>${space.latitude.toFixed(5)}, ${space.longitude.toFixed(5)}</code>
          </td>
          <td>${safeCategoryLabel}<br /><small>${safeOpenState}</small></td>
          <td>${safeOpeningSummary}</td>
          <td>
            <div class="row-actions">
              <button class="small-btn edit" type="button" data-action="edit" data-id="${space.id}">עריכה</button>
              <button class="small-btn delete" type="button" data-action="delete" data-id="${space.id}">מחיקה</button>
            </div>
          </td>
          <td class="visibility-cell">
            <input type="checkbox" data-action="toggle-hidden" data-id="${space.id}" ${isVisible ? 'checked' : ''} title="${isVisible ? 'מוצג במפה' : 'מוסתר מהמפה'}" />
          </td>
        </tr>
      `;
    })
    .join('');

  spacesBody.innerHTML = rows;
}

async function loadSpaces() {
  const payload = await adminRequest('/api/admin/spaces', {
    method: 'GET'
  });

  spacesCache = (payload?.spaces || []).sort((a, b) => a.name.localeCompare(b.name, 'he'));
  renderRows();
}

async function handleLogin(user, password) {
  authHeader = `Basic ${toBase64(`${user}:${password}`)}`;

  await adminRequest('/api/admin/session', { method: 'GET' });

  localStorage.setItem(AUTH_STORAGE_KEY, authHeader);
  showAdmin();
  setLoginError('');
  await loadSpaces();
}

async function submitSpaceForm(event) {
  event.preventDefault();
  setFormError('');

  const payload = {
    name: spaceForm.elements.name.value,
    category: spaceForm.elements.category.value,
    latitude: Number(spaceForm.elements.latitude.value),
    longitude: Number(spaceForm.elements.longitude.value),
    description: spaceForm.elements.description.value,
    openingRule: collectOpeningRule()
  };

  try {
    if (editingId) {
      await adminRequest(`/api/admin/spaces/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
    } else {
      await adminRequest('/api/admin/spaces', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    }

    resetForm();
    await loadSpaces();
  } catch (error) {
    setFormError(error.message);
  }
}

async function deleteSpace(id) {
  const yes = window.confirm('למחוק את המקום הזה?');
  if (!yes) return;

  try {
    await adminRequest(`/api/admin/spaces/${id}`, {
      method: 'DELETE'
    });

    if (editingId === id) {
      resetForm();
    }

    await loadSpaces();
  } catch (error) {
    setFormError(error.message);
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const user = loginForm.elements.user.value.trim();
  const password = loginForm.elements.password.value;

  if (!user || !password) {
    setLoginError('יש למלא שם משתמש וסיסמה');
    return;
  }

  try {
    await handleLogin(user, password);
  } catch (error) {
    authHeader = '';
    setLoginError('שם משתמש או סיסמה שגויים');
  }
});

spaceForm.addEventListener('submit', submitSpaceForm);
ruleModeSelect.addEventListener('change', updateRuleVisibility);
cancelEditBtn.addEventListener('click', resetForm);
reloadListBtn.addEventListener('click', async () => {
  setFormError('');
  try {
    await loadSpaces();
  } catch (error) {
    setFormError(error.message);
  }
});

perDayPicker.addEventListener('change', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement) || !target.classList.contains('per-day-enabled')) return;
  const row = target.closest('.per-day-row');
  row.querySelector('.per-day-start').disabled = !target.checked;
  row.querySelector('.per-day-end').disabled = !target.checked;
});

perDayPicker.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLButtonElement) || !target.classList.contains('per-day-copy')) return;
  const sourceRow = target.closest('.per-day-row');
  const sourceStart = sourceRow.querySelector('.per-day-start').value;
  const sourceEnd = sourceRow.querySelector('.per-day-end').value;
  perDayRows.forEach((row) => {
    if (!row.querySelector('.per-day-enabled').checked) return;
    row.querySelector('.per-day-start').value = sourceStart;
    row.querySelector('.per-day-end').value = sourceEnd;
  });
});

spacesBody.addEventListener('click', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return;

  const id = target.dataset.id;
  const action = target.dataset.action;

  if (!id || !action) return;

  if (action === 'edit') {
    const space = spacesCache.find((entry) => entry.id === id);
    if (space) {
      setFormFromSpace(space);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }

  if (action === 'delete') {
    void deleteSpace(id);
  }
});

spacesBody.addEventListener('change', async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  if (target.dataset.action !== 'toggle-hidden') return;

  const id = target.dataset.id;
  const hidden = !target.checked;

  target.disabled = true;
  try {
    await adminRequest(`/api/admin/spaces/${id}/hidden`, {
      method: 'PATCH',
      body: JSON.stringify({ hidden })
    });
    const space = spacesCache.find((entry) => entry.id === id);
    if (space) space.hidden = hidden;
    target.title = hidden ? 'מוסתר מהמפה' : 'מוצג במפה';
  } catch (error) {
    target.checked = !hidden;
    setFormError(error.message);
  } finally {
    target.disabled = false;
  }
});

async function bootstrap() {
  updateRuleVisibility();
  resetForm();

  const savedAuth = localStorage.getItem(AUTH_STORAGE_KEY);
  if (!savedAuth) {
    showLogin();
    return;
  }

  authHeader = savedAuth;

  try {
    await adminRequest('/api/admin/session', { method: 'GET' });
    showAdmin();
    await loadSpaces();
  } catch {
    authHeader = '';
    localStorage.removeItem(AUTH_STORAGE_KEY);
    showLogin();
  }
}

bootstrap();
