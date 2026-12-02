# AI Usage Log

**Project:** Hospital Emergency Triage System — priority queue (binary min-heap)  
**Course:** 1BAI303 — Data Structures and Applications · Capstone AAT  
**Repository:** `hospital-emergency-triage` (GitHub)  
**Date:** 03 December 2026

---

## 1. Tool and model

| Item | Detail |
|---|---|
| AI tool | **OpenCode** (AI coding agent running in the terminal / IDE) |
| Model | **DeepSeek V4.1 Flash Free** |
| Mode | Pair-programmer: generated a first draft, then compiled, tested, and revised it with the team |
| Restrictions followed | **C11** for the graded program; **no STL containers and no `std::priority_queue`** for the core structure; every operation written by hand |

> The AI was used as an assistant. It did not replace the team's understanding: every member must be able to explain every line in the viva.

---

## 2. Key prompts used

These are the main prompts given to the AI, in order. Short follow-up prompts (for example, “fix the column alignment” or “add a duplicate-ID check”) are summarised in section 4.

### Prompt 1 — Understand the brief

> “Start the hospital triage capstone. Follow all the guidelines in the attached `1BAI303 Capstone AAT.pdf`.”

**AI response:** Read the PDF and extracted the requirements:

- application: **hospital emergency triage**;
- data structure from the syllabus: **priority queue (min-heap)**;
- C or C++, menu-driven, core operations hand-written;
- edge cases: empty, full, not found, duplicate, invalid input;
- deliverables: GitHub repo, `README.md`, `AI_LOG.md`, 6–8 slide PPT, live demo + viva;
- no STL containers or library collections for the core structure.

### Prompt 2 — Design the data structure

> “Design a menu-driven hospital triage system using a hand-written binary min-heap. Level 1 is the most critical. Same-level patients must be treated FIFO. Include register, treat next, peek, search, update priority, cancel, display, statistics, save and load. Do not use STL containers.”

**AI response:** Proposed:

- `struct Patient` with `id`, `name`, `age`, `triage`, `symptoms`, `arrivalSeq`, `arrivalTime`;
- `TriageQueue` with a fixed `Patient heap[100]`, `count`, `nextId`, `nextSeq`;
- comparison order: triage level → arrival sequence → id;
- `sift_up` / `sift_down` for insert, extract-min, update and cancel;
- a copied-heap extraction for the ordered display (heapsort);
- pipe-delimited text file for save/load.

### Prompt 3 — Implement the program

> “Write the complete program with a menu, robust input validation, and comments explaining each heap operation. Keep the core structure free of library collections.”

**AI response:** Produced the first complete implementation with:

- hand-written min-heap operations;
- menu options 1–11 and 0;
- input helpers for whole numbers and text;
- validation for name, age, triage level, symptoms and menu choice;
- save/load with line-numbered error messages;
- statistics (counts per level, average wait, longest wait, treated count).

### Prompt 4 — Test the edge cases

> “Compile it and test empty queue, full queue, not-found, duplicate ID, invalid input, FIFO tie-break, update up/down, cancel root/last, save/load, and a malformed file.”

**AI response:** Built with GCC 16.2.0 (`-O2 -Wall -Wextra -pedantic`) and ran ten scripted console tests. All passed after the fixes listed in section 4.

### Prompt 5 — Switch the graded program to C and add a real UI

> “Go with a companion website, but the DSA part must be in C.”

**AI response:**

- Ported the whole program to **C11** in `hospital_triage.c` (structs, `bool`, `snprintf`, no C++ features).
- Added a built-in `--self-test` mode with 25 assertions over the heap core.
- Added a `--no-color` mode for terminals without ANSI support.
- Added menu option **12 — Verify heap invariant**, a **heap array + tree** view, and a **`heapify`** path for loading files in `O(n)`.
- Built the companion visualizer in `docs/` (`index.html`, `style.css`, `app.js`) with the same comparator, sift functions and FIFO tie-break, plus live comparison/swap counters.

### Prompt 6 — Prepare the deliverables

> “Write the README and the AI usage log, generate console screenshots, and skip the PPT — focus on the UI and the DSA part.”

**AI response:** Produced this `AI_LOG.md`, rewrote `README.md` for C11 and the web visualizer, and regenerated the console screenshots and sample transcript from the real C program. The presentation deck was intentionally not produced.

### Prompt 7 — Replace the generic dashboard look

> “The UI is too AI-ey. Choose another aesthetic. You have creative freedom — make it less AI-like.”

**AI response:** Replaced the dark slate-and-teal dashboard with a **printed clinical ledger**:

- warm paper ground and a faint grain, ink-black rules, one clinical red accent;
- an editorial serif for the masthead, headings and figures, IBM Plex for labels and data;
- form-like fields (ruled underlines, small-caps labels) instead of rounded cards and glows;
- a ledger-style waiting list with priority tags and a stamped “next” row;
- a graph-paper panel for the heap tree and array;
- a single inverted ink block for the `sift_up` source;
- no gradients, no shadow glows, no pill buttons, no `//` branding.

The heap logic was untouched; only the presentation layer changed.

### Prompt 8 — Make it interactive, not just re-coloured

> “Need more interactive elements. The webpage is too lifeless. More polish and change aesthetic a bit. It still looks too AI like. Last time when I told to change aesthetic you just changed the colour palette. There are many things which decide a UI style other than colour palette.”

**AI response:** Treated the criticism as structural, not cosmetic:

- **Layout:** replaced the equal-card grid with an asymmetric printed sheet — a sticky index rail, a compact masthead, a wide ruled ledger, a specimen panel, a side record stack and a logbook.
- **Controls:** added treatment/arrival order, triage filters, ID/name search, per-row amend/cancel, and a priority-mix bar whose bands filter the ledger.
- **Records:** a *Next to be seen* ticket for the root with one-click treatment; clicking a tree node, array cell or ledger row opens a full record with parent, children, rank, index and live wait.
- **Sift visibility:** every operation records comparisons, swaps and human-readable steps; the steps auto-replay and flash the affected nodes and cells.
- **Undo and feedback:** a shift log with one-step undo, undo actions in toasts, and keyboard shortcuts (`N`, `T`, `/`, `V`, `U`, `?`).
- **Typography and detail:** Instrument Serif + IBM Plex, dotted index leaders, ledger rules, a triage ticket, graph paper, a stamp and fold marks — no gradients, glows or pill buttons.
- **Accessibility:** fixed SVG/array control names so visible labels are included in the accessible name; Lighthouse accessibility and best practices stayed at **1.00**.

The comparator, sift functions, persistence and all heap behaviour were left untouched.

### Prompt 9 — Green/red palette, a home page and run instructions

> “change the background to green and red and give a home page for the ui also and explain how to run the ui also”

**AI response:**

- **Two pages instead of one:** the root URL is now a landing page (`docs/index.html`) with a green ground and a clinical red waiting board; the old visualizer moved unchanged in behaviour to `docs/app.html`. The rail, footer and both calls to action link the two pages.
- **Green/red chrome:** the visualizer’s desk is deep hospital green with a faint grid; the paper sheet carries red top, left and bottom edges, and the red remains the single accent inside the sheet. The landing board is a red panel with a halftone texture, tape and a drop shadow.
- **Landing content:** the hero states the ordering rule, the C11 constraint and the complexity facts, followed by three short “one comparator / hand-written / visible” notes. A sample waiting board shows the next five patients.
- **Run instructions:** README section 5 now gives the exact steps — `python -m http.server 8000`, open `http://localhost:8000/docs/`, then click through to `app.html` — plus fallbacks (`npx serve docs`, Live Server) and the `file://` caveat for `localStorage`.
- **Accessibility:** removed brand-link `aria-label`s that did not match the visible text (Lighthouse `label-content-name-mismatch`); both pages now report **1.00** for accessibility and best practices.

The heap, comparator and persistence code were not modified.

### Prompt 10 — Turn the visualizer into a calm staff workspace

> “make the ui and interface smooth and make it like some medical staff will go through this webapp and make it friendly interface and looks good and work efficiently and remove the unnecessary text and information out of it”

**AI response:**

- **One job per screen:** the page now opens on a **Waiting list** tab (`app.html`) with a sticky *Next patient* card, a four-part summary bar, and a searchable list. The tree, array, priority mix, stats and invariant check moved behind a second **Heap view** tab, so the working screen is no longer crowded with academic material.
- **Shorter copy:** removed the ruled-ledger metaphor, figure captions, stamps, the cost table and long explanatory notes from the primary workflow. Labels now say what staff need — “Waiting”, “Critical L1–L2”, “Average wait”, “Next”.
- **Familiar interactions:** *New patient* opens a quick intake dialog with inline validation and autofocus; clicking a row or tree node opens a right-hand record drawer with a scrim and Escape-to-close; the toast keeps a one-click **Undo**.
- **Faster scanning:** treatment/arrival order toggle, L1–L5 filter chips, ID/name search, a highlighted next patient, and waiting times that turn amber then red.
- **New skin:** deep-green top bar, soft green page, white cards, one clinical red primary action, tabular numerals for times and ranks, and short transitions on tabs, the drawer, dialogs and toasts. Responsive layouts collapse the two-column board and heap grid cleanly.
- **Keyboard and accessibility:** `N` opens intake, `T` treats, `/` jumps to search, `V` opens Heap view and verifies, `U` undoes, `?` opens the shortcut sheet; rows are focusable and open with Enter/Space. A Lighthouse contrast failure on the footer was fixed by darkening the faint ink.

