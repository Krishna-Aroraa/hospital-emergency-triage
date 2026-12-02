/*
 * ---------------------------------------------------------------------------
 *  Hospital Emergency Triage System
 *  Data Structure : Priority Queue implemented as a binary MIN-HEAP
 *  Language       : C11  (no STL, no library collections for the core)
 *  Course         : 1BAI303 - Data Structures and Applications
 *
 *  Priority rule
 *  -------------
 *  Triage level 1 is the most critical, level 5 the least critical.
 *  Lower level number  ->  higher priority.
 *  Same triage level   ->  earlier arrival is treated first (FIFO).
 *
 *  The heap (array, sift-up, sift-down, insert, extract-min, update,
 *  delete, build-heap) is written from scratch in this file.
 * ---------------------------------------------------------------------------
 */

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include <time.h>
#include <stdbool.h>

#ifdef _WIN32
#define NOMINMAX
#include <windows.h>
#ifndef ENABLE_VIRTUAL_TERMINAL_PROCESSING
#define ENABLE_VIRTUAL_TERMINAL_PROCESSING 0x0004
#endif
#else
#include <unistd.h>
#endif

#define MAX_PATIENTS 100
#define MIN_TRIAGE   1
#define MAX_TRIAGE   5
#define NAME_LEN     64
#define SYMPTOM_LEN  128
#define LINE_LEN     512
#define DATA_FILE    "triage_data.txt"

/* ------------------------------------------------------------------------- */
/*  Optional ANSI colour + console helpers                                   */
/* ------------------------------------------------------------------------- */

static const char *C_RESET = "";
static const char *C_BOLD  = "";
static const char *C_DIM   = "";
static const char *C_RED   = "";
static const char *C_GREEN = "";
static const char *C_YELLOW= "";
static const char *C_BLUE  = "";
static const char *C_CYAN  = "";
static const char *C_WHITE = "";
static const char *C_GRAY  = "";

static bool g_console = false;
static bool g_color   = false;

static bool stdout_is_console(void) {
#ifdef _WIN32
    HANDLE h = GetStdHandle(STD_OUTPUT_HANDLE);
    if (h == INVALID_HANDLE_VALUE) return false;
    DWORD mode = 0;
    return GetConsoleMode(h, &mode) != 0;
#else
    return isatty(fileno(stdout)) != 0;
#endif
}

static bool enable_ansi(void) {
#ifdef _WIN32
    HANDLE h = GetStdHandle(STD_OUTPUT_HANDLE);
    if (h == INVALID_HANDLE_VALUE) return false;
    DWORD mode = 0;
    if (!GetConsoleMode(h, &mode)) return false;
    return SetConsoleMode(h, mode | ENABLE_VIRTUAL_TERMINAL_PROCESSING) != 0;
#else
    return true;
#endif
}

static void init_ui(bool forcePlain) {
    g_console = stdout_is_console();
    g_color = false;
    if (forcePlain || !g_console || !enable_ansi()) return;

    g_color = true;
    C_RESET  = "\033[0m";
    C_BOLD   = "\033[1m";
    C_DIM    = "\033[2m";
    C_RED    = "\033[91m";
    C_GREEN  = "\033[92m";
    C_YELLOW = "\033[93m";
    C_BLUE   = "\033[94m";
    C_CYAN   = "\033[96m";
    C_WHITE  = "\033[97m";
    C_GRAY   = "\033[90m";
}

static void clear_screen(void) {
    if (g_color) printf("\033[2J\033[H");
}

static void pause_for_user(void) {
    if (!g_console) return;
    char dummy[16];
    printf("%s\n  Press Enter to continue...%s", C_GRAY, C_RESET);
    fflush(stdout);
    if (!fgets(dummy, sizeof dummy, stdin)) return;
}

/* ------------------------------------------------------------------------- */
/*  Text helpers                                                             */
/* ------------------------------------------------------------------------- */

static void trim_in_place(char *s) {
    size_t len = strlen(s);
    while (len > 0 && isspace((unsigned char)s[len - 1])) s[--len] = '\0';
    size_t start = 0;
    while (s[start] != '\0' && isspace((unsigned char)s[start])) ++start;
    if (start > 0) memmove(s, s + start, len - start + 1);
}

static void copy_text(char *dst, size_t dstSize, const char *src) {
    if (dstSize == 0) return;
    snprintf(dst, dstSize, "%s", src);
}

static void fit_text(const char *src, int width, char *out, size_t outSize) {
    int len = (int)strlen(src);
    if (width <= 0) { out[0] = '\0'; return; }
    if (len <= width) {
        snprintf(out, outSize, "%s", src);
    } else if (width == 1) {
        snprintf(out, outSize, "%.*s", width, src);
    } else {
        snprintf(out, outSize, "%.*s.", width - 1, src);
    }
}

static const char *triage_name(int level) {
    switch (level) {
        case 1: return "Resuscitation (critical)";
        case 2: return "Emergent";
        case 3: return "Urgent";
        case 4: return "Less urgent";
        case 5: return "Non-urgent";
        default: return "Unknown";
    }
}

static const char *triage_color(int level) {
    switch (level) {
        case 1: return C_RED;
        case 2: return C_YELLOW;
        case 3: return C_CYAN;
        case 4: return C_BLUE;
        default: return C_GRAY;
    }
}

static const char *wait_color(long long seconds) {
    if (seconds >= 3600) return C_RED;
    if (seconds >= 1800) return C_YELLOW;
    return C_WHITE;
}

static void format_time(time_t t, char *out, size_t outSize) {
    struct tm *lt = localtime(&t);
    if (!lt) { snprintf(out, outSize, "unknown"); return; }
    strftime(out, outSize, "%d-%b-%Y %H:%M", lt);
}

static void format_duration(long long seconds, char *out, size_t outSize) {
    if (seconds < 0) seconds = 0;
    if (seconds < 60) {
        snprintf(out, outSize, "%llds", seconds);
    } else if (seconds < 3600) {
        snprintf(out, outSize, "%lldm %llds", seconds / 60, seconds % 60);
    } else {
        snprintf(out, outSize, "%lldh %lldm", seconds / 3600, (seconds % 3600) / 60);
    }
}

