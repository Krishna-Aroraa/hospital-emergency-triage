# Hospital Emergency Triage System

**A priority queue implemented as a hand-written binary min-heap — in C11.**

**1BAI303 — Data Structures and Applications · Capstone AAT**

A menu-driven C program that decides **which emergency patient is treated next**. Patients are ranked by triage severity; patients with the same severity are treated in arrival order (FIFO). The heap is written from scratch — no STL, no `std::priority_queue`, no library collection. Only the C standard library is used for text, files and time.

A companion **website** mirrors the same comparator and heap operations so the structure can be demonstrated live in a browser. The root page is a short landing page; the staff waiting-list workspace and heap view live one click away.

**Live site (home):** https://krishna-aroraa.github.io/hospital-emergency-triage/  
**Live workspace:** https://krishna-aroraa.github.io/hospital-emergency-triage/app.html  
**Repository:** https://github.com/Krishna-Aroraa/hospital-emergency-triage

![Triage Ledger landing page](docs/screenshot_home.jpg)

---

## 1. The problem

An emergency department does not treat patients in the order they walk in. A patient with chest pain or heavy bleeding must be seen before a patient with a sprained ankle, even if the ankle patient arrived first. Doing this manually is error-prone: the desk has to remember who is most critical, re-rank patients when a condition gets worse, and still be fair to people who have been waiting a long time.

The program models the **waiting room** as a priority queue:

- Every patient gets a triage level from **1 (most critical)** to **5 (least critical)**.
- `Treat next` always removes the patient with the **smallest triage number**.
- If two patients have the same triage level, the one who **arrived first** is treated first.
- The charge nurse can **update** a patient's level when their condition changes, **cancel** a patient who leaves, and **search** for a patient by ID.
- The queue can be **saved to disk** and **loaded again**, so a shift change does not lose the waiting list.

### Triage levels used

| Level | Label | Typical target (illustrative) |
|---:|---|---|
| 1 | Resuscitation (critical) | Immediate |
| 2 | Emergent | Within 10 minutes |
| 3 | Urgent | Within 30 minutes |
| 4 | Less urgent | Within 60 minutes |
| 5 | Non-urgent | Within 120 minutes |

> The time targets are illustrative for the demo; real triage protocols are hospital-specific.

---

## 2. Why a priority queue (min-heap)?

The operation performed most often is **“who is next?”**, and the operation that must be fast during a surge is **“add this patient.”** A binary min-heap gives both in **O(log n)** time, with **O(1)** peek and **O(n)** memory.

### Why not another structure?

| Alternative | Insert | Get next patient | Why it is a poor fit |
|---|---:|---:|---|
| Unsorted array | O(1) | O(n) | Finding the most critical patient scans the whole queue every time. |
| Sorted array | O(n) | O(1) | Registration shifts up to `n` elements during a mass-casualty surge. |
| Unsorted linked list | O(1) | O(n) | Same scan problem; extra pointer overhead. |
| Binary search tree (unbalanced) | O(log n) avg, O(n) worst | O(log n) avg, O(n) worst | Can degenerate into a chain; a balanced tree needs much more code. |
| Hash table | O(1) | O(n) | Excellent for lookup by ID, but it has **no ordering**, so it cannot find the most critical patient. |
| Plain FIFO queue | O(1) | O(1) | Ignores severity completely — unsafe for triage. |
| **Binary min-heap** | **O(log n)** | **O(log n)** | **Best fit:** simple, in-place, cache-friendly, and the canonical priority-queue structure. |

### Why a *min*-heap?

Level **1** is the most critical, so the smallest key must come out first. A min-heap keeps the minimum at the root. (A max-heap would work only if we inverted the level numbers, e.g. `6 - level`, which is less readable.)

### Stability: the FIFO tie-break

A heap is **not stable**: two patients with the same triage level could come out in either order. A real triage desk requires fairness, so each patient also stores an `arrivalSeq` number. The comparison is:

1. smaller `triage` level wins;
2. if levels are equal, smaller `arrivalSeq` wins (earlier arrival);
3. if both are equal, smaller `id` wins (defensive final tie-break).

This is implemented in `higher_priority()`:

```c
static bool higher_priority(const Patient *a, const Patient *b) {
    if (a->triage != b->triage)         return a->triage < b->triage;
    if (a->arrivalSeq != b->arrivalSeq) return a->arrivalSeq < b->arrivalSeq;
    return a->id < b->id;
}
```

