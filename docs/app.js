/* ---------------------------------------------------------------------------
   Triage//Heap — companion visualizer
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

/* Instrumentation: counts comparisons and swaps for the last mutation. */
let lastTrace = null;
const trace = { on: false, comparisons: 0, swaps: 0 };

function runTraced(op, fn) {
  trace.on = true;
  trace.comparisons = 0;
  trace.swaps = 0;
  try {
    return fn();
  } finally {
    trace.on = false;
    lastTrace = { op, comparisons: trace.comparisons, swaps: trace.swaps };
  }
}

function siftUp(i) {
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (!higherPriority(state.heap[i], state.heap[parent])) break;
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
    if (left < n && higherPriority(state.heap[left], state.heap[best])) best = left;
    if (right < n && higherPriority(state.heap[right], state.heap[best])) best = right;
    if (best === i) break;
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
  runTraced('insert', () => siftUp(state.heap.length - 1));
  return patient.id;
}

function treatNext() {
  if (state.heap.length === 0) return null;
  const patient = state.heap[0];
  const wait = Math.max(0, Math.floor((Date.now() - patient.arrivalTime) / 1000));
  state.treated += 1;
  state.totalWait += wait;

  const last = state.heap.pop();
  if (state.heap.length > 0) {
    state.heap[0] = last;
    runTraced('extract-min', () => siftDown(0));
  }
  return { patient, wait };
}

function cancelPatient(id) {
  const index = findIndex(id);
  if (index === -1) return null;
  const removed = state.heap[index];
  const last = state.heap.pop();
  if (index < state.heap.length) {
    state.heap[index] = last;
    runTraced('delete', () => {
      const parent = (index - 1) >> 1;
      if (index > 0 && higherPriority(state.heap[index], state.heap[parent])) {
        siftUp(index);
      } else {
        siftDown(index);
      }
    });
  }
  return removed;
}