static bool is_valid_name(const char *s) {
    size_t len = strlen(s);
    if (len < 2 || len > 50) return false;
    for (size_t i = 0; i < len; ++i) {
        unsigned char c = (unsigned char)s[i];
        if (!(isalpha(c) || c == ' ' || c == '.' || c == '-' || c == '\'')) return false;
    }
    return true;
}

static bool is_valid_symptoms(const char *s) {
    size_t len = strlen(s);
    if (len < 3 || len > 100) return false;
    if (strchr(s, '|') != NULL) return false;
    for (size_t i = 0; i < len; ++i) {
        unsigned char c = (unsigned char)s[i];
        if (c == '\n' || c == '\r' || c == '\t') return false;
    }
    return true;
}

/* ------------------------------------------------------------------------- */
/*  Domain model                                                             */
/* ------------------------------------------------------------------------- */

typedef struct {
    int       id;
    char      name[NAME_LEN];
    int       age;
    int       triage;
    char      symptoms[SYMPTOM_LEN];
    long long arrivalSeq;
    time_t    arrivalTime;
} Patient;

typedef struct {
    Patient   heap[MAX_PATIENTS];
    int       count;
    int       nextId;
    long long nextSeq;
    int       treatedCount;
    long long totalTreatedWait;
} TriageQueue;

typedef struct {
    int       count;
    int       levelCounts[MAX_TRIAGE + 1];
    long long totalWait;
    long long longestWait;
    int       longestId;
} QueueStats;

/* ------------------------------------------------------------------------- */
/*  Min-heap core                                                            */
/* ------------------------------------------------------------------------- */

static void queue_clear(TriageQueue *q) {
    memset(q, 0, sizeof *q);
    q->nextId = 1;
    q->nextSeq = 1;
}

static bool queue_is_empty(const TriageQueue *q) { return q->count == 0; }
static bool queue_is_full(const TriageQueue *q)  { return q->count >= MAX_PATIENTS; }
static int  queue_size(const TriageQueue *q)     { return q->count; }

static bool higher_priority(const Patient *a, const Patient *b) {
    if (a->triage != b->triage)         return a->triage < b->triage;
    if (a->arrivalSeq != b->arrivalSeq) return a->arrivalSeq < b->arrivalSeq;
    return a->id < b->id;
}

static void swap_patients(Patient *a, Patient *b) {
    Patient tmp = *a;
    *a = *b;
    *b = tmp;
}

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
        int left = 2 * i + 1;
        int right = 2 * i + 2;
        int best = i;
        if (left < q->count && higher_priority(&q->heap[left], &q->heap[best])) best = left;
        if (right < q->count && higher_priority(&q->heap[right], &q->heap[best])) best = right;
        if (best == i) break;
        swap_patients(&q->heap[i], &q->heap[best]);
        i = best;
    }
}

static void sift_down_array(Patient arr[], int n, int i) {
    for (;;) {
        int left = 2 * i + 1;
        int right = 2 * i + 2;
        int best = i;
        if (left < n && higher_priority(&arr[left], &arr[best])) best = left;
        if (right < n && higher_priority(&arr[right], &arr[best])) best = right;
        if (best == i) break;
        swap_patients(&arr[i], &arr[best]);
        i = best;
    }
}

/* Bottom-up build-heap: leaves are already valid heaps. O(n). */
static void heapify(Patient arr[], int n) {
    for (int i = n / 2 - 1; i >= 0; --i) sift_down_array(arr, n, i);
}

static int register_patient(TriageQueue *q, const char *name, int age,
                            int triage, const char *symptoms, time_t now) {
    if (queue_is_full(q) || triage < MIN_TRIAGE || triage > MAX_TRIAGE ||
        age < 0 || age > 120) {
        return -1;
    }
    Patient *p = &q->heap[q->count];
    int newId = q->nextId++;
    p->id = newId;
    copy_text(p->name, sizeof p->name, name);
    p->age = age;
    p->triage = triage;
    copy_text(p->symptoms, sizeof p->symptoms, symptoms);
    p->arrivalSeq = q->nextSeq++;
    p->arrivalTime = now;

    sift_up(q, q->count);
    ++q->count;
    return newId;
}

static bool peek_patient(const TriageQueue *q, Patient *out) {
    if (queue_is_empty(q)) return false;
    *out = q->heap[0];
    return true;
}

static bool treat_next(TriageQueue *q, Patient *out, long long *waitSeconds) {
    if (queue_is_empty(q)) return false;

    *out = q->heap[0];
    time_t now = time(NULL);
    long long wait = (long long)difftime(now, out->arrivalTime);
    if (wait < 0) wait = 0;
    *waitSeconds = wait;

    ++q->treatedCount;
    q->totalTreatedWait += wait;

    --q->count;
    if (q->count > 0) {
        q->heap[0] = q->heap[q->count];
        sift_down(q, 0);
    }
    return true;
}

static int find_by_id(const TriageQueue *q, int id, Patient *out) {
    for (int i = 0; i < q->count; ++i) {
        if (q->heap[i].id == id) {
            if (out) *out = q->heap[i];
            return i;
        }
    }
    return -1;
}

static bool update_priority(TriageQueue *q, int id, int newTriage, int *oldTriage) {
    if (newTriage < MIN_TRIAGE || newTriage > MAX_TRIAGE) return false;

    int index = -1;
    for (int i = 0; i < q->count; ++i) {
        if (q->heap[i].id == id) { index = i; break; }
    }
    if (index == -1) return false;

    *oldTriage = q->heap[index].triage;
    q->heap[index].triage = newTriage;

    if (index > 0 && higher_priority(&q->heap[index], &q->heap[(index - 1) / 2])) {
        sift_up(q, index);
    } else {
        sift_down(q, index);
    }
    return true;
}

static bool cancel_patient(TriageQueue *q, int id, Patient *removed) {
    int index = -1;
    for (int i = 0; i < q->count; ++i) {
        if (q->heap[i].id == id) { index = i; break; }
    }
    if (index == -1) return false;

    *removed = q->heap[index];
    --q->count;
    if (index != q->count) {
        q->heap[index] = q->heap[q->count];
        if (index > 0 && higher_priority(&q->heap[index], &q->heap[(index - 1) / 2])) {
            sift_up(q, index);
        } else {
            sift_down(q, index);
        }
    }
    return true;
}