### What we give up

Search, update and cancel by ID are **O(n)** because the heap is ordered by priority, not by ID. With a maximum of 100 waiting patients this is easily fast enough, and it keeps the core structure pure. A production version could add a separate ID → heap-index hash table (written by hand) to make those operations faster; see **Future work**.

---

## 3. How the heap works

A binary min-heap is a **complete binary tree** stored in an array:

```
                 [0] Rohan  (level 1)
                /                  \
        [1] Aarav (level 2)    [2] Meera (level 3)
           /        \
   [3] Ananya      [4] Vikram
      (level 3)      (level 4)

Array:  index 0     1      2      3       4
        value Rohan  Aarav  Meera  Ananya  Vikram
```

Index formulas (0-based):

- parent of `i` = `(i - 1) / 2`
- left child of `i` = `2 * i + 1`
- right child of `i` = `2 * i + 2`

**Insert:** place the new patient at the end of the array, then **sift up** while the patient has higher priority than its parent.

**Treat next (extract-min):** take the root, move the last element to the root, then **sift down** while a child has higher priority.

**Update priority:** change the level in place, then sift **up** if the patient became more critical, otherwise sift **down**.

**Cancel:** find the patient, replace it with the last element, then repair the heap by sifting up or down.

**Show waiting list:** copy the heap and repeatedly extract the minimum from the copy. The real heap is not modified. This is effectively **heapsort** and runs in **O(n log n)**.

**Load from file:** read every record into a temporary array, then run a **bottom-up build-heap** in **O(n)** instead of inserting one by one.

### The core, in C

```c
static void sift_up(TriageQueue *q, int i) {
    while (i > 0) {
        int parent = (i - 1) / 2;
        if (!higher_priority(&q->heap[i], &q->heap[parent])) break;
        swap_patients(&q->heap[i], &q->heap[parent]);
        i = parent;
    }
}

static void sift_down(TriageQueue *q, int i) {
    for (;;) {
        int left  = 2 * i + 1;
        int right = 2 * i + 2;
        int best  = i;
        if (left  < q->count && higher_priority(&q->heap[left],  &q->heap[best])) best = left;
        if (right < q->count && higher_priority(&q->heap[right], &q->heap[best])) best = right;
        if (best == i) break;
        swap_patients(&q->heap[i], &q->heap[best]);
        i = best;
    }
}
```

---

## 4. Operations and time complexity

Let `n` be the number of patients currently waiting (maximum 100).

| # | Operation | Menu | How it works | Time | Extra space |
|---:|---|---|---|---:|---:|
| 1 | Register patient (insert) | 1 | Append at end, sift up | **O(log n)** | O(1) |
| 2 | Treat next patient (extract-min) | 2 | Read root, move last element to root, sift down | **O(log n)** | O(1) |
| 3 | Peek at next patient | 3 | Read root | **O(1)** | O(1) |
| 4 | Search by ID | 4 | Linear scan of the array | **O(n)** | O(1) |
| 5 | Update triage level | 5 | Linear scan, change key, sift up/down | **O(n)** | O(1) |
| 6 | Cancel patient | 6 | Linear scan, move last element, repair heap | **O(n)** | O(1) |
| 7 | Show waiting list in priority order | 7 | Copy heap, repeated extract-min | **O(n log n)** | O(n) |
| 8 | Show internal heap array + tree | 8 | Array traversal, recursive tree print | **O(n)** | O(log n) stack |
| 9 | Statistics | 9 | One pass over the array | **O(n)** | O(1) |
| 10 | Save queue to file | 10 | One pass, write records | **O(n)** | O(1) |
| 11 | Load queue from file | 11 | Parse records, bottom-up `heapify` | **O(n)** | O(n) |
| 12 | Verify heap invariant | 12 | Check every parent/child pair | **O(n)** | O(1) |
| — | Space used by the queue | — | Fixed array of 100 patients | **O(n)** | — |

The height of a complete binary tree with `n` nodes is `⌊log₂ n⌋`, and each sift visits at most one node per level — hence `O(log n)`.

---

## 5. Companion website

The `docs/` folder contains the static site. It is **not** a replacement for the graded C program; it is the presentation layer for the demo.

- `docs/index.html` — the **home page**: deep hospital green, a clinical red waiting board, the project summary and the entry points.
- `docs/app.html` — the **staff workspace**: a calm waiting-list board with a next-patient card, a searchable list, a quick intake form and a full heap view.

