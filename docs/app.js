/* ---------------------------------------------------------------------------
   Triage Ledger — companion visualizer
   Mirrors the C11 min-heap: same comparator, same sift-up / sift-down.

   Priority rule (identical to hospital_triage.c):
     1. lower triage number wins
     2. same triage  -> smaller arrivalSeq wins (FIFO)
     3. same seq     -> smaller id wins (deterministic)
 --------------------------------------------------------------------------- */

'use strict';

const MAX_PATIENTS = 100;
const STORAGE_KEY = 'triage.heap.v1';

const LEVEL_NAMES = {
  1: 'Resuscitation',
  2: 'Emergent',
  3: 'Urgent',
  4: 'Less urgent',
  5: 'Non-urgent'
};

/* ------------------------------------------------------------------ state */

let state = {
  heap: [],          // binary min-heap, heap[0] is the next patient
  nextId: 1,
  nextSeq: 1,
  treated: 0,
  totalWait: 0
};

let searchTerm = '';
let selectedId = null;
let order = 'priority';        // 'priority' | 'arrival'
let levelFilter = 'all';       // 'all' | 'critical' | 'urgent' | 'minor'
let history = [];              // in-memory shift log
let undoState = null;          // snapshot of the last user change

/* ------------------------------------------------------- heap primitives */

function higherPriority(a, b) {
  if (trace.on) trace.comparisons += 1;
  if (a.triage !== b.triage) return a.triage < b.triage;
  if (a.arrivalSeq !== b.arrivalSeq) return a.arrivalSeq < b.arrivalSeq;
  return a.id < b.id;
}

function swap(i, j) {
  if (trace.on) trace.swaps += 1;
  const t = state.heap[i];
  state.heap[i] = state.heap[j];
  state.heap[j] = t;
}

/* Instrumentation: counts comparisons/swaps and records human-readable steps. */
let lastTrace = null;
const trace = { on: false, comparisons: 0, swaps: 0, steps: [] };

function pushStep(type, i, j, note) {
  if (!trace.on) return;
  trace.steps.push({ type, i, j, note });
}

function runTraced(op, fn) {
  trace.on = true;
  trace.comparisons = 0;
  trace.swaps = 0;
  trace.steps = [];
  try {
    return fn();
  } finally {
    trace.on = false;
    lastTrace = {
      op,
      comparisons: trace.comparisons,
      swaps: trace.swaps,
      steps: trace.steps.slice()
    };
  }
}

function siftUp(i) {
  while (i > 0) {
    const parent = (i - 1) >> 1;
    pushStep('compare', i, parent, `compare [${i}] with parent [${parent}]`);
    if (!higherPriority(state.heap[i], state.heap[parent])) {
      pushStep('stop', i, parent, `[${i}] is in place`);
      break;
    }
    pushStep('swap', i, parent, `swap [${i}] up to [${parent}]`);
    swap(i, parent);
    i = parent;
  }
}

function siftDown(i) {
  const n = state.heap.length;
  for (;;) {
    const left = 2 * i + 1;
    const right = 2 * i + 2;
    let best = i;

    if (left < n) {
      pushStep('compare', left, best, `compare left [${left}] with [${best}]`);
      if (higherPriority(state.heap[left], state.heap[best])) best = left;
    }
    if (right < n) {
      pushStep('compare', right, best, `compare right [${right}] with [${best}]`);
      if (higherPriority(state.heap[right], state.heap[best])) best = right;
    }
    if (best === i) {
      pushStep('stop', i, null, `[${i}] is in place`);
      break;
    }
    pushStep('swap', i, best, `swap [${i}] down to [${best}]`);
    swap(i, best);
    i = best;
  }
}

/* Bottom-up build-heap, O(n). Used after loading persisted data. */
function heapify() {
  for (let i = (state.heap.length >> 1) - 1; i >= 0; i--) siftDown(i);
}

function findIndex(id) {
  return state.heap.findIndex(p => p.id === id);
}

/* -------------------------------------------------------------- mutations */

function registerPatient({ name, age, triage, symptoms, arrivalTime, arrivalSeq }) {
  if (state.heap.length >= MAX_PATIENTS) return -1;
  const patient = {
    id: state.nextId++,
    name,
    age,
    triage,
    symptoms,
    arrivalTime: arrivalTime ?? Date.now(),
    arrivalSeq: arrivalSeq ?? state.nextSeq++
  };
  if (arrivalSeq != null && arrivalSeq >= state.nextSeq) state.nextSeq = arrivalSeq + 1;
  state.heap.push(patient);
  runTraced('insert', () => {
    pushStep('place', state.heap.length - 1, null, `append at [${state.heap.length - 1}]`);
    siftUp(state.heap.length - 1);
  });
  return patient.id;
}

function treatNext() {
  if (state.heap.length === 0) return null;
  const patient = state.heap[0];
  const wait = Math.max(0, Math.floor((Date.now() - patient.arrivalTime) / 1000));
  state.treated += 1;
  state.totalWait += wait;

  const lastIndex = state.heap.length - 1;
  runTraced('extract-min', () => {
    pushStep('root', 0, null, 'take root [0]');
    const last = state.heap.pop();
    if (state.heap.length > 0) {
      state.heap[0] = last;
      pushStep('move', lastIndex, 0, `move last [${lastIndex}] to root [0]`);
      siftDown(0);
    }
  });
  return { patient, wait };
}

