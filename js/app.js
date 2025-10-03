// ======= Helpers =======
const $$ = (sel, root = document) => root.querySelector(sel);
const $$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

function formatDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('id-ID', { year: 'numeric', month: 'short', day: 'numeric' });
}

function showToast(message) {
    let el = $$('.toast');
    if (!el) {
        el = document.createElement('div');
        el.className = 'toast';
        document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2500);
}


// ======= State =======
const STORAGE_KEY = 'todo_tasks_v1';
const THEME_KEY = 'todo_theme_v1';

const state = {
    tasks: [], // {id, text, prio, due, completed, createdAt}
    filter: 'all',
    sort: 'created_desc',
    search: '',
    theme: localStorage.getItem(THEME_KEY) || 'dark',
};

function load() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        state.tasks = raw ? JSON.parse(raw) : [];
    } catch (_) {
        state.tasks = [];
    }
}

function save() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
}

function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    localStorage.setItem(THEME_KEY, state.theme);
}


// ======= Actions =======
function addTask(text, due, prio) {
    const t = (text || '').trim();
    if (!t) { showToast('Teks tugas tidak boleh kosong'); return; }
    const item = {
        id: uid(),
        text: t,
        prio: ['low', 'medium', 'high'].includes(prio) ? prio : 'medium',
        due: due || '',
        completed: false,
        createdAt: Date.now(),
    };
    state.tasks.unshift(item);
    save();
    render();
    $$('#taskInput').value = '';
    $$('#taskInput').focus();
}

function toggleTask(id) {
    const t = state.tasks.find(x => x.id === id);
    if (!t) return;
    t.completed = !t.completed;
    save();
    render();
}

function deleteTask(id) {
    state.tasks = state.tasks.filter(x => x.id !== id);
    save();
    render();
}

function clearCompleted() {
    const before = state.tasks.length;
    state.tasks = state.tasks.filter(t => !t.completed);
    save();
    render();
    const removed = before - state.tasks.length;
    showToast(removed ? `Dihapus ${removed} tugas selesai` : 'Tidak ada tugas selesai');
}

function startEdit(id, labelEl) {
    const task = state.tasks.find(x => x.id === id);
    if (!task || !labelEl) return;
    const input = document.createElement('input');
    input.type = 'text';
    input.value = task.text;
    input.className = 'input';
    input.style.maxWidth = '420px';
    labelEl.replaceWith(input);
    input.focus();

    const finish = (ok) => {
        if (ok) {
            const v = input.value.trim();
            if (v) { task.text = v; save(); }
            else { showToast('Teks tugas kosong — dibatalkan'); }
        }
        render();
    };

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') finish(true);
        else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
}