**Live home:** https://krishna-aroraa.github.io/hospital-emergency-triage/  
**Live workspace:** https://krishna-aroraa.github.io/hospital-emergency-triage/app.html

The workspace is built around the two questions staff actually ask: *who is next?* and *who is waiting?* The next patient is a single card; everything else is one click away. Clinical green carries the chrome, white cards carry the data, and red is reserved for the one urgent action.

![Staff waiting-list workspace](docs/screenshot_web.jpg)

What it does:

- **Next patient card** for the root of the heap — level, name, age, arrival time, waiting time and a one-click *Treat this patient* button.
- **Waiting list** with live waiting times, treatment/arrival order toggle, triage filter chips, ID/name search, and per-row amend/cancel actions. The next patient is highlighted in the list.
- **Quick intake** — *New patient* opens a short form with inline validation; a successful registration goes straight into the heap.
- **Patient record drawer** — click any row (or any node in Heap view) to open the full record: symptoms, arrival, waiting time, rank, array index, parent and children.
- **Heap view** — the same queue as a clickable binary tree and array, with the L1–L5 priority mix, live stats and a heap-invariant check.
- **Sift record** — every insert, extract, update and delete records its comparisons, swaps and steps; the steps can be replayed and the affected nodes flash in the tree and array.
- **Undo** — the last operation can be undone from the toast, the top bar or `Ctrl+Z`.
- **Keyboard shortcuts** — `N` new, `T` treat, `/` search, `V` verify, `U` undo, `?` help.

The comparator, `sift_up`, `sift_down`, `heapify`, insert, extract-min, update, delete and the FIFO tie-break are all re-implemented in `docs/app.js` with the same rules as the C code. The queue is persisted to `localStorage`; *Load demo* reseeds nine patients and *Clear list* gives a clean queue.

### Run the website locally

1. Open a terminal in the repository root (the folder containing `README.md` and `docs/`).
2. Start a static server:

```bash
python -m http.server 8000
```

3. Open the **home page** at <http://localhost:8000/docs/>.
4. Click **Open the staff workspace**, or go directly to <http://localhost:8000/docs/app.html>.

If you do not have Python, any static server works (for example `npx serve docs` or the VS Code Live Server extension). You can also double-click `docs/index.html` and use the *Open the staff workspace* button; a local server is recommended because some browsers restrict `localStorage` on `file://`, which is what keeps the queue between refreshes.

The site is ready for **GitHub Pages**: publish the `docs/` folder (Settings → Pages → Deploy from branch → `/docs`). The root URL serves the home page; the visualizer is at `/app.html`.

---

## 6. Sample run

The screenshots below are rendered from the real console output of `triage.exe`.

### Main menu and registration

![Main menu and registration](docs/screenshot_menu.png)

### Waiting list in priority order

![Waiting list](docs/screenshot_queue.png)

### Heap array and tree (DSA view)

![Heap array and tree](docs/screenshot_heap.png)

### Statistics

![Statistics](docs/screenshot_stats.png)

A longer annotated transcript is in [`docs/sample_run.txt`](docs/sample_run.txt); the raw captured session is in [`docs/raw_session.txt`](docs/raw_session.txt).

### What the demo shows

1. **Rohan Das** (level 1, road accident) is registered first and stays at the root.
2. **Aarav Sharma** (level 2, chest pain) is next.
3. **Meera Iyer** and **Ananya Rao** both have level 3; the earlier arrival (Meera) comes first — the FIFO tie-break.
4. **Vikram Singh** (level 4) waits behind all level-3 patients.
5. Treating the root moves the last element to the root and sifts down; the tree and array views show the repair.
6. Save → load restores the queue, including IDs and arrival order, and rebuilds the heap in `O(n)`.

---

## 7. Build and run

### Requirements

- A C11 (or newer) compiler. The project was compiled and tested with **GCC 16.2.0** using `-std=c11`.
- No external libraries and no build system are required.

### Windows (MinGW / w64devkit / MSYS2)

```bat
gcc -std=c11 -O2 -Wall -Wextra -pedantic hospital_triage.c -o triage.exe
triage.exe
```

### Linux / macOS

```bash
gcc -std=c11 -O2 -Wall -Wextra -pedantic hospital_triage.c -o triage
./triage
```

### Using the Makefile

```bash
make          # build
make run      # build and run
make test     # run the built-in heap self-tests
make clean    # remove the executable
```

### Command-line options