function cancelPatient(id) {
  const index = findIndex(id);
  if (index === -1) return null;
  const removed = state.heap[index];
  const lastIndex = state.heap.length - 1;

  runTraced('delete', () => {
    pushStep('remove', index, null, `remove [${index}]`);
    const last = state.heap.pop();
    if (index < state.heap.length) {
      state.heap[index] = last;
      pushStep('move', lastIndex, index, `move last [${lastIndex}] to [${index}]`);
      const up = index > 0 &&
        higherPriority(state.heap[index], state.heap[(index - 1) >> 1]);
      pushStep('note', index, null, up ? 'repair upward' : 'repair downward');
      if (up) siftUp(index);
      else siftDown(index);
    }
  });
  return removed;
}

function updatePriority(id, level) {
  const index = findIndex(id);
  if (index === -1) return null;
  const old = state.heap[index].triage;
  if (old === level) return { old, changed: false };

  state.heap[index].triage = level;
  runTraced('update', () => {
    pushStep('key', index, null, `level ${old} → ${level}`);
    const up = index > 0 &&
      higherPriority(state.heap[index], state.heap[(index - 1) >> 1]);
    pushStep('note', index, null, up ? 'repair upward' : 'repair downward');
    if (up) siftUp(index);
    else siftDown(index);
  });
  return { old, changed: true };
}

/* Copy + repeated extract-min: real heap untouched. O(n log n). */
function priorityOrder() {
  const copy = state.heap.slice();
  const out = [];
  while (copy.length > 0) {
    out.push(copy[0]);
    const last = copy.pop();
    if (copy.length > 0) {
      copy[0] = last;
      let i = 0;
      const n = copy.length;
      for (;;) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let best = i;
        if (l < n && higherPriority(copy[l], copy[best])) best = l;
        if (r < n && higherPriority(copy[r], copy[best])) best = r;
        if (best === i) break;
        const t = copy[i];
        copy[i] = copy[best];
        copy[best] = t;
        i = best;
      }
    }
  }
  return out;
}

function arrivalOrder() {
  return state.heap.slice().sort((a, b) => a.arrivalSeq - b.arrivalSeq || a.id - b.id);
}

function validateHeap() {
  for (let i = 1; i < state.heap.length; i++) {
    if (higherPriority(state.heap[i], state.heap[(i - 1) >> 1])) return false;
  }
  return true;
}

function heapHeight() {
  return state.heap.length === 0 ? 0 : Math.floor(Math.log2(state.heap.length)) + 1;
}

function stats() {
  const now = Date.now();
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let total = 0;
  for (const p of state.heap) {
    counts[p.triage] += 1;
    total += Math.max(0, Math.floor((now - p.arrivalTime) / 1000));
  }
  return {
    count: state.heap.length,
    counts,
    avg: state.heap.length ? Math.floor(total / state.heap.length) : 0,
    critical: counts[1] + counts[2],
    height: heapHeight()
  };
}

/* ----------------------------------------------------------------- helpers */

const esc = (s) => String(s).replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

function formatDuration(seconds) {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}

function waitClass(seconds) {
  if (seconds >= 3600) return 'wait crit';
  if (seconds >= 1800) return 'wait warn';
  return 'wait';
}

function pad2(n) { return String(n).padStart(2, '0'); }

function formatClock(date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

function formatShortTime(date) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

let toastTimer = null;

function hideToast() {
  document.getElementById('toast').classList.remove('show');
}

function toast(message, bad = false, action = null) {
  const el = document.getElementById('toast');
  el.textContent = '';

  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);

  if (action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      hideToast();
      action.fn();
    });
    el.appendChild(btn);
  }

  el.classList.toggle('bad', bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), action ? 6500 : 3200);
}

/* ------------------------------------------------------------ undo + log */

function saveUndo(label) {
  undoState = {
    label,
    heap: state.heap.map(p => ({ ...p })),
    nextId: state.nextId,
    nextSeq: state.nextSeq,
    treated: state.treated,
    totalWait: state.totalWait
  };
  renderUndo();
}

function undo() {
  if (!undoState) {
    toast('Nothing to undo.', true);
    return;
  }
  const label = undoState.label;
  state = {
    heap: undoState.heap.map(p => ({ ...p })),
    nextId: undoState.nextId,
    nextSeq: undoState.nextSeq,
    treated: undoState.treated,
    totalWait: undoState.totalWait
  };
  undoState = null;
  selectedId = null;
  lastTrace = null;
  logOperation('undo', `Restored: ${label}`);
  render();
  toast('Undid the last change.');
}

function logOperation(op, summary, id = null) {
  history.unshift({ time: new Date(), op, summary, id });
  if (history.length > 8) history.length = 8;
  renderHistory();
}

/* ------------------------------------------------------------ persistence */

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      v: 1,
      heap: state.heap,
      nextId: state.nextId,
      nextSeq: state.nextSeq,
      treated: state.treated,
      totalWait: state.totalWait
    }));
  } catch (_) { /* storage unavailable: ignore */ }
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || data.v !== 1 || !Array.isArray(data.heap)) return false;
    if (data.heap.length > MAX_PATIENTS) return false;

    const seen = new Set();
    const heap = [];
    for (const p of data.heap) {
      if (!p || typeof p.id !== 'number' || seen.has(p.id)) return false;
      if (typeof p.name !== 'string' || typeof p.symptoms !== 'string') return false;
      if (!(p.triage >= 1 && p.triage <= 5)) return false;
      if (!(p.age >= 0 && p.age <= 120)) return false;
      seen.add(p.id);
      heap.push({
        id: p.id,
        name: p.name.slice(0, 50),
        age: p.age,
        triage: p.triage,
        symptoms: p.symptoms.slice(0, 100),
        arrivalTime: Number(p.arrivalTime) || Date.now(),
        arrivalSeq: Number(p.arrivalSeq) || 1
      });
    }

    state = {
      heap,
      nextId: Math.max(Number(data.nextId) || 1, ...heap.map(p => p.id + 1)),
      nextSeq: Math.max(Number(data.nextSeq) || 1, ...heap.map(p => p.arrivalSeq + 1)),
      treated: Number(data.treated) || 0,
      totalWait: Number(data.totalWait) || 0
    };
    runTraced('build-heap', () => heapify());
    return true;
  } catch (_) {
    return false;
  }
}