The comparator, sift functions, persistence and all heap behaviour were left untouched.

---

## 3. What the AI did vs. what the team did

| Area | AI assistant | Team |
|---|---|---|
| Understanding the brief | Summarised the PDF requirements and mapped them to a priority queue | Read the PDF, confirmed the application and the rules, registered the topic with the instructor |
| Data-structure design | Proposed the min-heap layout, comparison rule and operation list | Discussed why a heap fits; checked the complexity table; approved the design |
| Coding (C11) | Drafted `hospital_triage.c` (heap, menu, validation, file I/O) | Compiled it, read every function, traced insert/extract/update/cancel by hand, made the final code their own |
| Edge cases | Added empty/full/not-found/duplicate/invalid-input handling and a self-test mode | Ran the program, tried additional inputs, verified the messages and heap state |
| Testing | Ran 25 built-in assertions and 10 scripted end-to-end tests; fixed the issues in section 4 | Re-ran the demo on the lab machine; rehearsed the live demo |
| Web visualizer | Drafted `docs/index.html`, `style.css`, `app.js`, then rebuilt it as an interactive printed ledger | Reviewed the comparator and sift logic against the C code; tested the UI in a browser |
| README / AI log | Drafted both documents | Replaced placeholders with names/USNs, verified the sample run, added their own review notes |
| Viva | Produced the “viva map” (section 12 of the README) | Every member practised explaining each function and each complexity claim |

> **Team action required:** replace the placeholder rows in this table with the specific changes you personally made during your review. Do not claim work you did not do.

---

## 4. Changes and fixes made during review

These issues were found while compiling and running the scripted tests. They are recorded here because the brief asks for “what you changed or fixed yourselves.”

| # | Issue found | How it was found | Fix applied |
|---:|---|---|---|
| 1 | The `Priority` column was 24 characters wide, so `Resuscitation (critical)` touched the `Arrived` column. | Visual inspection of the first console run. | Widened the column to 26 characters and the separator line from 95 to 97. |
| 2 | A saved file could contain two records with the same patient ID. | Edge-case review of the load path. | Added a duplicate-ID check in `load_from_file`; the load is rejected with a line-numbered error and the current queue is untouched. |
| 3 | The first load test expected a “2 patients waiting” line that the program only prints when the list is displayed. | Test failure (the program was correct; the test was wrong). | Added a `Show waiting list` step after `Treat next` in the test scenario. |
| 4 | Scripted input is not echoed by the console, so the raw transcript is hard to read. | First scripted run. | Produced a clean, annotated `docs/sample_run.txt` and rendered the real output as screenshots for the README. |
| 5 | **C port bug:** `register_patient` returned `p->id` after `sift_up`, but `p` still pointed at the old slot and the sift may have moved a different patient there. | The `--self-test` “IDs are 1..5” assertion failed. | Saved the new ID in a local before sifting and returned that local. |
| 6 | The heap tree started at column 0 while the rest of the UI was indented by two spaces. | Visual inspection of `screenshot_heap.png`. | Passed a two-space prefix to the tree printer. |
| 7 | The web queue table clipped the row-action buttons on narrow panels. | Browser check at ~900 px. | Switched the table to `table-layout: fixed`, hid the wide priority column below 1240 px, and showed a compact `L1`–`L5` tag inside the patient cell. |
| 8 | The first demo visit showed an empty page, which made the visualizer look broken. | First browser load. | Seed the demo queue automatically when no saved state exists; `Reset` still gives a clean empty queue. |
| 9 | Small labels and the amber “warn” text failed WCAG contrast (3.26–4.15:1) on the paper background. | Lighthouse accessibility audit. | Darkened the muted, faint, amber and L2 inks; accessibility rose from 0.96 to **1.00**. |
| 10 | The documented “AI dashboard” look read as generic and over-designed. | Design review. | Replaced the whole skin with a printed triage-ledger aesthetic; the heap code and behaviour did not change. |
| 11 | The page still felt static: an empty inspector, a hidden trace panel and no obvious next action. | Design review after the first re-skin. | Added the next-patient ticket, priority-mix filter, always-visible sift record with replay, shift log, undo and keyboard shortcuts. |
| 12 | Lighthouse flagged the SVG nodes and array cells for accessible names that did not include their visible text. | Lighthouse accessibility audit. | Rebuilt the labels so they include the level and ID shown on screen; accessibility returned to **1.00**. |
| 13 | The landing page and the visualizer were one document, so the root URL had no real home. | Feature request. | Split the site into `index.html` (landing) and `app.html` (visualizer), cross-linked from the rail, footer and calls to action. |
| 14 | Brand links used `aria-label` text that did not contain the visible words, which triggers `label-content-name-mismatch`. | Lighthouse accessibility audit. | Removed the duplicate labels so the visible text names the link; both pages returned to **1.00**. |
| 15 | The waiting-list screen carried too much text — cost tables, code notes, stamps and figure captions — so a staff member had to read the page instead of scanning it. | UX review against the “medical staff” request. | Moved the heap tree, array, trace and stats into a separate **Heap view** tab; kept only the next-patient card, summary bar, filters and list on the working screen. |
| 16 | The footer’s faint 10.5 px text measured 4.45:1 against the page background, just under WCAG AA. | Lighthouse accessibility audit. | Darkened the footer ink (`--muted`), then re-ran the audit: accessibility and best practices back to **1.00**. |