static int get_rank(const TriageQueue *q, int id) {
    int index = -1;
    for (int i = 0; i < q->count; ++i) {
        if (q->heap[i].id == id) { index = i; break; }
    }
    if (index == -1) return -1;

    int rank = 1;
    for (int i = 0; i < q->count; ++i) {
        if (i != index && higher_priority(&q->heap[i], &q->heap[index])) ++rank;
    }
    return rank;
}

/* Copy + repeated extract-min; the real heap is not modified. O(n log n). */
static int get_priority_order(const TriageQueue *q, Patient out[]) {
    Patient temp[MAX_PATIENTS];
    for (int i = 0; i < q->count; ++i) temp[i] = q->heap[i];

    int n = q->count;
    for (int i = 0; i < q->count; ++i) {
        out[i] = temp[0];
        --n;
        if (n > 0) {
            temp[0] = temp[n];
            sift_down_array(temp, n, 0);
        }
    }
    return q->count;
}

static void get_stats(const TriageQueue *q, QueueStats *stats, time_t now) {
    stats->count = q->count;
    for (int i = 0; i <= MAX_TRIAGE; ++i) stats->levelCounts[i] = 0;
    stats->totalWait = 0;
    stats->longestWait = -1;
    stats->longestId = -1;

    for (int i = 0; i < q->count; ++i) {
        ++stats->levelCounts[q->heap[i].triage];
        long long wait = (long long)difftime(now, q->heap[i].arrivalTime);
        if (wait < 0) wait = 0;
        stats->totalWait += wait;
        if (wait > stats->longestWait) {
            stats->longestWait = wait;
            stats->longestId = q->heap[i].id;
        }
    }
}

/* Check every parent/child pair: O(n). */
static bool validate_heap(const TriageQueue *q) {
    for (int i = 1; i < q->count; ++i) {
        int parent = (i - 1) / 2;
        if (higher_priority(&q->heap[i], &q->heap[parent])) return false;
    }
    return true;
}

static int heap_height(const TriageQueue *q) {
    int h = 0, n = q->count;
    while (n > 0) { ++h; n /= 2; }
    return h;
}

static void print_tree_rec(const TriageQueue *q, int index,
                           const char *prefix, bool isLast) {
    if (index >= q->count) return;

    char shortName[32];
    fit_text(q->heap[index].name, 18, shortName, sizeof shortName);

    printf("%s%s", C_GRAY, prefix);
    if (index != 0) printf("%s", isLast ? "\\-- " : "+-- ");
    printf("%s[%s] L%d%s%s (id %d)%s\n",
           triage_color(q->heap[index].triage), shortName, q->heap[index].triage,
           C_RESET, C_GRAY, q->heap[index].id, C_RESET);

    int left = 2 * index + 1;
    int right = 2 * index + 2;
    char childPrefix[160];
    snprintf(childPrefix, sizeof childPrefix, "%s%s",
             prefix, (index == 0) ? "" : (isLast ? "    " : "|   "));

    if (left < q->count)  print_tree_rec(q, left, childPrefix, right >= q->count);
    if (right < q->count) print_tree_rec(q, right, childPrefix, true);
}

static void display_tree(const TriageQueue *q) {
    if (queue_is_empty(q)) {
        printf("  (heap is empty)\n");
        return;
    }
    print_tree_rec(q, 0, "  ", true);
}

/* ------------------------------------------------------------------------- */
/*  Persistence                                                              */
/* ------------------------------------------------------------------------- */

static bool save_to_file(const TriageQueue *q, const char *filename,
                         char *error, size_t errlen) {
    FILE *f = fopen(filename, "w");
    if (!f) {
        snprintf(error, errlen, "could not open '%s' for writing", filename);
        return false;
    }

    fprintf(f, "# Hospital Triage Queue v1\n");
    fprintf(f, "# id|name|age|triage|symptoms|arrivalTime|arrivalSeq\n");
    for (int i = 0; i < q->count; ++i) {
        fprintf(f, "%d|%s|%d|%d|%s|%lld|%lld\n",
                q->heap[i].id, q->heap[i].name, q->heap[i].age,
                q->heap[i].triage, q->heap[i].symptoms,
                (long long)q->heap[i].arrivalTime, q->heap[i].arrivalSeq);
    }

    bool ok = ferror(f) == 0;
    fclose(f);
    if (!ok) {
        snprintf(error, errlen, "error while writing '%s'", filename);
        return false;
    }
    error[0] = '\0';
    return true;
}

static bool load_from_file(TriageQueue *q, const char *filename,
                           char *error, size_t errlen, int *loadedCount) {
    FILE *f = fopen(filename, "r");
    if (!f) {
        snprintf(error, errlen, "could not open '%s' (file not found?)", filename);
        return false;
    }

    queue_clear(q);
    Patient temp[MAX_PATIENTS];
    int tempCount = 0;
    int maxId = 0;
    long long maxSeq = 0;
    int lineNumber = 0;
    char line[LINE_LEN];
    error[0] = '\0';

    while (fgets(line, sizeof line, f)) {
        ++lineNumber;
        trim_in_place(line);
        if (line[0] == '\0' || line[0] == '#') continue;

        long long id, age, triage, arrival, seq;
        char name[NAME_LEN];
        char symptoms[SYMPTOM_LEN];

        int n = sscanf(line, "%lld|%63[^|]|%lld|%lld|%127[^|]|%lld|%lld",
                       &id, name, &age, &triage, symptoms, &arrival, &seq);
        if (n != 7) {
            snprintf(error, errlen, "malformed record on line %d", lineNumber);
            queue_clear(q);
            fclose(f);
            return false;
        }
        if (id <= 0 || age < 0 || age > 120 ||
            triage < MIN_TRIAGE || triage > MAX_TRIAGE || seq <= 0) {
            snprintf(error, errlen, "invalid value on line %d", lineNumber);
            queue_clear(q);
            fclose(f);
            return false;
        }
        if (!is_valid_name(name) || !is_valid_symptoms(symptoms)) {
            snprintf(error, errlen, "invalid text field on line %d", lineNumber);
            queue_clear(q);
            fclose(f);
            return false;
        }

        bool duplicate = false;
        for (int i = 0; i < tempCount; ++i) {
            if (temp[i].id == (int)id) { duplicate = true; break; }
        }
        if (duplicate) {
            snprintf(error, errlen, "duplicate patient ID %lld on line %d", id, lineNumber);
            queue_clear(q);
            fclose(f);
            return false;
        }
        if (tempCount >= MAX_PATIENTS) {
            snprintf(error, errlen, "file contains more than %d patients", MAX_PATIENTS);
            queue_clear(q);
            fclose(f);
            return false;
        }

        Patient p;
        memset(&p, 0, sizeof p);
        p.id = (int)id;
        copy_text(p.name, sizeof p.name, name);
        p.age = (int)age;
        p.triage = (int)triage;
        copy_text(p.symptoms, sizeof p.symptoms, symptoms);
        p.arrivalTime = (time_t)arrival;
        p.arrivalSeq = seq;
        temp[tempCount++] = p;

        if (p.id > maxId) maxId = p.id;
        if (p.arrivalSeq > maxSeq) maxSeq = p.arrivalSeq;
    }
    fclose(f);

    /* Copy all records, then build the heap bottom-up in O(n). */
    q->count = tempCount;
    for (int i = 0; i < tempCount; ++i) q->heap[i] = temp[i];
    heapify(q->heap, q->count);
    q->nextId = maxId + 1;
    q->nextSeq = maxSeq + 1;
    *loadedCount = tempCount;
    return true;
}