function exportJson() {
    const blob = new Blob([JSON.stringify(state.tasks, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'todo-data.json';
    document.body.appendChild(a);
    a.click();
    URL.revokeObjectURL(a.href);
    a.remove();
    showToast('Data diekspor');
}

async function importJson(file) {
    if (!file) return;
    try {
        const text = await file.text();
        const data = JSON.parse(text);
        if (!Array.isArray(data)) throw new Error('Format tidak valid');
        const norm = data.map(x => ({
            id: String(x.id || uid()),
            text: String(x.text || '').trim(),
            prio: ['low', 'medium', 'high'].includes(x.prio) ? x.prio : 'medium',
            due: x.due ? String(x.due) : '',
            completed: Boolean(x.completed),
            createdAt: Number(x.createdAt || Date.now()),
        })).filter(x => x.text);
        state.tasks = norm;
        save();
        render();
        showToast('Data berhasil diimpor');
    } catch (e) {
        showToast('Gagal impor: ' + e.message);
    } finally {
        if ($$('#fileInput')) $$('#fileInput').value = '';
    }
}


// ======= Render =======
function sortTasks(list) {
    const byPrio = (p) => ({ low: 0, medium: 1, high: 2 })[p] ?? 1;
    return list.slice().sort((a, b) => {
        switch (state.sort) {
            case 'created_asc': return a.createdAt - b.createdAt;
            case 'created_desc': return b.createdAt - a.createdAt;
            case 'due_asc': return (a.due || '9999') > (b.due || '9999') ? 1 : -1;
            case 'due_desc': return (a.due || '') < (b.due || '') ? 1 : -1;
            case 'prio_asc': return byPrio(a.prio) - byPrio(b.prio);
            case 'prio_desc': return byPrio(b.prio) - byPrio(a.prio);
            default: return b.createdAt - a.createdAt;
        }
    });
}

function render() {
    const listEl = $$('#taskList');
    const emptyEl = $$('#emptyState');
    if (!listEl) return;

    let items = state.tasks;
    if (state.filter === 'active') items = items.filter(t => !t.completed);
    else if (state.filter === 'completed') items = items.filter(t => t.completed);
    if (state.search) {
        const q = state.search.toLowerCase();
        items = items.filter(t => t.text.toLowerCase().includes(q));
    }
    items = sortTasks(items);

    if (!items.length) {
        listEl.innerHTML = '';
        if (emptyEl) emptyEl.hidden = false;
            updateCounts();
        return;
    }
    if (emptyEl) emptyEl.hidden = true;

        const today = new Date(); today.setHours(0,0,0,0);
        const html = items.map(t => {
        const badge = t.prio === 'high' ? ['b-high', 'Tinggi'] : t.prio === 'low' ? ['b-low', 'Rendah'] : ['b-med', 'Sedang'];
            let dueClass = '';
            if (t.due) {
                const d = new Date(t.due); d.setHours(0,0,0,0);
                if (d < today) dueClass = 'overdue';
                else if ((d - today) / 86400000 <= 2) dueClass = 'soon';
            }
        return `
                <li class="item" data-id="${t.id}" draggable="true">
                <button class="check ${t.completed ? 'done' : ''}" aria-label="Tandai ${t.completed ? 'belum' : 'selesai'}"></button>
                <div class="text">
                    <span class="task-label ${t.completed ? 'done' : ''}">${escapeHtml(t.text)}</span>
                        <span class="badge ${badge[0]} interactive" title="Klik untuk ganti prioritas">Prio: ${badge[1]}</span>
                        ${t.due ? `<span class=\"due ${dueClass}\">Jatuh tempo: ${formatDate(t.due)}</span>` : ''}
                </div>
                <div class="actions">
                    <button class="iconbtn edit" title="Edit">✏️</button>
                    <button class="iconbtn del" title="Hapus">🗑️</button>
                </div>
            </li>`;
    }).join('');
    listEl.innerHTML = html;

        attachListInteractivity();
        updateCounts();
}

function escapeHtml(s) {
    return s.replace(/[&<>"]+/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}


// ======= Events =======
function bindEvents() {
    const add = () => addTask($$('#taskInput').value, $$('#dueInput').value, $$('#prioInput').value);
    $$('#addBtn')?.addEventListener('click', add);
    $$('#taskInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });

    // Filter chips
    $$('.filters')?.addEventListener('click', (e) => {
        const chip = e.target.closest('.chip'); if (!chip) return;
        state.filter = chip.dataset.filter;
        $$$('.chip').forEach(c => {
            c.classList.toggle('active', c === chip);
            c.setAttribute('aria-selected', c === chip ? 'true' : 'false');
        });
        render();
    });

    // List actions (event delegation)
    $$('#taskList')?.addEventListener('click', (e) => {
        const li = e.target.closest('.item'); if (!li) return; const id = li.dataset.id;
        if (e.target.classList.contains('check')) return toggleTask(id);
        if (e.target.classList.contains('del')) return deleteTask(id);
        if (e.target.classList.contains('edit')) {
            const label = li.querySelector('.task-label'); startEdit(id, label); return;
        }
            if (e.target.classList.contains('badge')) {
                cyclePriority(id); return;
            }
    });

    // Double click to edit
    $$('#taskList')?.addEventListener('dblclick', (e) => {
        const label = e.target.closest('.task-label'); if (!label) return;
        const li = e.target.closest('.item'); startEdit(li.dataset.id, label);
    });

    $$('#searchInput')?.addEventListener('input', (e) => { state.search = e.target.value; render(); });
    $$('#sortSelect')?.addEventListener('change', (e) => { state.sort = e.target.value; render(); });
    $$('#clearCompleted')?.addEventListener('click', clearCompleted);
        $$('#completeAll')?.addEventListener('click', completeAll);

    // Theme
    $$('#toggleTheme')?.addEventListener('click', () => { state.theme = state.theme === 'light' ? 'dark' : 'light'; applyTheme(); });

    // Export / Import
    $$('#exportJson')?.addEventListener('click', exportJson);
    $$('#importJson')?.addEventListener('click', () => $$('#fileInput')?.click());
    $$('#fileInput')?.addEventListener('change', (e) => importJson(e.target.files[0]));

    // Shortcuts
    window.addEventListener('keydown', (e) => {
        if (e.key === '/') { e.preventDefault(); $$('#searchInput')?.focus(); }
    });
}

function cyclePriority(id) {
    const t = state.tasks.find(x => x.id === id);
    if (!t) return;
    const order = ['low', 'medium', 'high'];
    const idx = order.indexOf(t.prio);
    t.prio = order[(idx + 1) % order.length];
    save(); render();
}

function attachListInteractivity() {
    const list = $$('#taskList');
    if (!list) return;
    let draggingId = null;
    list.querySelectorAll('.item').forEach(li => {
        li.addEventListener('dragstart', () => {
            draggingId = li.dataset.id;
            li.classList.add('dragging');
        });
        li.addEventListener('dragend', () => {
            li.classList.remove('dragging');
            draggingId = null;
        });
        li.addEventListener('dragover', (e) => {
            e.preventDefault();
            const over = e.currentTarget;
            over.classList.add('drop-target');
        });
        li.addEventListener('dragleave', (e) => {
            e.currentTarget.classList.remove('drop-target');
        });
        li.addEventListener('drop', (e) => {
            e.preventDefault();
            const over = e.currentTarget;
            over.classList.remove('drop-target');
            const overId = over.dataset.id;
            if (!draggingId || draggingId === overId) return;
            reorderTasks(draggingId, overId);
        });
    });
}

function reorderTasks(sourceId, targetId) {
    const list = state.tasks;
    const sIdx = list.findIndex(t => t.id === sourceId);
    const tIdx = list.findIndex(t => t.id === targetId);
    if (sIdx === -1 || tIdx === -1) return;
    const [moved] = list.splice(sIdx, 1);
    list.splice(tIdx, 0, moved);
    save(); render();
}

function updateCounts() {
    const total = state.tasks.length;
    const completed = state.tasks.filter(t => t.completed).length;
    const active = total - completed;
    const set = (id, v) => { const el = $$('#' + id); if (el) el.textContent = String(v); };
    set('countTotal', total);
    set('countActive', active);
    set('countCompleted', completed);
}

function completeAll() {
    let changed = 0;
    state.tasks.forEach(t => { if (!t.completed) { t.completed = true; changed++; } });
    save(); render();
    showToast(changed ? `Menandai ${changed} tugas sebagai selesai` : 'Semua sudah selesai');
}


// ======= Init =======
load();
bindEvents();
render();
applyTheme();