```text
--no-color   disable ANSI colours and screen clearing
--self-test  run the built-in heap tests and exit
--help       show help
```

The program creates `triage_data.txt` in the **current working directory** when you choose *Save queue to file*.

### IDE

- **VS Code:** install the C/C++ extension, open the folder, and use the integrated terminal with the commands above.
- **Code::Blocks / Dev-C++:** create an empty C project, add `hospital_triage.c`, build and run.

---

## 8. Project structure

```
.
├── hospital_triage.c            # complete C11 program (heap + menu + file I/O)
├── Makefile                     # build / run / test helper
├── README.md                    # this file
├── AI_LOG.md                    # AI usage log (required deliverable)
├── docs/
│   ├── index.html               # landing page (green / red home page)
│   ├── app.html                 # staff waiting list + heap view
│   ├── home.css                 # landing-page styles
│   ├── style.css                # workspace styles
│   ├── app.js                   # same comparator + heap, in JavaScript
│   ├── favicon.svg
│   ├── sample_run.txt           # annotated console transcript
│   ├── raw_session.txt          # real captured console output
│   ├── screenshot_home.jpg      # landing page
│   ├── screenshot_web.jpg       # staff workspace
│   ├── screenshot_menu.png
│   ├── screenshot_queue.png
│   ├── screenshot_heap.png
│   └── screenshot_stats.png
└── .gitignore
```

---

## 9. Edge cases handled

| Edge case | Behaviour |
|---|---|
| **Empty queue** | Peek/treat/display/stats print a clear “queue is empty” message; no crash. |
| **Full queue** | Capacity is 100; registration is refused with a “Queue is FULL” message. |
| **Patient not found** | Search/update/cancel print “No patient found with ID …”. |
| **Duplicate ID** | IDs are auto-generated and unique; loading a file with a duplicate ID is rejected with a line-numbered error. |
| **Invalid menu choice** | Non-numeric input and out-of-range numbers are rejected and re-prompted. |
| **Invalid age** | Must be a whole number from 0 to 120. |
| **Invalid triage level** | Must be a whole number from 1 to 5. |
| **Invalid name** | Must be 2–50 letters/spaces/`.`/`-`/`'`; digits and `|` are rejected. |
| **Invalid symptoms** | Must be 3–100 characters and cannot contain `|` or control characters. |
| **Same triage level** | FIFO tie-break by `arrivalSeq`; verified in testing. |
| **Cancel root / last element** | Last element replaces the removed one; heap is repaired by sift-up or sift-down. |
| **Corrupt / malformed file** | Load parses into a temporary queue; on error the current queue is left untouched. |
| **Duplicate / invalid values in file** | Rejected with a line-numbered error. |
| **Input stream closed (Ctrl+Z / Ctrl+D)** | Program exits gracefully. |

---

## 10. Testing performed

Compiled with:

```text
gcc (GCC) 16.2.0
-std=c11 -O2 -Wall -Wextra -pedantic
```

The source compiles with **no warnings**.

### Built-in self-tests

`triage.exe --self-test` runs 25 assertions over the heap core:

```text
[PASS] empty: queue_is_empty
[PASS] empty: peek returns false
[PASS] empty: treat returns false
[PASS] empty: heap valid
[PASS] insert: size is 5
[PASS] insert: IDs are 1..5
[PASS] insert: heap valid
[PASS] peek: level 1 is next
[PASS] extract: severity + FIFO order
[PASS] extract: queue empty
[PASS] update: finds patient
[PASS] update: heap valid
[PASS] update: patient is root
[PASS] update: rank is 1
[PASS] cancel: root removed
[PASS] cancel: size is 2
[PASS] cancel: heap valid
[PASS] cancel: missing ID returns false
[PASS] full: size is 100
[PASS] full: 101st refused
[PASS] full: heap valid
[PASS] save: file written
[PASS] load: file read
[PASS] load: heap valid
[PASS] load: level 1 is next

SELF-TEST: 25 passed, 0 failed.
```

### Scripted console tests

Ten end-to-end scenarios were driven through the real menu:

| Test | Result |
|---|---|
| Empty queue: peek, treat, display, heap, stats, verify | Pass |
| Main scenario: 4 patients, FIFO, update up/down, search, cancel, save | Pass |
| Load saved queue and continue | Pass |
| Invalid menu/age/triage/name/symptoms input | Pass |
| Full queue (100 patients, 101st refused) | Pass |
| Cancel the root of the heap | Pass |
| IDs continue correctly after load | Pass |
| Duplicate ID in saved file is rejected | Pass |
| Malformed saved file is rejected safely | Pass |
| Priority order and tie-break (earlier arrival first) | Pass |