/* ------------------------------------------------------------------------- */
/*  Table / detail printing                                                  */
/* ------------------------------------------------------------------------- */

static void print_table_header(void) {
    printf("%s%s  %-5s%-6s%-20s%-4s  %-4s  %-26s%-18s%-10s%s\n",
           C_CYAN, C_BOLD,
           "Rank", "ID", "Name", "Age", "Lvl", "Priority", "Arrived", "Waiting",
           C_RESET);
    printf("%s  ", C_GRAY);
    for (int i = 0; i < 97; ++i) putchar('-');
    printf("%s\n", C_RESET);
}

static void print_table_row(int rank, const Patient *p, time_t now) {
    long long wait = (long long)difftime(now, p->arrivalTime);
    if (wait < 0) wait = 0;

    char name[32], arrived[32], waiting[32];
    fit_text(p->name, 18, name, sizeof name);
    format_time(p->arrivalTime, arrived, sizeof arrived);
    format_duration(wait, waiting, sizeof waiting);

    printf("  %-5d%-6d%-20s%-4d  ", rank, p->id, name, p->age);
    printf("%s%-4d%s  ", triage_color(p->triage), p->triage, C_RESET);
    printf("%s%-26s%s", triage_color(p->triage), triage_name(p->triage), C_RESET);
    printf("%-18s", arrived);
    printf("%s%-10s%s\n", wait_color(wait), waiting, C_RESET);
}

static void print_patient_details(const Patient *p, long long waitSeconds, int rank) {
    char arrived[32], waiting[32];
    format_time(p->arrivalTime, arrived, sizeof arrived);
    format_duration(waitSeconds, waiting, sizeof waiting);

    printf("  %sID         :%s %d\n", C_GRAY, C_RESET, p->id);
    printf("  %sName       :%s %s%s%s\n", C_GRAY, C_RESET, C_WHITE, p->name, C_RESET);
    printf("  %sAge        :%s %d\n", C_GRAY, C_RESET, p->age);
    printf("  %sTriage     :%s %s%d - %s%s\n",
           C_GRAY, C_RESET, triage_color(p->triage), p->triage,
           triage_name(p->triage), C_RESET);
    printf("  %sSymptoms   :%s %s\n", C_GRAY, C_RESET, p->symptoms);
    printf("  %sArrived    :%s %s\n", C_GRAY, C_RESET, arrived);
    printf("  %sWaiting    :%s %s%s%s\n",
           C_GRAY, C_RESET, wait_color(waitSeconds), waiting, C_RESET);
    if (rank > 0) printf("  %sQueue rank :%s %d\n", C_GRAY, C_RESET, rank);
}

/* ------------------------------------------------------------------------- */
/*  Input helpers                                                            */
/* ------------------------------------------------------------------------- */

static bool read_line(const char *prompt, char *out, size_t size) {
    for (;;) {
        printf("%s%s%s", C_GREEN, prompt, C_RESET);
        fflush(stdout);
        if (!fgets(out, (int)size, stdin)) return false;

        if (strchr(out, '\n') == NULL) {
            int c;
            while ((c = getchar()) != '\n' && c != EOF) { /* discard */ }
        }
        trim_in_place(out);
        if (out[0] != '\0') return true;

        printf("%s  Input cannot be empty. Please try again.%s\n",
               C_YELLOW, C_RESET);
    }
}

static bool read_int(const char *prompt, int low, int high, int *out) {
    char line[64];
    for (;;) {
        if (!read_line(prompt, line, sizeof line)) return false;

        char *end = NULL;
        long value = strtol(line, &end, 10);
        if (end == line || *end != '\0') {
            printf("%s  Invalid input: please enter a whole number.%s\n",
                   C_RED, C_RESET);
            continue;
        }
        if (value < low || value > high) {
            printf("%s  Out of range: enter a value from %d to %d.%s\n",
                   C_RED, low, high, C_RESET);
            continue;
        }
        *out = (int)value;
        return true;
    }
}

static bool confirm(const char *prompt) {
    char full[256];
    char answer[16];
    snprintf(full, sizeof full, "%s (y/n): ", prompt);
    if (!read_line(full, answer, sizeof answer)) return false;
    return answer[0] == 'y' || answer[0] == 'Y';
}

/* ------------------------------------------------------------------------- */
/*  Menu actions                                                             */
/* ------------------------------------------------------------------------- */