function updatePriority(id, level) {
  const index = findIndex(id);
  if (index === -1) return null;
  const old = state.heap[index].triage;
  if (old === level) return { old, changed: false };
  state.heap[index].triage = level;
  runTraced('update', () => {
    const parent = (index - 1) >> 1;
    if (index > 0 && higherPriority(state.heap[index], state.heap[parent])) {
      siftUp(index);
    } else {
      siftDown(index);
    }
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
      // inline sift-down on the copy
      let i = 0;
      const n = copy.length;
      for (;;) {
        const l = 2 * i + 1, r = 2 * i + 2;
        let best = i;
        if (l < n && higherPriority(copy[l], copy[best])) best = l;
        if (r < n && higherPriority(copy[r], copy[best])) best = r;
        if (best === i) break;
        const t = copy[i]; copy[i] = copy[best]; copy[best] = t;
        i = best;
      }
    }
  }
  return out;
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

/* --------------------------------------------------------------- helpers */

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

let toastTimer = null;
function toast(message, bad = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.toggle('bad', bad);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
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

/* ---------------------------------------------------------------- render */

const svg = document.getElementById('tree');
const queueBody = document.getElementById('queue-body');

function renderQueue() {
  const ordered = priorityOrder();
  const term = searchTerm.trim();
  const shown = term
    ? ordered.filter(p => String(p.id).includes(term) ||
        p.name.toLowerCase().includes(term.toLowerCase()))
    : ordered;

  document.getElementById('empty-state').hidden = ordered.length !== 0;
  document.querySelector('.table-wrap').hidden = ordered.length === 0;

  const now = Date.now();
  queueBody.innerHTML = shown.map((p, i) => {
    const rank = ordered.indexOf(p) + 1;
    const wait = Math.max(0, Math.floor((now - p.arrivalTime) / 1000));
    const isNext = rank === 1;
    return `
      <tr data-id="${p.id}" class="${isNext ? 'is-next' : ''}">
        <td class="c-rank"><span class="rank">${rank}</span></td>
        <td class="c-id"><span class="pid">#${p.id}</span></td>
        <td>
          <div class="patient-cell">
            <strong><span class="level-tag l${p.triage}">L${p.triage}</span>${esc(p.name)}</strong>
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

  const countEl = document.getElementById('status-line');
  countEl.textContent = term
    ? `${shown.length} of ${ordered.length} patient(s) match`
    : ordered.length === 1 ? '1 patient waiting' : `${ordered.length} patients waiting`;

  document.getElementById('footer-count').textContent = `${state.heap.length} / ${MAX_PATIENTS}`;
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
            fill="#3a332a" font-size="16" font-family="'Instrument Serif', Georgia, serif"
            font-style="italic">The heap is empty</text>
      <text x="${cw / 2}" y="${H / 2 + 16}" text-anchor="middle"
            fill="#6f6453" font-size="10" font-family="'IBM Plex Mono', monospace"
            letter-spacing="1.2">REGISTER A PATIENT TO GROW THE TREE</text>`;
    return;
  }

  // In-order rank gives evenly spaced, non-overlapping x positions.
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
  const top = 34;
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
    const cx = x(i);
    const cy = y(i);
    const color = `var(--l${p.triage})`;
    const label = r >= 14 ? p.triage : `${p.triage}`;
    nodes += `
      <g class="node-group ${isRoot ? 'root' : ''}">
        <title>#${p.id} ${esc(p.name)} — level ${p.triage} (${LEVEL_NAMES[p.triage]})</title>
        <circle class="node-circle" cx="${cx}" cy="${cy}" r="${r}"
                stroke="${color}" fill="${color}" fill-opacity="0.12"/>
        <text class="node-label" x="${cx}" y="${cy}" fill="${color}"
              font-size="${Math.max(9, r * 0.78)}">${label}</text>
        <text class="node-sub" x="${cx}" y="${cy + r + 12}">#${p.id}</text>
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
    <div class="cell ${i === 0 ? 'root' : ''}" title="#${p.id} ${esc(p.name)}">
      <span class="ci">${i}</span>
      <span class="cv" style="color:var(--l${p.triage})">${p.triage}</span>
    </div>`).join('');
  document.getElementById('array-note').textContent =
    `${state.heap.length} node${state.heap.length === 1 ? '' : 's'}`;
}

function renderStats() {
  const s = stats();
  document.getElementById('stat-waiting').textContent = s.count;
  document.getElementById('stat-critical').textContent = s.critical;
  document.getElementById('stat-avg').textContent = formatDuration(s.avg);
  document.getElementById('stat-height').textContent = s.height;
  document.getElementById('heap-note').textContent =
    s.count === 0 ? 'root = next patient' : `root = next patient · height ${s.height}`;
}

function renderTrace() {
  const el = document.getElementById('trace');
  if (!lastTrace) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  document.getElementById('trace-op').textContent = lastTrace.op;
  const c = lastTrace.comparisons;
  const s = lastTrace.swaps;
  document.getElementById('trace-detail').textContent =
    `${c} comparison${c === 1 ? '' : 's'} · ${s} swap${s === 1 ? '' : 's'}`;
}

function render() {
  renderQueue();
  renderTree();
  renderArray();
  renderStats();
  renderTrace();
  saveState();
}

/* Live refresh of only the waiting-time cells, once per second. */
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
}

/* --------------------------------------------------------------- actions */

function addPatient(event) {
  event.preventDefault();
  if (state.heap.length >= MAX_PATIENTS) {
    toast('Queue is full (100 patients). Treat or cancel someone first.', true);
    return;
  }

  const name = document.getElementById('name').value.trim();
  const age = Number(document.getElementById('age').value);
  const triage = Number(document.getElementById('triage').value);
  const symptoms = document.getElementById('symptoms').value.trim();

  if (name.length < 2 || name.length > 50) {
    toast('Name must be 2-50 characters.', true);
    return;
  }
  if (!Number.isInteger(age) || age < 0 || age > 120) {
    toast('Age must be a whole number from 0 to 120.', true);
    return;
  }
  if (!(triage >= 1 && triage <= 5)) {
    toast('Choose a triage level from 1 to 5.', true);
    return;
  }
  if (symptoms.length < 3 || symptoms.length > 100) {
    toast('Symptoms must be 3-100 characters.', true);
    return;
  }

  const id = registerPatient({ name, age, triage, symptoms });
  document.getElementById('register-form').reset();
  document.getElementById('triage').value = '3';
  document.getElementById('name').focus();

  const rank = priorityOrder().findIndex(p => p.id === id) + 1;
  toast(`Registered #${id} ${name} — priority ${rank} of ${state.heap.length}.`);
  render();
}

function handleTreat() {
  const result = treatNext();
  if (!result) {
    toast('The waiting queue is empty.', true);
    return;
  }
  const { patient, wait } = result;
  toast(`Treating #${patient.id} ${patient.name} (L${patient.triage}) — waited ${formatDuration(wait)}.`);
  render();
}

function handleCancel(id) {
  const p = state.heap.find(x => x.id === id);
  if (!p) return;
  if (!window.confirm(`Cancel patient #${p.id} ${p.name} (level ${p.triage})?`)) return;
  cancelPatient(id);
  toast(`Cancelled #${p.id} ${p.name}.`);
  render();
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
  const result = updatePriority(id, level);
  dialog.close();
  if (!result) return;
  if (!result.changed) {
    toast('Priority unchanged.', true);
  } else {
    const rank = priorityOrder().findIndex(p => p.id === id) + 1;
    toast(`Priority ${result.old} → ${level}. New rank ${rank} of ${state.heap.length}.`);
  }
  render();
}

function seedDemo(notify = true) {
  state = { heap: [], nextId: 1, nextSeq: 1, treated: 0, totalWait: 0 };
  const now = Date.now();
  const demo = [
    { name: 'Meera Iyer',    age: 34, triage: 3, symptoms: 'Severe migraine and vomiting',       ago: 26 },
    { name: 'Arjun Nair',    age: 52, triage: 2, symptoms: 'Crushing chest pain, sweating',      ago: 18 },
    { name: 'Dev Patel',     age: 61, triage: 1, symptoms: 'Cardiac arrest, unresponsive',       ago: 3 },
    { name: 'Fatima Khan',   age: 28, triage: 3, symptoms: 'Deep cut on forearm, bleeding',      ago: 24 },
    { name: 'Rohan Das',     age: 45, triage: 4, symptoms: 'Ankle sprain with swelling',         ago: 41 },
    { name: 'Sneha Rao',     age: 7,  triage: 2, symptoms: 'High fever with febrile seizure',    ago: 12 },
    { name: 'Vikram Singh',  age: 70, triage: 1, symptoms: 'Stroke symptoms, facial droop',      ago: 1 },
    { name: 'Ananya Bose',   age: 23, triage: 5, symptoms: 'Mild sore throat',                   ago: 55 },
    { name: 'Kabir Menon',   age: 38, triage: 3, symptoms: 'Severe abdominal pain',              ago: 20 }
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
  document.getElementById('search').value = '';
  if (notify) toast(`Loaded ${demo.length} demo patients.`);
  render();
}

function loadDemo() {
  if (state.heap.length > 0 &&
      !window.confirm('Replace the current queue with demo patients?')) return;
  seedDemo(true);
}

function resetAll() {
  if (state.heap.length > 0 &&
      !window.confirm('Clear the queue and start over?')) return;
  state = { heap: [], nextId: 1, nextSeq: 1, treated: 0, totalWait: 0 };
  searchTerm = '';
  document.getElementById('search').value = '';
  toast('Queue cleared.');
  render();
}

function verifyHeap() {
  const result = document.getElementById('verify-result');
  const ok = validateHeap();
  const n = state.heap.length;
  if (n === 0) {
    result.textContent = 'The heap is empty — nothing to verify.';
    result.className = 'verify-result';
    return;
  }
  if (ok) {
    result.textContent = `PASS — heap property holds for all ${n} node(s), height ${heapHeight()}.`;
    result.className = 'verify-result ok';
  } else {
    result.textContent = 'FAIL — the heap property is broken!';
    result.className = 'verify-result fail';
  }
}

/* ----------------------------------------------------------------- wiring */

document.getElementById('register-form').addEventListener('submit', addPatient);
document.getElementById('treat').addEventListener('click', handleTreat);
document.getElementById('demo').addEventListener('click', loadDemo);
document.getElementById('reset').addEventListener('click', resetAll);
document.getElementById('verify').addEventListener('click', verifyHeap);

document.getElementById('search').addEventListener('input', (e) => {
  searchTerm = e.target.value;
  renderQueue();
});

queueBody.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const id = Number(btn.dataset.id);
  if (btn.dataset.action === 'cancel') handleCancel(id);
  if (btn.dataset.action === 'update') handleUpdate(id);
});

document.getElementById('dialog-form').addEventListener('submit', applyUpdate);
document.getElementById('dialog-cancel').addEventListener('click', () => {
  document.getElementById('priority-dialog').close();
});

window.addEventListener('resize', () => {
  clearTimeout(window.__treeResize);
  window.__treeResize = setTimeout(renderTree, 120);
});

/* ------------------------------------------------------------------- boot */

(function boot() {
  const restored = loadState();
  if (restored) {
    render();
  } else {
    seedDemo(false);   // first visit: show a populated heap immediately
  }
  setInterval(refreshWaits, 1000);
})();