/* ------------------------------------------------------------------ render */

const svg = document.getElementById('tree');
const queueBody = document.getElementById('queue-body');

function matchesFilter(p) {
  if (levelFilter === 'all') return true;
  if (levelFilter === 'critical') return p.triage <= 2;
  if (levelFilter === 'urgent') return p.triage === 3;
  return p.triage >= 4;
}

function renderQueue() {
  const isPriority = order === 'priority';
  const ordered = isPriority ? priorityOrder() : arrivalOrder();
  const term = searchTerm.trim().toLowerCase();

  const searched = term
    ? ordered.filter(p => String(p.id).includes(term) || p.name.toLowerCase().includes(term))
    : ordered;
  const shown = searched.filter(matchesFilter);

  const total = state.heap.length;
  const nextId = state.heap[0]?.id ?? null;

  const empty = document.getElementById('empty-state');
  const tableWrap = document.querySelector('.table-wrap');
  empty.hidden = shown.length !== 0;
  tableWrap.hidden = shown.length === 0;

  if (shown.length === 0) {
    const filtered = total > 0;
    empty.querySelector('.empty-kicker').textContent = filtered ? 'No match' : 'No entries';
    empty.querySelector('h3').textContent = filtered ? 'No patients match' : 'The waiting list is empty';
    empty.querySelector('p').textContent = filtered
      ? 'Try another triage filter or clear the search.'
      : 'Use New patient to register someone, or load the demo list.';
  }

  const now = Date.now();
  queueBody.innerHTML = shown.map((p) => {
    const rank = ordered.indexOf(p) + 1;
    const wait = Math.max(0, Math.floor((now - p.arrivalTime) / 1000));
    const isNext = p.id === nextId;
    const isSelected = p.id === selectedId;
    return `
      <tr data-id="${p.id}" tabindex="0" class="${isNext ? 'is-next' : ''} ${isSelected ? 'is-selected' : ''}">
        <td class="c-rank"><span class="rank">${rank}</span></td>
        <td>
          <div class="patient-cell">
            <div class="patient-line">
              <span class="level-tag l${p.triage}">L${p.triage}</span>
              <strong>${esc(p.name)}</strong>
              <span class="pid">#${p.id}</span>
            </div>
            <small>${p.age} yrs &middot; ${esc(p.symptoms)}</small>
          </div>
        </td>
        <td class="c-priority">
          <span class="badge l${p.triage}"><i></i>${p.triage} &middot; ${LEVEL_NAMES[p.triage]}</span>
        </td>
        <td class="c-wait"><span class="${waitClass(wait)}" data-wait-id="${p.id}">${formatDuration(wait)}</span></td>
        <td class="c-actions">
          <div class="row-actions">
            <button class="icon-btn" type="button" data-action="update" data-id="${p.id}"
                    title="Change triage priority" aria-label="Change priority for ${esc(p.name)}">
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>
            </button>
            <button class="icon-btn danger" type="button" data-action="cancel" data-id="${p.id}"
                    title="Cancel patient" aria-label="Cancel ${esc(p.name)}">
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>
            </button>
          </div>
        </td>
      </tr>`;
  }).join('');

  let status;
  if (term || levelFilter !== 'all') {
    status = `${shown.length} of ${total} ${total === 1 ? 'patient' : 'patients'} shown`;
  } else {
    status = `${total} ${total === 1 ? 'patient' : 'patients'} waiting`;
  }
  document.getElementById('status-line').textContent = status;
  document.getElementById('footer-count').textContent = `${total} / ${MAX_PATIENTS}`;
  document.getElementById('view-note').textContent = isPriority ? 'Treatment order' : 'Arrival order';

  /* counts on the filter chips */
  const counts = { all: total, critical: 0, urgent: 0, minor: 0 };
  for (const p of state.heap) {
    if (p.triage <= 2) counts.critical += 1;
    else if (p.triage === 3) counts.urgent += 1;
    else counts.minor += 1;
  }
  document.querySelectorAll('[data-count]').forEach(el => {
    const key = el.dataset.count;
    if (key in counts) el.textContent = counts[key];
  });

  /* control states */
  document.querySelectorAll('[data-order]').forEach(btn => {
    const active = btn.dataset.order === order;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  document.querySelectorAll('[data-filter]').forEach(btn => {
    const active = btn.dataset.filter === levelFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

function renderTree() {
  const n = state.heap.length;
  const wrap = svg.parentElement;
  const cw = wrap.clientWidth || 760;

  if (n === 0) {
    const H = 260;
    svg.setAttribute('viewBox', `0 0 ${cw} ${H}`);
    svg.setAttribute('width', cw);
    svg.setAttribute('height', H);
    svg.innerHTML = `
      <text x="${cw / 2}" y="${H / 2 - 8}" text-anchor="middle"
            fill="#10241b" font-size="17" font-family="'Instrument Serif', Georgia, serif"
            font-style="italic">The heap is empty</text>
      <text x="${cw / 2}" y="${H / 2 + 16}" text-anchor="middle"
            fill="#879a8f" font-size="10" font-family="'IBM Plex Mono', monospace"
            letter-spacing="1.2">REGISTER A PATIENT TO GROW THE TREE</text>`;
    return;
  }

  const rank = new Array(n);
  let counter = 0;
  (function inorder(i) {
    if (i >= n) return;
    inorder(2 * i + 1);
    rank[i] = counter++;
    inorder(2 * i + 2);
  })(0);

  const maxDepth = Math.floor(Math.log2(n));
  const padX = 34;
  const minSpacing = 36;
  const W = Math.max(cw, (n - 1) * minSpacing + padX * 2);
  const spacing = n > 1 ? (W - padX * 2) / (n - 1) : 0;
  const levelH = 58;
  const top = 40;
  const H = Math.max(240, top + maxDepth * levelH + 64);

  const x = i => n === 1 ? W / 2 : padX + rank[i] * spacing;
  const y = i => top + Math.floor(Math.log2(i + 1)) * levelH;
  const r = Math.max(11, Math.min(18, spacing * 0.42 || 18));

  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('width', W);
  svg.setAttribute('height', H);

  let edges = '';
  let nodes = '';

  for (let i = 1; i < n; i++) {
    const parent = (i - 1) >> 1;
    edges += `<line class="edge" x1="${x(parent)}" y1="${y(parent)}" x2="${x(i)}" y2="${y(i)}"/>`;
  }

  for (let i = 0; i < n; i++) {
    const p = state.heap[i];
    const isRoot = i === 0;
    const isSelected = p.id === selectedId;
    const cx = x(i);
    const cy = y(i);
    const color = `var(--l${p.triage})`;
    nodes += `
      <g class="node-group ${isRoot ? 'root' : ''} ${isSelected ? 'is-selected' : ''}"
         data-id="${p.id}" data-index="${i}" tabindex="0" role="button"
         title="#${p.id} ${esc(p.name)} — level ${p.triage} (${LEVEL_NAMES[p.triage]})"
         aria-label="${p.triage} #${p.id} — ${esc(p.name)}, level ${p.triage}, ${LEVEL_NAMES[p.triage]}">
        <circle class="node-circle" cx="${cx}" cy="${cy}" r="${r}"
                stroke="${color}" fill="${color}" fill-opacity="0.12"/>
        <text class="node-label" aria-hidden="true" x="${cx}" y="${cy}" fill="${color}"
              font-size="${Math.max(9, r * 0.78)}">${p.triage}</text>
        <text class="node-sub" aria-hidden="true" x="${cx}" y="${cy + r + 12}">#${p.id}</text>
      </g>`;
  }

  svg.innerHTML = edges + nodes;
}

function renderArray() {
  const el = document.getElementById('array');
  if (state.heap.length === 0) {
    el.innerHTML = '<span class="hint">Empty array</span>';
    document.getElementById('array-note').textContent = '0 nodes';
    return;
  }
  el.innerHTML = state.heap.map((p, i) => `
    <div class="cell ${i === 0 ? 'root' : ''} ${p.id === selectedId ? 'is-selected' : ''}"
         data-id="${p.id}" data-index="${i}" tabindex="0" role="button"
         aria-label="${i} ${p.triage} — array index ${i}, patient #${p.id}, level ${p.triage}"
         title="#${p.id} ${esc(p.name)}">
      <span class="ci" aria-hidden="true">${i}</span>
      <span class="cv" aria-hidden="true" style="color:var(--l${p.triage})">${p.triage}</span>
    </div>`).join('');
  document.getElementById('array-note').textContent =
    `${state.heap.length} node${state.heap.length === 1 ? '' : 's'}`;
}

function renderInspector() {
  const empty = document.getElementById('inspector-empty');
  const body = document.getElementById('inspector-body');
  const drawer = document.getElementById('inspector');
  const scrim = document.getElementById('drawer-scrim');

  const p = selectedId == null ? null : state.heap.find(x => x.id === selectedId) || null;
  if (selectedId != null && !p) selectedId = null;

  const open = Boolean(p);
  drawer.classList.toggle('is-open', open);
  drawer.setAttribute('aria-hidden', String(!open));
  scrim.classList.toggle('is-open', open);
  document.body.classList.toggle('has-drawer', open);

  if (!p) {
    empty.hidden = false;
    body.hidden = true;
    return;
  }

  empty.hidden = true;
  body.hidden = false;

  const n = state.heap.length;
  const idx = state.heap.indexOf(p);
  const rank = priorityOrder().findIndex(x => x.id === p.id) + 1;
  const wait = Math.max(0, Math.floor((Date.now() - p.arrivalTime) / 1000));
  const left = 2 * idx + 1;
  const right = 2 * idx + 2;
  const children = [];
  if (left < n) children.push(`L [${left}]`);
  if (right < n) children.push(`R [${right}]`);

  document.getElementById('insp-id').textContent = `#${p.id}`;
  document.getElementById('insp-name').textContent = p.name;
  document.getElementById('insp-symptoms').textContent = p.symptoms;
  document.getElementById('insp-level').textContent = `${p.triage} · ${LEVEL_NAMES[p.triage]}`;
  document.getElementById('insp-age').textContent = `${p.age} yrs`;
  document.getElementById('insp-rank').textContent = `${rank} of ${n}`;
  document.getElementById('insp-index').textContent = `[${idx}]`;
  document.getElementById('insp-parent').textContent = idx === 0 ? 'root' : `[${(idx - 1) >> 1}]`;
  document.getElementById('insp-children').textContent = children.length ? children.join(' · ') : 'none';
  document.getElementById('insp-arrived').textContent = formatShortTime(new Date(p.arrivalTime));
  document.getElementById('insp-wait').textContent = formatDuration(wait);
}

function renderStats() {
  const s = stats();
  document.getElementById('stat-waiting').textContent = s.count;
  document.getElementById('stat-critical').textContent = s.critical;
  document.getElementById('stat-avg').textContent = formatDuration(s.avg);
  document.getElementById('stat-height').textContent = s.height;
  document.getElementById('heap-note').textContent =
    s.count === 0 ? 'Empty' : `Height ${s.height}`;

  document.getElementById('ticker-waiting').textContent = s.count;
  document.getElementById('ticker-critical').textContent = s.critical;
  document.getElementById('ticker-avg').textContent = formatDuration(s.avg);
  document.getElementById('ticker-next').textContent =
    state.heap[0] ? `#${state.heap[0].id} ${state.heap[0].name}` : '—';
}

function renderTrace() {
  const stepEl = document.getElementById('trace-steps');
  const replay = document.getElementById('trace-replay');

  if (!lastTrace) {
    document.getElementById('trace-op').textContent = 'idle';
    document.getElementById('trace-detail').textContent = 'no operation yet';
    stepEl.innerHTML =
      '<li class="trace-more">Register or treat a patient to record the comparisons and swaps.</li>';
    replay.disabled = true;
    return;
  }

  const c = lastTrace.comparisons;
  const s = lastTrace.swaps;
  document.getElementById('trace-op').textContent = lastTrace.op;
  document.getElementById('trace-detail').textContent =
    `${c} comparison${c === 1 ? '' : 's'} · ${s} swap${s === 1 ? '' : 's'}`;

  const steps = lastTrace.steps || [];
  const max = 14;
  stepEl.innerHTML = steps.slice(0, max).map((st, i) => `
    <li data-step="${i}">
      <span class="s-i">${pad2(i + 1)}</span>
      <span class="s-${st.type}">${esc(st.note)}</span>
    </li>`).join('') +
    (steps.length > max ? `<li class="trace-more">… ${steps.length - max} more steps</li>` : '');

  replay.disabled = steps.length === 0;
}

/* ----------------------------------------------------------------- next up */

function renderNextUp() {
  const empty = document.getElementById('nextup-empty');
  const body = document.getElementById('nextup-body');
  const p = state.heap[0] || null;

  if (!p) {
    empty.hidden = false;
    body.hidden = true;
    return;
  }

  empty.hidden = true;
  body.hidden = false;

  const level = document.getElementById('nextup-level');
  level.className = `next-level l${p.triage}`;
  level.textContent = p.triage;
  level.title = `Level ${p.triage} · ${LEVEL_NAMES[p.triage]}`;

  document.getElementById('nextup-name').textContent = p.name;
  document.getElementById('nextup-symptoms').textContent =
    `${p.age} yrs · ${p.symptoms}`;
  document.getElementById('nextup-pid').textContent = `#${p.id}`;
  document.getElementById('nextup-triage').textContent = `${p.triage} · ${LEVEL_NAMES[p.triage]}`;
  document.getElementById('nextup-arrived').textContent = formatShortTime(new Date(p.arrivalTime));

  const wait = Math.max(0, Math.floor((Date.now() - p.arrivalTime) / 1000));
  const waitEl = document.getElementById('nextup-wait');
  waitEl.textContent = formatDuration(wait);
  waitEl.className = waitClass(wait).replace('wait', '').trim();
}

/* ---------------------------------------------------------------- mix bar */

function renderMix() {
  const s = stats();
  const bar = document.getElementById('mix-bar');
  const scale = document.getElementById('mix-scale');
  document.getElementById('mix-note').textContent =
    `${s.count} waiting · height ${s.height}`;

  if (s.count === 0) {
    bar.innerHTML = '<span class="mix-empty">Empty queue</span>';
    scale.innerHTML = '<span>Nothing to show</span>';
    return;
  }

  const groups = { 1: 'critical', 2: 'critical', 3: 'urgent', 4: 'minor', 5: 'minor' };

  bar.innerHTML = [1, 2, 3, 4, 5].map(lv => {
    const n = s.counts[lv];
    if (n === 0) return '';
    const pct = (n / s.count) * 100;
    const active = groups[lv] === levelFilter;
    return `<button type="button" class="mix-band b${lv}${active ? ' is-active' : ''}" data-mix="${groups[lv]}"
      style="width:${pct}%" title="L${lv} ${LEVEL_NAMES[lv]} — ${n} waiting"
      aria-pressed="${active}"
      aria-label="Level ${lv} ${LEVEL_NAMES[lv]}, ${n} waiting. Filter the list.">${pct >= 8 ? n : ''}</button>`;
  }).join('');

  scale.innerHTML = [1, 2, 3, 4, 5]
    .filter(lv => s.counts[lv] > 0)
    .map(lv => `<span><i style="background:var(--l${lv})"></i>L${lv} ${s.counts[lv]}</span>`)
    .join('');
}

function renderHistory() {
  const el = document.getElementById('history');
  if (!history.length) {
    el.innerHTML = '<li class="history-empty">No operations yet.</li>';
    return;
  }
  el.innerHTML = history.map(h => {
    const id = h.id == null ? '' : h.id;
    return `
      <li data-id="${id}">
        <span class="h-time">${formatClock(h.time)}</span>
        <span class="h-body"><span class="h-op">${esc(h.op)}</span><span class="h-sum">${esc(h.summary)}</span></span>
        <span class="h-id">${id === '' ? '' : `#${id}`}</span>
      </li>`;
  }).join('');
}

function renderUndo() {
  document.getElementById('undo').disabled = !undoState;
}

function tickClock() {
  const now = new Date();
  document.getElementById('clock').textContent =
    `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  document.getElementById('clock-date').textContent = now.toLocaleDateString(undefined, {
    weekday: 'short', day: '2-digit', month: 'short'
  });
}

function render() {
  if (selectedId != null && !state.heap.some(p => p.id === selectedId)) selectedId = null;
  renderQueue();
  renderTree();
  renderArray();
  renderInspector();
  renderNextUp();
  renderStats();
  renderMix();
  renderTrace();
  renderHistory();
  renderUndo();
  saveState();
}

/* Live refresh of waiting-time cells, once per second. */
function refreshWaits() {
  const now = Date.now();
  document.querySelectorAll('[data-wait-id]').forEach(el => {
    const id = Number(el.dataset.waitId);
    const p = state.heap.find(x => x.id === id);
    if (!p) return;
    const wait = Math.max(0, Math.floor((now - p.arrivalTime) / 1000));
    el.textContent = formatDuration(wait);
    el.className = waitClass(wait);
  });
  renderStats();
  renderInspector();
  renderNextUp();
}

/* --------------------------------------------------------------- selection */

function selectPatient(id) {
  const next = id == null ? null : Number(id);
  if (Number.isNaN(next)) return;
  selectedId = selectedId === next ? null : next;
  render();
}

function flashIndex(i) {
  document.querySelectorAll(`[data-index="${i}"]`).forEach(el => {
    el.classList.remove('is-flash');
    void el.offsetWidth;
    el.classList.add('is-flash');
    setTimeout(() => el.classList.remove('is-flash'), 480);
  });
}

/* --------------------------------------------------------------- replay */

let replayTimers = [];

function replayTrace() {
  if (!lastTrace || !lastTrace.steps.length) return;
  replayTimers.forEach(clearTimeout);
  replayTimers = [];

  const steps = lastTrace.steps.slice(0, 12);
  steps.forEach((st, k) => {
    replayTimers.push(setTimeout(() => {
      flashIndex(st.i);
      if (st.j != null) flashIndex(st.j);
      document.querySelectorAll('#trace-steps li').forEach(li => {
        li.classList.toggle('is-active', Number(li.dataset.step) === k);
      });
    }, k * 450));
  });
  replayTimers.push(setTimeout(() => {
    document.querySelectorAll('#trace-steps li').forEach(li => li.classList.remove('is-active'));
  }, steps.length * 450 + 420));
}

/* Play the recorded sift automatically after a real operation. */
function autoReplay() {
  if (!lastTrace || !lastTrace.steps.length) return;
  setTimeout(replayTrace, 160);
}

/* --------------------------------------------------------------- actions */

function clearFormError() {
  const el = document.getElementById('form-error');
  if (!el) return;
  el.textContent = '';
  el.hidden = true;
}

function showFormError(message) {
  const el = document.getElementById('form-error');
  if (el) {
    el.textContent = message;
    el.hidden = false;
  }
  toast(message, true);
}

function addPatient(event) {
  event.preventDefault();
  clearFormError();

  if (state.heap.length >= MAX_PATIENTS) {
    showFormError('The waiting list is full (100 patients). Treat or cancel someone first.');
    return;
  }

  const name = document.getElementById('name').value.trim();
  const age = Number(document.getElementById('age').value);
  const triage = Number(document.getElementById('triage').value);
  const symptoms = document.getElementById('symptoms').value.trim();

  if (name.length < 2 || name.length > 50) {
    showFormError('Enter a name of 2–50 characters.');
    return;
  }
  if (!Number.isInteger(age) || age < 0 || age > 120) {
    showFormError('Enter an age from 0 to 120.');
    return;
  }
  if (!(triage >= 1 && triage <= 5)) {
    showFormError('Choose a triage level from 1 to 5.');
    return;
  }
  if (symptoms.length < 3 || symptoms.length > 100) {
    showFormError('Describe the symptoms in 3–100 characters.');
    return;
  }

  saveUndo('registration');

  const id = registerPatient({ name, age, triage, symptoms });
  document.getElementById('register-form').reset();
  document.getElementById('triage').value = '3';
  document.getElementById('intake-dialog').close();

  selectedId = null;
  logOperation('insert', `#${id} ${name} · L${triage}`, id);
  render();

  const idx = state.heap.findIndex(p => p.id === id);
  if (idx >= 0) flashIndex(idx);
  autoReplay();

  const rank = priorityOrder().findIndex(p => p.id === id) + 1;
  toast(`Registered #${id} ${name} — priority ${rank} of ${state.heap.length}.`, false, {
    label: 'Undo',
    fn: undo
  });
}

function handleTreat() {
  if (state.heap.length === 0) {
    toast('The waiting queue is empty.', true);
    return;
  }

  saveUndo('treat next');

  const result = treatNext();
  if (!result) return;

  const { patient, wait } = result;
  logOperation('extract', `#${patient.id} ${patient.name} · L${patient.triage} · waited ${formatDuration(wait)}`, patient.id);
  selectedId = null;
  render();

  if (state.heap.length > 0) flashIndex(0);
  autoReplay();
  toast(`Treating #${patient.id} ${patient.name} (L${patient.triage}) — waited ${formatDuration(wait)}.`, false, {
    label: 'Undo',
    fn: undo
  });
}

function handleCancel(id) {
  const p = state.heap.find(x => x.id === id);
  if (!p) return;
  if (!window.confirm(`Cancel patient #${p.id} ${p.name} (level ${p.triage})?`)) return;

  saveUndo('cancellation');

  cancelPatient(id);
  if (selectedId === id) selectedId = null;
  logOperation('delete', `#${p.id} ${p.name} · L${p.triage}`, p.id);
  render();
  autoReplay();
  toast(`Cancelled #${p.id} ${p.name}.`, false, {
    label: 'Undo',
    fn: undo
  });
}

function handleUpdate(id) {
  const p = state.heap.find(x => x.id === id);
  if (!p) return;

  const dialog = document.getElementById('priority-dialog');
  dialog.dataset.id = String(id);
  document.getElementById('dialog-name').textContent = `#${p.id} ${p.name}`;
  document.getElementById('dialog-current').textContent = `${p.triage} · ${LEVEL_NAMES[p.triage]}`;
  document.getElementById('dialog-level').value = String(p.triage);
  dialog.showModal();
}

function applyUpdate(event) {
  event.preventDefault();
  const dialog = document.getElementById('priority-dialog');
  const id = Number(dialog.dataset.id);
  const level = Number(document.getElementById('dialog-level').value);

  const previousUndo = undoState;
  saveUndo('priority update');

  const result = updatePriority(id, level);
  dialog.close();

  if (!result) {
    undoState = previousUndo;
    renderUndo();
    return;
  }
  if (!result.changed) {
    undoState = previousUndo;
    renderUndo();
    toast('Priority unchanged.', true);
    return;
  }

  selectedId = id;
  logOperation('update', `#${id} L${result.old} → L${level}`, id);
  render();

  const idx = state.heap.findIndex(p => p.id === id);
  if (idx >= 0) flashIndex(idx);
  autoReplay();

  const rank = priorityOrder().findIndex(p => p.id === id) + 1;
  toast(`Priority ${result.old} → ${level}. New rank ${rank} of ${state.heap.length}.`, false, {
    label: 'Undo',
    fn: undo
  });
}

function seedDemo(notify = true) {
  state = { heap: [], nextId: 1, nextSeq: 1, treated: 0, totalWait: 0 };
  const now = Date.now();
  const demo = [
    { name: 'Meera Iyer',    age: 34, triage: 3, symptoms: 'Severe migraine and vomiting',    ago: 26 },
    { name: 'Arjun Nair',    age: 52, triage: 2, symptoms: 'Crushing chest pain, sweating',   ago: 18 },
    { name: 'Dev Patel',     age: 61, triage: 1, symptoms: 'Cardiac arrest, unresponsive',    ago: 3 },
    { name: 'Fatima Khan',   age: 28, triage: 3, symptoms: 'Deep cut on forearm, bleeding',   ago: 24 },
    { name: 'Rohan Das',     age: 45, triage: 4, symptoms: 'Ankle sprain with swelling',      ago: 41 },
    { name: 'Sneha Rao',     age: 7,  triage: 2, symptoms: 'High fever with febrile seizure', ago: 12 },
    { name: 'Vikram Singh',  age: 70, triage: 1, symptoms: 'Stroke symptoms, facial droop',   ago: 1 },
    { name: 'Ananya Bose',   age: 23, triage: 5, symptoms: 'Mild sore throat',                ago: 55 },
    { name: 'Kabir Menon',   age: 38, triage: 3, symptoms: 'Severe abdominal pain',           ago: 20 }
  ];

  demo.forEach(d => {
    registerPatient({
      name: d.name,
      age: d.age,
      triage: d.triage,
      symptoms: d.symptoms,
      arrivalTime: now - d.ago * 60000
    });
  });

  searchTerm = '';
  levelFilter = 'all';
  order = 'priority';
  selectedId = null;
  document.getElementById('search').value = '';
  if (notify) toast(`Loaded ${demo.length} demo patients.`);
  render();
}

function loadDemo() {
  if (state.heap.length > 0 &&
      !window.confirm('Replace the current queue with demo patients?')) return;
  saveUndo('demo reload');
  history = [];
  seedDemo(false);
  logOperation('load', '9 demo records');
  render();
  toast('Loaded 9 demo patients.', false, { label: 'Undo', fn: undo });
}

function resetAll() {
  if (state.heap.length > 0 &&
      !window.confirm('Clear the queue and start over?')) return;
  saveUndo('clear list');
  state = { heap: [], nextId: 1, nextSeq: 1, treated: 0, totalWait: 0 };
  searchTerm = '';
  levelFilter = 'all';
  order = 'priority';
  selectedId = null;
  lastTrace = null;
  document.getElementById('search').value = '';
  logOperation('reset', 'Waiting list cleared');
  render();
  toast('Queue cleared.', false, { label: 'Undo', fn: undo });
}

function verifyHeap() {
  const result = document.getElementById('verify-result');
  const ok = validateHeap();
  const n = state.heap.length;
  if (n === 0) {
    result.textContent = 'The queue is empty.';
    result.className = 'verify-result';
    toast('The queue is empty.');
    return;
  }
  if (ok) {
    result.textContent = `Heap property holds for all ${n} ${n === 1 ? 'patient' : 'patients'}.`;
    result.className = 'verify-result ok';
    toast(`Heap verified — all ${n} ${n === 1 ? 'patient' : 'patients'} in order.`);
  } else {
    result.textContent = 'Heap property is broken.';
    result.className = 'verify-result fail';
    toast('Heap property is broken.', true);
  }
}

/* ------------------------------------------------------------------ views */

function activateView(name, focusTab = false) {
  document.querySelectorAll('[data-view]').forEach(btn => {
    const active = btn.dataset.view === name;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
    btn.tabIndex = active ? 0 : -1;
    if (active && focusTab) btn.focus();
  });
  document.querySelectorAll('.view').forEach(view => {
    view.hidden = view.id !== `view-${name}`;
  });
  if (name === 'heap') requestAnimationFrame(renderTree);
}

document.querySelectorAll('[data-view]').forEach(btn => {
  btn.addEventListener('click', () => activateView(btn.dataset.view));
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const tabs = [...document.querySelectorAll('[data-view]')];
    const i = tabs.indexOf(btn);
    const step = e.key === 'ArrowRight' ? 1 : -1;
    const next = tabs[(i + step + tabs.length) % tabs.length];
    activateView(next.dataset.view, true);
  });
});

/* ---------------------------------------------------------------- intake */

const intakeDialog = document.getElementById('intake-dialog');

function openIntake() {
  clearFormError();
  if (!intakeDialog.open) intakeDialog.showModal();
  requestAnimationFrame(() => document.getElementById('name').focus());
}

function closeIntake() {
  if (intakeDialog.open) intakeDialog.close();
}

document.getElementById('new-patient').addEventListener('click', openIntake);
document.querySelectorAll('[data-open-intake]').forEach(btn => {
  btn.addEventListener('click', openIntake);
});
document.getElementById('intake-close').addEventListener('click', closeIntake);
document.getElementById('intake-cancel').addEventListener('click', closeIntake);
['name', 'age', 'triage', 'symptoms'].forEach(id => {
  const el = document.getElementById(id);
  el.addEventListener('input', clearFormError);
  el.addEventListener('change', clearFormError);
});

/* ----------------------------------------------------------------- wiring */

document.getElementById('register-form').addEventListener('submit', addPatient);
document.getElementById('treat').addEventListener('click', handleTreat);
document.getElementById('nextup-treat').addEventListener('click', handleTreat);
document.getElementById('demo').addEventListener('click', loadDemo);
document.getElementById('reset').addEventListener('click', resetAll);
document.getElementById('verify').addEventListener('click', verifyHeap);
document.getElementById('undo').addEventListener('click', undo);
document.getElementById('trace-replay').addEventListener('click', replayTrace);

document.getElementById('insp-update').addEventListener('click', () => {
  if (selectedId != null) handleUpdate(selectedId);
});
document.getElementById('insp-cancel').addEventListener('click', () => {
  if (selectedId != null) handleCancel(selectedId);
});
document.getElementById('insp-close').addEventListener('click', () => {
  selectedId = null;
  render();
});
document.getElementById('drawer-scrim').addEventListener('click', () => {
  selectedId = null;
  render();
});

document.getElementById('search').addEventListener('input', (e) => {
  searchTerm = e.target.value;
  renderQueue();
});

document.querySelectorAll('[data-order]').forEach(btn => {
  btn.addEventListener('click', () => {
    order = btn.dataset.order;
    renderQueue();
  });
});

document.querySelectorAll('[data-filter]').forEach(btn => {
  btn.addEventListener('click', () => {
    levelFilter = btn.dataset.filter;
    renderQueue();
    renderMix();
  });
});

/* Clicking a band in the priority mix filters the ledger and jumps to it. */
document.getElementById('mix-bar').addEventListener('click', (e) => {
  const band = e.target.closest('button[data-mix]');
  if (!band) return;
  levelFilter = levelFilter === band.dataset.mix ? 'all' : band.dataset.mix;
  renderQueue();
  renderMix();
  activateView('board');
  setTimeout(() => {
    document.getElementById('ledger').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 40);
});

queueBody.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (btn) {
    const id = Number(btn.dataset.id);
    if (btn.dataset.action === 'cancel') handleCancel(id);
    if (btn.dataset.action === 'update') handleUpdate(id);
    return;
  }
  const row = e.target.closest('tr[data-id]');
  if (row) selectPatient(row.dataset.id);
});

queueBody.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  if (e.target.closest('button')) return;
  const row = e.target.closest('tr[data-id]');
  if (!row) return;
  e.preventDefault();
  selectPatient(row.dataset.id);
});

svg.addEventListener('click', (e) => {
  const node = e.target.closest('g[data-id]');
  if (node) selectPatient(node.dataset.id);
});

svg.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const node = e.target.closest('g[data-id]');
  if (!node) return;
  e.preventDefault();
  selectPatient(node.dataset.id);
});