static void ui_register(TriageQueue *q) {
    printf("\n%s%s  --- Register a New Patient ---%s\n", C_CYAN, C_BOLD, C_RESET);
    if (queue_is_full(q)) {
        printf("%s  Queue is FULL (%d patients). Treat or cancel someone first.%s\n",
               C_RED, MAX_PATIENTS, C_RESET);
        return;
    }

    char name[NAME_LEN];
    for (;;) {
        if (!read_line("  Patient name: ", name, sizeof name)) return;
        if (is_valid_name(name)) break;
        printf("%s  Invalid name. Use 2-50 letters, spaces, '.', '-' or apostrophe.%s\n",
               C_YELLOW, C_RESET);
    }

    int age;
    if (!read_int("  Age (0-120): ", 0, 120, &age)) return;

    printf("  Triage levels:\n");
    for (int level = MIN_TRIAGE; level <= MAX_TRIAGE; ++level) {
        printf("    %s%d%s - %s\n", triage_color(level), level, C_RESET, triage_name(level));
    }

    int triage;
    if (!read_int("  Triage level (1-5): ", MIN_TRIAGE, MAX_TRIAGE, &triage)) return;

    char symptoms[SYMPTOM_LEN];
    for (;;) {
        if (!read_line("  Symptoms: ", symptoms, sizeof symptoms)) return;
        if (is_valid_symptoms(symptoms)) break;
        printf("%s  Symptoms must be 3-100 characters and cannot contain '|'.%s\n",
               C_YELLOW, C_RESET);
    }

    int id = register_patient(q, name, age, triage, symptoms, time(NULL));
    if (id == -1) {
        printf("%s  Could not register: queue is full.%s\n", C_RED, C_RESET);
        return;
    }

    printf("\n  %sRegistered patient ID %d (%s).%s\n", C_GREEN, id, name, C_RESET);
    printf("  %sPriority rank:%s %d of %d waiting.\n",
           C_GRAY, C_RESET, get_rank(q, id), queue_size(q));
}

static void ui_treat(TriageQueue *q) {
    Patient patient;
    long long wait = 0;
    if (!treat_next(q, &patient, &wait)) {
        printf("\n%s  The waiting queue is empty. No patient to treat.%s\n",
               C_YELLOW, C_RESET);
        return;
    }

    printf("\n%s%s  --- Treating the Next Patient ---%s\n", C_CYAN, C_BOLD, C_RESET);
    print_patient_details(&patient, wait, 0);
    printf("\n  %sPatient %d has been removed from the queue and sent to treatment.%s\n",
           C_GREEN, patient.id, C_RESET);

    if (!queue_is_empty(q)) {
        Patient next;
        peek_patient(q, &next);
        printf("  %sNext up:%s %s%s (L%d)%s\n",
               C_GRAY, C_RESET, triage_color(next.triage), next.name, next.triage, C_RESET);
    } else {
        printf("  %sThe waiting queue is now empty.%s\n", C_GRAY, C_RESET);
    }
}

static void ui_peek(const TriageQueue *q) {
    Patient patient;
    if (!peek_patient(q, &patient)) {
        printf("\n%s  The waiting queue is empty.%s\n", C_YELLOW, C_RESET);
        return;
    }

    long long wait = (long long)difftime(time(NULL), patient.arrivalTime);
    if (wait < 0) wait = 0;
    printf("\n%s%s  --- Next Patient (still waiting) ---%s\n", C_CYAN, C_BOLD, C_RESET);
    print_patient_details(&patient, wait, 1);
    printf("  %sThis patient is still in the queue.%s\n", C_GRAY, C_RESET);
}

static void ui_search(const TriageQueue *q) {
    int id;
    if (!read_int("\n  Patient ID to search: ", 1, 1000000000, &id)) return;

    Patient patient;
    if (find_by_id(q, id, &patient) < 0) {
        printf("%s  No patient found with ID %d.%s\n", C_RED, id, C_RESET);
        return;
    }

    long long wait = (long long)difftime(time(NULL), patient.arrivalTime);
    if (wait < 0) wait = 0;
    printf("\n%s%s  --- Patient Record ---%s\n", C_CYAN, C_BOLD, C_RESET);
    print_patient_details(&patient, wait, get_rank(q, id));
}

static void ui_update(TriageQueue *q) {
    int id;
    if (!read_int("\n  Patient ID to update: ", 1, 1000000000, &id)) return;

    Patient patient;
    if (find_by_id(q, id, &patient) < 0) {
        printf("%s  No patient found with ID %d.%s\n", C_RED, id, C_RESET);
        return;
    }

    printf("  Current triage: %s%d - %s%s\n",
           triage_color(patient.triage), patient.triage,
           triage_name(patient.triage), C_RESET);
    printf("  Triage levels:\n");
    for (int level = MIN_TRIAGE; level <= MAX_TRIAGE; ++level) {
        printf("    %s%d%s - %s\n", triage_color(level), level, C_RESET, triage_name(level));
    }

    int newTriage;
    if (!read_int("  New triage level (1-5): ", MIN_TRIAGE, MAX_TRIAGE, &newTriage)) return;

    int oldTriage = patient.triage;
    if (!update_priority(q, id, newTriage, &oldTriage)) {
        printf("%s  Could not update patient %d.%s\n", C_RED, id, C_RESET);
        return;
    }

    if (oldTriage == newTriage) {
        printf("%s  Priority unchanged (still level %d).%s\n",
               C_YELLOW, newTriage, C_RESET);
    } else {
        printf("  %sPatient %d moved from level %d to level %d.%s\n",
               C_GREEN, id, oldTriage, newTriage, C_RESET);
        printf("  %sNew priority rank:%s %d of %d.\n",
               C_GRAY, C_RESET, get_rank(q, id), queue_size(q));
    }
}

static void ui_cancel(TriageQueue *q) {
    int id;
    if (!read_int("\n  Patient ID to cancel: ", 1, 1000000000, &id)) return;

    Patient patient;
    if (find_by_id(q, id, &patient) < 0) {
        printf("%s  No patient found with ID %d.%s\n", C_RED, id, C_RESET);
        return;
    }

    printf("\n  Patient: %s%s%s (L%d, ID %d)\n",
           triage_color(patient.triage), patient.name, C_RESET,
           patient.triage, patient.id);
    if (!confirm("  Cancel this patient")) {
        printf("  No changes made.\n");
        return;
    }

    Patient removed;
    if (!cancel_patient(q, id, &removed)) {
        printf("%s  Could not cancel patient %d.%s\n", C_RED, id, C_RESET);
        return;
    }

    printf("  %sCancelled patient %d (%s, level %d).%s\n",
           C_GREEN, removed.id, removed.name, removed.triage, C_RESET);
    printf("  %d patient(s) still waiting.\n", queue_size(q));
}