### Web visualizer checks

- Comparator, FIFO tie-break and heap validity were checked in the browser for inserts, extracts, updates and cancels.
- The 101st registration is refused.
- The invariant button reports **PASS** after every mutation.

---

## 11. Team

> **Group of 2–3 as required by the brief.** Replace the placeholders with your registered names and USNs before submitting.

| Name | USN | Role |
|---|---|---|
| Krishna Arora | `[USN]` | Heap core (`sift_up`/`sift_down`), extract-min, C port, testing, repository |
| `[Teammate 2]` | `[USN]` | Console UI, input validation, save/load, live demo |
| `[Teammate 3]` | `[USN]` | Web visualizer, README, AI log, complexity notes, viva preparation |

**Every member must be able to explain every line.** The viva map below is a starting point.

---

## 12. Viva map — where each concept lives

| Concept | Function / location | What to say |
|---|---|---|
| Priority comparison | `higher_priority` | Level first, then arrival sequence, then ID. |
| Sift up | `sift_up` | New/improved element bubbles up; at most `log n` swaps. |
| Sift down | `sift_down` | Root/last element bubbles down to restore the heap property. |
| Build heap | `heapify` | Bottom-up, `O(n)`, used after loading a file. |
| Insert | `register_patient` | Append, sift up, `O(log n)`. |
| Extract-min | `treat_next` | Root is the most critical; move last to root, sift down. |
| Peek | `peek_patient` | Read `heap[0]`, `O(1)`. |
| Update key | `update_priority` | Change level, sift up if more critical, else sift down. |
| Arbitrary delete | `cancel_patient` | Replace with last, repair heap. |
| Heapsort / ordered view | `get_priority_order` | Copy, repeated extract-min, `O(n log n)`. |
| Invariant check | `validate_heap` | For every `i > 0`, `priority(i) ≤ priority(parent(i))`. |
| Persistence | `save_to_file` / `load_from_file` | Pipe-delimited text; validate and rebuild the heap. |
| Edge cases | `read_int`, `read_line`, `is_valid_name`, `is_valid_symptoms`, `load_from_file` | Range checks, non-numeric input, empty/full/not-found/duplicate. |
| Web mirror | `docs/app.js` | Same comparator and sift functions in JavaScript. |

---

## 13. AI usage

This project was built with an AI coding assistant as a pair programmer. The full log — tool, model, prompts, what the AI produced, what was reviewed/changed, and the team sign-off — is in [`AI_LOG.md`](AI_LOG.md).

In short:

- The AI helped draft the heap implementation, menu flow, validation, tests, the C port, the web visualizer, and this README.
- The team compiled the code, ran the test scenarios, reviewed the logic, and is responsible for explaining every line in the viva.
- **No STL container or `std::priority_queue` is used for the core structure.** The heap is a plain array of `Patient` records with hand-written `sift_up` / `sift_down`.

---

## 14. Future work

- Add a hand-written **hash table** mapping patient ID → heap index, making search/update/cancel **O(1)** expected (plus `O(log n)` sift).
- Maintain **separate queues per triage level** and rotate fairly between levels.
- Store data in a **database** instead of a text file.
- Add **audit logs** (who changed which priority and when) for hospital accountability.
- Add **unit tests** with a small hand-written test harness.
- Add **keyboard shortcuts** and **screen-reader labels** to the web visualizer.

---

## 15. Submission checklist

- [x] Source code (`hospital_triage.c`) with hand-written min-heap
- [x] `README.md` with problem, justification, complexity, sample run, team
- [x] `AI_LOG.md`
- [x] Companion website: landing page (`docs/index.html`) + visualizer (`docs/app.html`)
- [x] Builds cleanly with `-Wall -Wextra -pedantic`
- [x] 25 built-in self-tests + 10 scripted console tests pass
- [ ] Replace team name/USN placeholders
- [ ] Register the group and topic with the instructor
- [ ] Push the repository **before** the second-last lab session
- [ ] Rehearse the live demo and viva

> The presentation deck was intentionally skipped at the team's request; the web visualizer and the live console demo replace it.

---

*1BAI303 · Data Structures and Applications · Capstone AAT · 2025 Scheme · Odd Semester 2026–27*