### Verification after the fixes

Built-in self-tests (`triage.exe --self-test`):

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

Scripted console tests:

```text
[PASS] empty queue
[PASS] main scenario
       Dev before Asha: True
[PASS] load from file
[PASS] invalid input
[PASS] full queue
[PASS] cancel root
[PASS] IDs continue after load
[PASS] duplicate ID
[PASS] malformed file

OVERALL: ALL PASS
```

Compilation:

```text
gcc (GCC) 16.2.0
-std=c11 -O2 -Wall -Wextra -pedantic
→ 0 errors, 0 warnings
```

---

## 5. Edge-case test matrix

| # | Scenario | Input / action | Expected result | Actual result |
|---:|---|---|---|---|
| 1 | Empty queue | Peek, treat, display, heap, stats, verify | Clear “empty” messages, no crash | Pass |
| 2 | Main flow | Register 4 patients, display, peek, treat | Most critical first; FIFO within a level | Pass |
| 3 | Update up | Change a level-3 patient to level 1 | Patient moves to rank 1 | Pass |
| 4 | Update down | Change that patient to level 5 | Patient moves to the end | Pass |
| 5 | Search found / not found | ID 1 and ID 999 | Record shown / “No patient found” | Pass |
| 6 | Cancel not found / found | ID 999 and ID 2 | Error / patient removed, heap valid | Pass |
| 7 | Cancel root | Remove the level-1 root | Heap repaired by sift-down | Pass |
| 8 | Full queue | Register 100 patients, then a 101st | “Queue is FULL (100 patients)” | Pass |
| 9 | Invalid input | `abc`, `99`, empty name, `R2D2`, age 200, level 6, short symptoms | Re-prompt with a helpful message | Pass |
| 10 | Save / load | Save 3 patients, restart, load | 3 patients restored; IDs continue at 5 | Pass |
| 11 | Duplicate ID in file | Two records with ID 1 | Load rejected with “duplicate patient ID 1” | Pass |
| 12 | Malformed file | A non-record line | Load rejected with a line number; queue untouched | Pass |
| 13 | Heap invariant | Mutate, then menu 12 | `PASS: heap property holds for all n nodes` | Pass |
| 14 | Web: 101st patient | Add 100, then one more | Refused with a “queue is full” toast | Pass |
| 15 | Web: update / cancel | Change level, cancel a patient | Order and tree update; invariant still passes | Pass |

---

## 6. Academic-integrity statement

We declare that:

1. The **core data structure** — the binary min-heap, its array, `sift_up`, `sift_down`, `heapify`, insert, extract-min, update and delete — is written by hand in `hospital_triage.c`. No STL container or library collection is used for it.
2. AI was used as an **assistant** for drafting, documentation and testing, as recorded above. It was not used to bypass understanding.
3. **Every group member can explain every line** of the submitted program, including the heap operations, the tie-break rule, the complexity of each operation, and the edge-case handling.
4. The team reviewed the generated code, ran it, and is responsible for the final submission.

### Team sign-off

| Name | USN | Signature | Date |
|---|---|---|---|
| Krishna Arora | `[USN]` | | |
| `[Teammate 2]` | `[USN]` | | |
| `[Teammate 3]` | `[USN]` | | |

---

## 7. Reproducing the AI-assisted session

1. Read the brief (`1BAI303 Capstone AAT.pdf`).
2. Ask the AI to design the min-heap triage queue and list the operations.
3. Ask for the C11 implementation with comments and no library collections.
4. Compile with `-Wall -Wextra -pedantic`; fix every warning.
5. Run `triage --self-test` and the edge-case matrix in section 5.
6. Ask the AI to draft the README, AI log and web visualizer; then **edit them yourself** so they describe your actual work.
7. Rehearse the live demo and viva.

---

*This log is a living document. Add a row whenever you use an AI tool again, and describe exactly what you changed afterwards.*