static void ui_display(const TriageQueue *q) {
    printf("\n%s%s  --- Waiting List (most critical first) ---%s\n",
           C_CYAN, C_BOLD, C_RESET);
    if (queue_is_empty(q)) {
        printf("  The waiting queue is empty.\n");
        return;
    }

    Patient ordered[MAX_PATIENTS];
    int n = get_priority_order(q, ordered);
    print_table_header();
    time_t now = time(NULL);
    for (int i = 0; i < n; ++i) print_table_row(i + 1, &ordered[i], now);
    printf("\n  %d patient(s) waiting.\n", n);

    Patient next;
    if (peek_patient(q, &next)) {
        printf("  %sNEXT:%s %s%s (L%d)%s\n",
               C_GRAY, C_RESET, triage_color(next.triage), next.name,
               next.triage, C_RESET);
    }
}

static void ui_heap(const TriageQueue *q) {
    printf("\n%s%s  --- Heap: Array + Tree ---%s\n", C_CYAN, C_BOLD, C_RESET);
    if (queue_is_empty(q)) {
        printf("  Heap is empty.\n");
        return;
    }

    printf("\n  %sInternal array (heap order, not priority order)%s\n",
           C_WHITE, C_RESET);
    printf("%s  %-6s%-6s%-20s%-4s  %-4s  %-7s%-6s%-6s%s\n",
           C_CYAN, "Index", "ID", "Name", "Age", "Lvl",
           "Parent", "Left", "Right", C_RESET);
    printf("%s  ", C_GRAY);
    for (int i = 0; i < 63; ++i) putchar('-');
    printf("%s\n", C_RESET);

    for (int i = 0; i < q->count; ++i) {
        const Patient *p = &q->heap[i];
        char name[32];
        fit_text(p->name, 18, name, sizeof name);

        int parent = (i == 0) ? -1 : (i - 1) / 2;
        int left = 2 * i + 1;
        int right = 2 * i + 2;
        char ps[8], ls[8], rs[8];
        if (parent >= 0) snprintf(ps, sizeof ps, "%d", parent); else snprintf(ps, sizeof ps, "-");
        if (left < q->count) snprintf(ls, sizeof ls, "%d", left); else snprintf(ls, sizeof ls, "-");
        if (right < q->count) snprintf(rs, sizeof rs, "%d", right); else snprintf(rs, sizeof rs, "-");

        printf("  %-6d%-6d%-20s%-4d  ", i, p->id, name, p->age);
        printf("%s%-4d%s  ", triage_color(p->triage), p->triage, C_RESET);
        printf("%-7s%-6s%-6s\n", ps, ls, rs);
    }

    printf("%s\n  parent = (i-1)/2   left = 2i+1   right = 2i+2\n%s",
           C_GRAY, C_RESET);
    printf("\n  %sHeap tree (root = next patient)%s\n\n", C_WHITE, C_RESET);
    display_tree(q);
    printf("\n%s  Every parent has priority over both children.%s\n",
           C_GRAY, C_RESET);
}

static void ui_stats(const TriageQueue *q) {
    printf("\n%s%s  --- Queue Statistics ---%s\n", C_CYAN, C_BOLD, C_RESET);
    if (queue_is_empty(q)) {
        printf("  No patients waiting.\n");
    } else {
        QueueStats stats;
        get_stats(q, &stats, time(NULL));

        int pct = stats.count * 100 / MAX_PATIENTS;
        int filled = stats.count * 20 / MAX_PATIENTS;
        printf("  %sOccupancy        :%s [%s", C_GRAY, C_RESET, C_GREEN);
        for (int i = 0; i < filled; ++i) putchar('#');
        printf("%s", C_GRAY);
        for (int i = 0; i < 20 - filled; ++i) putchar('.');
        printf("%s] %d/%d (%d%%)\n", C_RESET, stats.count, MAX_PATIENTS, pct);

        printf("  %sHeap height      :%s %d level(s)\n",
               C_GRAY, C_RESET, heap_height(q));
        printf("  %sBy triage level  :%s\n", C_GRAY, C_RESET);

        for (int level = MIN_TRIAGE; level <= MAX_TRIAGE; ++level) {
            int n = stats.levelCounts[level];
            int bar = (stats.count == 0) ? 0 : (n * 24 + stats.count - 1) / stats.count;
            char barstr[32];
            for (int i = 0; i < bar; ++i) barstr[i] = '#';
            barstr[bar] = '\0';
            printf("    %s%d%s %-26s%s%-24s%s %d\n",
                   triage_color(level), level, C_RESET,
                   triage_name(level), triage_color(level), barstr, C_RESET, n);
        }

        char avg[32], longest[32];
        format_duration(stats.totalWait / stats.count, avg, sizeof avg);
        format_duration(stats.longestWait, longest, sizeof longest);
        printf("  %sAverage wait     :%s %s\n", C_GRAY, C_RESET, avg);
        printf("  %sLongest waiting  :%s ID %d (%s)\n",
               C_GRAY, C_RESET, stats.longestId, longest);

        Patient p;
        if (find_by_id(q, stats.longestId, &p) >= 0) {
            printf("  %s                   %s (L%d)%s\n",
                   C_GRAY, p.name, p.triage, C_RESET);
        }
        printf("  %sCritical (L1-L2) :%s %d\n",
               C_GRAY, C_RESET, stats.levelCounts[1] + stats.levelCounts[2]);
    }

    printf("  %sTreated this run :%s %d\n",
           C_GRAY, C_RESET, q->treatedCount);
    if (q->treatedCount > 0) {
        char avg[32];
        format_duration(q->totalTreatedWait / q->treatedCount, avg, sizeof avg);
        printf("  %sAvg treated wait :%s %s\n", C_GRAY, C_RESET, avg);
    }
}

static void ui_verify(const TriageQueue *q) {
    printf("\n%s%s  --- Heap Integrity Check ---%s\n", C_CYAN, C_BOLD, C_RESET);
    if (queue_is_empty(q)) {
        printf("  Heap is empty; nothing to verify.\n");
        return;
    }

    bool ok = validate_heap(q);
    if (ok) {
        printf("  %sPASS%s: heap property holds for all %d nodes.\n",
               C_GREEN, C_RESET, q->count);
    } else {
        printf("  %sFAIL%s: heap property is broken!\n", C_RED, C_RESET);
    }
    printf("  %sNodes:%s %d   %sHeight:%s %d\n",
           C_GRAY, C_RESET, q->count, C_GRAY, C_RESET, heap_height(q));
    printf("  %sFor every index i > 0: priority(i) <= priority(parent(i)).%s\n",
           C_GRAY, C_RESET);
}