document.getElementById('array').addEventListener('click', (e) => {
  const cell = e.target.closest('.cell[data-id]');
  if (cell) selectPatient(cell.dataset.id);
});

document.getElementById('array').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const cell = e.target.closest('.cell[data-id]');
  if (!cell) return;
  e.preventDefault();
  selectPatient(cell.dataset.id);
});

document.getElementById('history').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-id]');
  if (!li || li.dataset.id === '') return;
  const id = Number(li.dataset.id);
  if (state.heap.some(p => p.id === id)) {
    selectedId = id;
    render();
  } else {
    toast(`Patient #${id} is no longer in the waiting list.`, true);
  }
});

document.getElementById('dialog-form').addEventListener('submit', applyUpdate);
document.getElementById('dialog-cancel').addEventListener('click', () => {
  document.getElementById('priority-dialog').close();
});
document.getElementById('dialog-close').addEventListener('click', () => {
  document.getElementById('priority-dialog').close();
});

document.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
  if (document.querySelector('dialog[open]')) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
    return;
  }

  switch (e.key) {
    case '/':
      e.preventDefault();
      activateView('board');
      setTimeout(() => document.getElementById('search').focus(), 30);
      break;
    case '?':
      e.preventDefault();
      document.getElementById('keys-dialog').showModal();
      break;
    case 'Escape':
      if (selectedId != null) {
        selectedId = null;
        render();
      }
      break;
    default:
      break;
  }

  switch (e.key.toLowerCase()) {
    case 'n':
      e.preventDefault();
      openIntake();
      break;
    case 't':
      e.preventDefault();
      handleTreat();
      break;
    case 'v':
      e.preventDefault();
      activateView('heap');
      setTimeout(verifyHeap, 40);
      break;
    case 'u':
      e.preventDefault();
      undo();
      break;
    default:
      break;
  }
});

window.addEventListener('resize', () => {
  clearTimeout(window.__treeResize);
  window.__treeResize = setTimeout(renderTree, 120);
});

/* ------------------------------------------------------------------- boot */

(function boot() {
  tickClock();

  const restored = loadState();
  if (restored) {
    logOperation('restore', `${state.heap.length} saved records`);
    render();
  } else {
    history = [];
    seedDemo(false);
    logOperation('load', '9 demo records');
    render();
  }

  setInterval(refreshWaits, 1000);
  setInterval(tickClock, 1000);
})();
