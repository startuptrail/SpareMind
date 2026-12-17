let csrfToken = '';
const $ = (id) => document.getElementById(id);

async function request(path, options = {}) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) };
  if (options.method && !['GET', 'HEAD'].includes(options.method)) headers['X-CSRF-Token'] = csrfToken;
  const response = await fetch(path, { credentials: 'same-origin', ...options, headers });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
}
async function refreshCsrf() { csrfToken = (await request('/api/csrf')).csrfToken; }
function showWorkspace(authenticated) { $('login-panel').hidden = authenticated; $('workspace').hidden = !authenticated; }
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}
function renderMemories(memories) {
  const list = $('memory-list');
  if (!memories.length) { list.innerHTML = '<div class="empty">No matching memories yet.</div>'; return; }
  list.innerHTML = memories.map((memory) => `
    <article class="memory-card">
      <div class="memory-heading"><div><span class="scope">${escapeHtml(memory.scope)}</span><h3>${escapeHtml(memory.title)}</h3></div><span class="date">${new Date(memory.updated_at).toLocaleDateString()}</span></div>
      <p class="memory-content">${escapeHtml(memory.content)}</p>
      <div class="card-bottom"><div class="tags">${(memory.tags || []).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join('')}</div>
      <div class="card-actions"><button type="button" data-action="edit" data-id="${escapeHtml(memory.id)}">Edit</button><button type="button" data-action="delete" data-id="${escapeHtml(memory.id)}" class="danger">Delete</button></div></div>
    </article>`).join('');
}
async function loadMemories() {
  const params = new URLSearchParams({ q: $('search').value, agent: $('agent').value, limit: '30' });
  renderMemories((await request(`/api/memories?${params}`)).memories);
}
async function checkSession() {
  const result = await request('/api/auth/me');
  showWorkspace(result.authenticated);
  if (result.authenticated) {
    await loadMemories();
    const providers = await request('/api/providers');
    $('provider-note').textContent = `${Object.entries(providers.providers).filter(([key, ready]) => key !== 'meta' && ready).map(([key]) => key).join(', ') || 'No model provider keys configured'}. ${providers.note}`;
  }
}
$('login-form').addEventListener('submit', async (event) => {
  event.preventDefault(); $('login-error').textContent = '';
  try {
    const result = await request('/api/auth/login', { method: 'POST', body: JSON.stringify({ password: $('password').value }) });
    csrfToken = result.csrfToken; $('password').value = ''; await checkSession();
  } catch (error) { $('login-error').textContent = error.message; }
});
$('logout').addEventListener('click', async () => {
  try { await request('/api/auth/logout', { method: 'POST' }); await refreshCsrf(); showWorkspace(false); }
  catch (error) { $('form-message').textContent = error.message; }
});
$('memory-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = $('memory-id').value;
  const body = { title: $('title').value, scope: $('scope').value, content: $('content').value, tags: $('tags').value.split(',').map((tag) => tag.trim()).filter(Boolean) };
  try {
    await request(id ? `/api/memories/${id}` : '/api/memories', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(body) });
    resetForm(); $('form-message').textContent = id ? 'Memory updated.' : 'Memory saved.'; await loadMemories();
  } catch (error) { $('form-message').textContent = error.message; }
});
function resetForm() { $('memory-form').reset(); $('memory-id').value = ''; $('save-memory').textContent = 'Save memory'; $('cancel-edit').hidden = true; }
$('cancel-edit').addEventListener('click', resetForm);
$('memory-list').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const id = button.dataset.id;
  if (button.dataset.action === 'delete') {
    if (!window.confirm('Delete this memory permanently?')) return;
    try { await request(`/api/memories/${id}`, { method: 'DELETE' }); await loadMemories(); }
    catch (error) { $('form-message').textContent = error.message; }
  }
  if (button.dataset.action === 'edit') {
    try {
      const memory = (await request(`/api/memories/${id}`)).memory;
      $('memory-id').value = memory.id; $('title').value = memory.title; $('scope').value = memory.scope;
      $('content').value = memory.content; $('tags').value = (memory.tags || []).join(', ');
      $('save-memory').textContent = 'Update memory'; $('cancel-edit').hidden = false; $('title').focus();
    } catch (error) { $('form-message').textContent = error.message; }
  }
});
let searchTimer;
$('search').addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => loadMemories().catch((error) => $('form-message').textContent = error.message), 180); });
$('agent').addEventListener('change', () => loadMemories().catch((error) => $('form-message').textContent = error.message));
(async function init() {
  try {
    $('connection').textContent = 'Checking database…';
    const health = await request('/api/health');
    $('connection').textContent = health.database === 'connected' ? 'Database connected' : 'Database unavailable';
    await refreshCsrf(); await checkSession();
  } catch (error) { $('connection').textContent = 'Offline'; $('login-error').textContent = error.message; }
})();