static void ui_save(const TriageQueue *q) {
    char error[256];
    if (save_to_file(q, DATA_FILE, error, sizeof error)) {
        printf("\n  %sSaved %d patient(s) to '%s'.%s\n",
               C_GREEN, q->count, DATA_FILE, C_RESET);
    } else {
        printf("\n  %sSave failed: %s%s\n", C_RED, error, C_RESET);
    }
}

static void ui_load(TriageQueue *q) {
    printf("\n%s%s  --- Load Queue ---%s\n", C_CYAN, C_BOLD, C_RESET);
    if (!queue_is_empty(q)) {
        if (!confirm("  Loading will replace the current queue. Continue?")) {
            printf("  Load cancelled.\n");
            return;
        }
    }

    TriageQueue loaded;
    queue_clear(&loaded);
    char error[256];
    int n = 0;
    if (!load_from_file(&loaded, DATA_FILE, error, sizeof error, &n)) {
        printf("\n  %sLoad failed: %s%s\n", C_RED, error, C_RESET);
        return;
    }

    *q = loaded;
    printf("\n  %sLoaded %d patient(s) from '%s'.%s\n",
           C_GREEN, n, DATA_FILE, C_RESET);
    printf("  %sHeap rebuilt with bottom-up heapify in O(n).%s\n",
           C_GRAY, C_RESET);
}

/* ------------------------------------------------------------------------- */
/*  Screen chrome                                                            */
/* ------------------------------------------------------------------------- */

static void print_banner_line(const char *text) {
    int len = (int)strlen(text);
    int left = (63 - len) / 2;
    if (left < 0) left = 0;
    printf("%s  | %s", C_CYAN, C_RESET);
    for (int i = 0; i < left; ++i) putchar(' ');
    printf("%s%s%s", C_WHITE, text, C_RESET);
    for (int i = 0; i < 63 - left - len; ++i) putchar(' ');
    printf("%s |%s\n", C_CYAN, C_RESET);
}

static void print_banner(void) {
    printf("\n%s  +", C_CYAN);
    for (int i = 0; i < 65; ++i) putchar('=');
    printf("+%s\n", C_RESET);

    print_banner_line("HOSPITAL EMERGENCY TRIAGE SYSTEM");
    print_banner_line("Priority Queue  |  Binary Min-Heap");
    print_banner_line("1BAI303 Data Structures and Applications");

    printf("%s  +", C_CYAN);
    for (int i = 0; i < 65; ++i) putchar('=');
    printf("+%s\n", C_RESET);

    printf("%s  Level 1 = most critical. Same level = first come, first served.%s\n",
           C_GRAY, C_RESET);
    printf("%s  Hand-written heap: no STL containers, no library collections.%s\n\n",
           C_GRAY, C_RESET);
}

static void print_header(void) {
    printf("%s%s  HOSPITAL EMERGENCY TRIAGE%s", C_CYAN, C_BOLD, C_RESET);
    printf("%s  |  %sMin-Heap Priority Queue%s\n", C_GRAY, C_WHITE, C_RESET);
    printf("%s  -------------------------------------------------------------------%s\n",
           C_GRAY, C_RESET);
}

static void print_status(const TriageQueue *q) {
    printf("  %sWaiting:%s %d/%d", C_GRAY, C_RESET, q->count, MAX_PATIENTS);
    if (!queue_is_empty(q)) {
        Patient next;
        peek_patient(q, &next);
        printf("   %sNext:%s %s%s (L%d)%s",
               C_GRAY, C_RESET, triage_color(next.triage),
               next.name, next.triage, C_RESET);
    } else {
        printf("   %sNext:%s %snone%s", C_GRAY, C_RESET, C_DIM, C_RESET);
    }
    printf("   %sTreated:%s %d\n", C_GRAY, C_RESET, q->treatedCount);
}

static void menu_row(const char *n1, const char *t1,
                     const char *n2, const char *t2) {
    printf("  %s%-2s%s  %-30s%s%-2s%s  %s\n",
           C_YELLOW, n1, C_RESET, t1,
           C_YELLOW, n2, C_RESET, t2);
}

static void print_menu(void) {
    printf("\n  %s%s%-34s%s%s\n",
           C_CYAN, C_BOLD, "PATIENT DESK", "QUEUE TOOLS", C_RESET);
    printf("  %s", C_GRAY);
    for (int i = 0; i < 67; ++i) putchar('-');
    printf("%s\n", C_RESET);

    menu_row("1", "Register a patient", "7", "Show waiting list");
    menu_row("2", "Treat the next patient", "8", "Show heap (array + tree)");
    menu_row("3", "Peek at the next patient", "9", "Statistics");
    menu_row("4", "Search by patient ID", "10", "Save queue to file");
    menu_row("5", "Update triage priority", "11", "Load queue from file");
    menu_row("6", "Cancel a patient", "12", "Verify heap invariant");
    menu_row("", "", "0", "Exit");

    printf("  %s", C_GRAY);
    for (int i = 0; i < 67; ++i) putchar('-');
    printf("%s\n", C_RESET);
}

/* ------------------------------------------------------------------------- */
/*  Built-in heap tests (no UI, no files left behind)                        */
/* ------------------------------------------------------------------------- */

static int g_testsPassed = 0;
static int g_testsFailed = 0;

static void check(const char *name, bool ok) {
    printf("%s%s%s %s\n",
           ok ? C_GREEN : C_RED,
           ok ? "[PASS]" : "[FAIL]",
           C_RESET, name);
    if (ok) ++g_testsPassed; else ++g_testsFailed;
}

static int run_self_tests(void) {
    g_testsPassed = 0;
    g_testsFailed = 0;
    time_t now = time(NULL);

    {
        TriageQueue q;
        queue_clear(&q);
        Patient p;
        long long wait = 0;
        check("empty: queue_is_empty", queue_is_empty(&q));
        check("empty: peek returns false", !peek_patient(&q, &p));
        check("empty: treat returns false", !treat_next(&q, &p, &wait));
        check("empty: heap valid", validate_heap(&q));
    }

    {
        TriageQueue q;
        queue_clear(&q);
        int a = register_patient(&q, "Alpha", 30, 3, "pain", now);
        int b = register_patient(&q, "Bravo", 40, 1, "bleeding", now);
        int c = register_patient(&q, "Charlie", 50, 4, "ankle", now);
        int d = register_patient(&q, "Delta", 60, 2, "chest", now);
        int e = register_patient(&q, "Echo", 70, 3, "fever", now);

        check("insert: size is 5", queue_size(&q) == 5);
        check("insert: IDs are 1..5", a == 1 && b == 2 && c == 3 && d == 4 && e == 5);
        check("insert: heap valid", validate_heap(&q));

        Patient p;
        check("peek: level 1 is next", peek_patient(&q, &p) && p.id == b && p.triage == 1);

        int expected[5] = { b, d, a, e, c };
        bool orderOk = true;
        for (int i = 0; i < 5; ++i) {
            long long wait = 0;
            if (!treat_next(&q, &p, &wait) || p.id != expected[i] || !validate_heap(&q)) {
                orderOk = false;
                break;
            }
        }
        check("extract: severity + FIFO order", orderOk);
        check("extract: queue empty", queue_is_empty(&q));
    }

    {
        TriageQueue q;
        queue_clear(&q);
        register_patient(&q, "Alpha", 30, 3, "pain", now);
        int id = register_patient(&q, "Bravo", 40, 4, "pain", now);
        register_patient(&q, "Charlie", 50, 5, "pain", now);

        int old = 0;
        check("update: finds patient", update_priority(&q, id, 1, &old) && old == 4);
        check("update: heap valid", validate_heap(&q));

        Patient p;
        check("update: patient is root", peek_patient(&q, &p) && p.id == id);
        check("update: rank is 1", get_rank(&q, id) == 1);
    }

    {
        TriageQueue q;
        queue_clear(&q);
        int id = register_patient(&q, "Alpha", 30, 1, "pain", now);
        register_patient(&q, "Bravo", 40, 2, "pain", now);
        register_patient(&q, "Charlie", 50, 3, "pain", now);

        Patient removed;
        check("cancel: root removed", cancel_patient(&q, id, &removed) && removed.id == id);
        check("cancel: size is 2", queue_size(&q) == 2);
        check("cancel: heap valid", validate_heap(&q));
        check("cancel: missing ID returns false", !cancel_patient(&q, 9999, &removed));
    }

    {
        TriageQueue q;
        queue_clear(&q);
        for (int i = 0; i < MAX_PATIENTS; ++i) {
            register_patient(&q, "Patient", 30, 3, "pain", now);
        }
        check("full: size is 100", queue_size(&q) == MAX_PATIENTS);
        check("full: 101st refused",
              register_patient(&q, "Extra", 30, 1, "pain", now) == -1);
        check("full: heap valid", validate_heap(&q));
    }

    {
        const char *file = "selftest_data.txt";
        remove(file);
        {
            TriageQueue q;
            queue_clear(&q);
            register_patient(&q, "Alpha", 30, 3, "pain", now);
            register_patient(&q, "Bravo", 40, 1, "bleeding", now);
            register_patient(&q, "Charlie", 50, 5, "ankle", now);
            char error[256];
            check("save: file written", save_to_file(&q, file, error, sizeof error));
        }
        {
            TriageQueue q;
            queue_clear(&q);
            char error[256];
            int n = 0;
            check("load: file read",
                  load_from_file(&q, file, error, sizeof error, &n) && n == 3);
            check("load: heap valid", validate_heap(&q));
            Patient p;
            check("load: level 1 is next",
                  peek_patient(&q, &p) && strcmp(p.name, "Bravo") == 0 && p.triage == 1);
        }
        remove(file);
    }

    printf("\nSELF-TEST: %d passed, %d failed.\n", g_testsPassed, g_testsFailed);
    return g_testsFailed == 0 ? 0 : 1;
}

/* ------------------------------------------------------------------------- */
/*  Entry point                                                              */
/* ------------------------------------------------------------------------- */

static void print_usage(void) {
    printf("Usage: triage [options]\n");
    printf("  --no-color   disable ANSI colours and screen clearing\n");
    printf("  --self-test  run the built-in heap tests and exit\n");
    printf("  --help       show this help\n");
}

int main(int argc, char *argv[]) {
    bool forcePlain = false;
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--no-color") == 0 || strcmp(argv[i], "--plain") == 0) {
            forcePlain = true;
        } else if (strcmp(argv[i], "--self-test") == 0) {
            return run_self_tests();
        } else if (strcmp(argv[i], "--help") == 0 || strcmp(argv[i], "-h") == 0) {
            print_usage();
            return 0;
        } else {
            printf("Unknown option: %s\n", argv[i]);
            print_usage();
            return 1;
        }
    }

    init_ui(forcePlain);

    TriageQueue queue;
    queue_clear(&queue);
    print_banner();
    if (g_console) pause_for_user();

    bool running = true;
    while (running) {
        clear_screen();
        print_header();
        print_status(&queue);
        print_menu();

        int choice = 0;
        if (!read_int("  Enter your choice: ", 0, 12, &choice)) {
            printf("\n%s  Input closed. Exiting.%s\n", C_YELLOW, C_RESET);
            break;
        }

        switch (choice) {
            case 1:  ui_register(&queue); break;
            case 2:  ui_treat(&queue);    break;
            case 3:  ui_peek(&queue);     break;
            case 4:  ui_search(&queue);   break;
            case 5:  ui_update(&queue);   break;
            case 6:  ui_cancel(&queue);   break;
            case 7:  ui_display(&queue);  break;
            case 8:  ui_heap(&queue);     break;
            case 9:  ui_stats(&queue);    break;
            case 10: ui_save(&queue);     break;
            case 11: ui_load(&queue);     break;
            case 12: ui_verify(&queue);   break;
            case 0:  running = false;     break;
            default:
                printf("%s  Invalid choice.%s\n", C_RED, C_RESET);
                break;
        }

        if (running && choice != 0) pause_for_user();
    }

    if (!queue_is_empty(&queue)) {
        if (confirm("  Save the waiting queue before exit?")) {
            char error[256];
            if (save_to_file(&queue, DATA_FILE, error, sizeof error)) {
                printf("  %sSaved %d patient(s) to '%s'.%s\n",
                       C_GREEN, queue.count, DATA_FILE, C_RESET);
            } else {
                printf("  %sSave failed: %s%s\n", C_RED, error, C_RESET);
            }
        }
    }

    printf("\n  %sThank you for using the Hospital Emergency Triage System.%s\n",
           C_GREEN, C_RESET);
    return 0;
}
