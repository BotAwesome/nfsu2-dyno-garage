// Runs the game's own garage dyno without the game: the memory snapshot of speed2.exe is mapped
// into a fresh process at the original addresses and the original functions are called.
//
// usage: dyno <snapshot> [--pc53]        then one request per line on stdin:
//   run <carType> <gameMode> <uniqueBits> <sliderHex|-> [part ids...]      -> one JSON line
//   menu <carType> <gameMode> <uniqueBits> <sliderHex|-> <presses|-> [part ids...]
//        plays button presses of the Performance Tuning menu ("id.bar.k", comma separated,
//        k = L less, R more, Z "Reset to default") -> slider positions and the values shown
//   newcar <stock index> <slot handle, hex>
//        the game creates a stock car as the dealer does -> the record as a savegame holds it
//   dumpcars <file>
//        writes the cars of the running game as a savegame holds them
//   cars <file>
//        the game loads the cars of a savegame and writes them again -> differences, career slots
//   career <file>
//        the game loads cars and career of a savegame -> open shop parts, statistics, money
//   quit
#include <windows.h>
#include <float.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef unsigned int u32;
typedef struct { u32 base, size, protect; long offset; } Region;

#define CAR_TABLE_PTR 0x008a1ccc
#define CAR_RECORD_SIZE 0x890
#define OBJECT_SIZE 0x800
#define PHYSICS 0x30     // computed physics block of the car
#define SETUP 0x2e0      // package sums, installed parts and slider positions
#define TUNING 0x374     // slider view: { car type, ?, setup*, physics* , ... }
#define PART_FLAGS 0x330
#define PART_COUNT 68
#define UNIQUE_FLAGS 0x308
#define SLIDERS 0x388
#define SLIDER_COUNT 41

// ---------------------------------------------------------------- parent: place the memory

static int compare_regions(const void *a, const void *b) {
  u32 x = ((const Region *)a)->base, y = ((const Region *)b)->base;
  return x < y ? -1 : x > y;
}

static int place_snapshot(HANDLE child, const char *path) {
  FILE *in = fopen(path, "rb");
  char magic[8];
  if (!in || fread(magic, 1, 8, in) != 8 || memcmp(magic, "NFSUSNP1", 8)) {
    fprintf(stderr, "not a snapshot: %s\n", path);
    return 0;
  }
  static Region list[8192];
  int n = 0;
  u32 head[3];
  while (n < 8192 && fread(head, sizeof head, 1, in) == 1) {
    list[n].base = head[0];
    list[n].size = head[1];
    list[n].protect = head[2];
    list[n].offset = ftell(in);
    if (_fseeki64(in, head[1], SEEK_CUR)) break;
    n++;
  }
  qsort(list, n, sizeof *list, compare_regions);

  // Reservations work in 64 KB steps, so reserve every 64 KB block that holds data.
  static unsigned char blocks[65536];
  for (int i = 0; i < n; i++)
    for (u32 b = list[i].base >> 16; b <= (list[i].base + list[i].size - 1) >> 16; b++) blocks[b] = 1;
  for (u32 b = 0; b < 65536;) {
    if (!blocks[b]) { b++; continue; }
    u32 end = b;
    while (end < 65536 && blocks[end]) end++;
    if (VirtualAllocEx(child, (void *)(b << 16), (SIZE_T)(end - b) << 16, MEM_RESERVE, PAGE_NOACCESS))
      for (u32 k = b; k < end; k++) blocks[k] = 2;
    else
      for (u32 k = b; k < end; k++)
        if (VirtualAllocEx(child, (void *)(k << 16), 0x10000, MEM_RESERVE, PAGE_NOACCESS)) blocks[k] = 2;
    b = end;
  }

  unsigned char *buffer = NULL;
  u32 capacity = 0;
  int skipped = 0, image_ok = 0;
  for (int i = 0; i < n; i++) {
    if (list[i].size > capacity) buffer = realloc(buffer, capacity = list[i].size);
    if (_fseeki64(in, list[i].offset, SEEK_SET) || fread(buffer, 1, list[i].size, in) != list[i].size) return 0;
    // Commit block by block (a region may span several reservations) and only inside blocks
    // reserved above: everything else already belongs to the new process.
    int placed = 1;
    for (u32 done = 0; done < list[i].size;) {
      u32 at = list[i].base + done;
      u32 piece = 0x10000 - (at & 0xffff);
      if (piece > list[i].size - done) piece = list[i].size - done;
      if (!(blocks[at >> 16] == 2 && VirtualAllocEx(child, (void *)at, piece, MEM_COMMIT, PAGE_EXECUTE_READWRITE) &&
            WriteProcessMemory(child, (void *)at, buffer + done, piece, NULL)))
        placed = 0;
      done += piece;
    }
    int is_code = list[i].base <= 0x5b4dc0 && list[i].base + list[i].size > 0x5b4dc0;
    if (is_code && placed) image_ok = 1;
    if (!placed) {
      if (getenv("DYNO_VERBOSE")) fprintf(stderr, "skipped %08x +%x\n", list[i].base, list[i].size);
      skipped++;
    }
  }
  fclose(in);
  free(buffer);
  if (skipped) fprintf(stderr, "%d of %d regions could not be placed\n", skipped, n);
  if (!image_ok) fprintf(stderr, "the game code could not be placed\n");
  return image_ok;
}

static int parent(int argc, char **argv) {
  char self[MAX_PATH], command[2 * MAX_PATH];
  GetModuleFileNameA(NULL, self, sizeof self);
  int pc53 = argc > 2 && !strcmp(argv[2], "--pc53");
  snprintf(command, sizeof command, "\"%s\" --child %d", self, pc53);
  STARTUPINFOA si = { sizeof si };
  PROCESS_INFORMATION pi;
  // A new process puts its stack and heap at random low addresses. If one of them lands on the
  // game's range, start another process.
  for (int attempt = 1;; attempt++) {
    if (!CreateProcessA(self, command, NULL, NULL, TRUE, CREATE_SUSPENDED, NULL, NULL, &si, &pi)) return 1;
    if (place_snapshot(pi.hProcess, argv[1])) break;
    TerminateProcess(pi.hProcess, 1);
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    if (attempt == 8) return 1;
  }
  ResumeThread(pi.hThread);
  WaitForSingleObject(pi.hProcess, INFINITE);
  DWORD code = 1;
  GetExitCodeProcess(pi.hProcess, &code);
  return (int)code;
}

// ---------------------------------------------------------------- child: call the game

// __thiscall seen from C: the object goes in ECX, EDX is unused.
typedef void(__fastcall *Compute)(void *car, void *edx, int gameMode, int withDyno, int packages);
typedef double(__fastcall *Value)(void *car, void *edx);

static DWORD fault_address, fault_data;
static int note_fault(EXCEPTION_POINTERS *e) {
  fault_address = (DWORD)e->ExceptionRecord->ExceptionAddress;
  fault_data = e->ExceptionRecord->NumberParameters > 1 ? (DWORD)e->ExceptionRecord->ExceptionInformation[1] : 0;
  return EXCEPTION_EXECUTE_HANDLER;
}

static void print_floats(const char *name, const float *values, int n) {
  printf(",\"%s\":[", name);
  for (int i = 0; i < n; i++) printf("%s%.9g", i ? "," : "", _finite(values[i]) ? values[i] : 0.0f);
  printf("]");
}

static __declspec(align(16)) unsigned char car_object[OBJECT_SIZE];

static void setup_car(int type, unsigned uniques, const unsigned char *sliders, const int *parts, int partCount) {
  unsigned char *car = car_object;
  memset(car, 0, OBJECT_SIZE);
  *(int *)car = type;
  car[4] = 0xff;
  *(int *)(car + TUNING) = type;
  *(unsigned char **)(car + TUNING + 8) = car + SETUP;
  *(unsigned char **)(car + TUNING + 12) = car + PHYSICS;
  // Same start values as the car objects found in the game's memory.
  *(int *)(car + TUNING + 4) = 1;
  // Speed/thrust curve of the car: 64 samples stored inside the object.
  *(int *)(car + 0x55c) = 64;
  *(unsigned char **)(car + 0x56c) = car + 0x45c;
  car[0x570] = 0xff;
  for (int i = 0; i < partCount; i++)
    if (parts[i] >= 0 && parts[i] < PART_COUNT) car[PART_FLAGS + parts[i]] = 1;
  for (int i = 0; i < 10; i++) *(int *)(car + UNIQUE_FLAGS + 4 * i) = (uniques >> i) & 1;
  memcpy(car + SLIDERS, sliders, SLIDER_COUNT);
}

// Slider positions as the game stores them: 41 bytes, 100 = middle. "-" keeps the middle.
static void parse_sliders(const char *text, unsigned char *out) {
  memset(out, 100, SLIDER_COUNT);
  if (strlen(text) != 2 * SLIDER_COUNT) return;
  for (int i = 0; i < SLIDER_COUNT; i++) {
    unsigned value;
    if (sscanf(text + 2 * i, "%2x", &value) == 1) out[i] = (unsigned char)value;
  }
}

static void run(int type, int gameMode, unsigned uniques, const char *text, const int *parts, int partCount, unsigned precision) {
  unsigned char *car = car_object, sliders[SLIDER_COUNT];
  parse_sliders(text, sliders);
  setup_car(type, uniques, sliders, parts, partCount);

  unsigned int old = 0;
  double top = 0, accelBar = 0, topBar = 0, handlingBar = 0;
  __try {
    // Direct3D leaves the game's FPU in single precision.
    __control87_2(precision, _MCW_PC, &old, NULL);
    ((Compute)0x005b4dc0)(car, 0, gameMode, 1, 1);
    top = ((Value)0x005b5930)(car, 0);
    accelBar = ((Value)0x005b53a0)(car, 0);
    topBar = ((Value)0x005b6a20)(car, 0);
    handlingBar = ((Value)0x005b5490)(car, 0);
    __control87_2(_PC_53, _MCW_PC, &old, NULL);
  } __except (note_fault(GetExceptionInformation())) {
    __control87_2(_PC_53, _MCW_PC, &old, NULL);
    printf("{\"type\":%d,\"error\":\"fault at %08lx reading %08lx\"}\n", type, fault_address, fault_data);
    return;
  }

  const float *f = (const float *)car;
  printf("{\"type\":%d,\"mode\":%d,\"class\":%d,\"area\":%.9g", type, gameMode, car[4], f[2]);
  printf(",\"t60\":%.9g,\"t100\":%.9g,\"quarter\":%.9g,\"quarterSpeed\":%.9g", f[5], f[6], f[7], f[8]);
  printf(",\"topSpeed\":%.9g,\"accelBar\":%.9g,\"topBar\":%.9g,\"handlingBar\":%.9g", top, accelBar, topBar, handlingBar);
  print_floats("object", f, 0x560 / 4);
  printf("}\n");
}

// ---------------------------------------------------------------- the Performance Tuning menu

typedef char(__fastcall *Has)(void *view, void *edx, int id);
typedef double(__fastcall *Query)(void *view, void *edx, int id, int bar, int shown);
typedef void(__fastcall *Apply)(void *view, void *edx, float value, int id, int bar, int shown);

#define HAS ((Has)0x0059b080)
#define SHOWN ((Query)0x005b3e40)    // value of a stored position
#define LIMIT_LOW ((Query)0x005b2ba0) // how far this slider goes with the installed parts
#define LIMIT_HIGH ((Query)0x005b2bd0)
#define SCALE_LOW ((Query)0x005b0bd0) // ends of the drawn scale
#define SCALE_HIGH ((Query)0x005b0c00)
#define APPLY ((Apply)0x005b4670)

#define VIEW (car_object + TUNING)

static float query(Query f, int id, int bar) { return (float)f(VIEW, 0, id, bar, 1); }
/** The menu treats an upper end of exactly zero as one. */
static float upper(float v) { return v == 0.0f ? 1.0f : v; }

static float slider_value(int id) {
  float v = query(SHOWN, id, 0);
  float high = upper(query(SCALE_HIGH, id, 0)), low = query(SCALE_LOW, id, 0);
  if (v > high) v = high;
  if (v < low) v = low;
  return v;
}

/** One press, as the menu's own handlers do it; every conversion and store is the game's code. */
static void press(int id, int bar, int more) {
  int graph = id == 23 || id == 24;
  if (!HAS(VIEW, 0, id)) return;
  float low = query(LIMIT_LOW, id, graph ? bar : 0);
  float real_high = query(LIMIT_HIGH, id, graph ? bar : 0);
  float high = upper(real_high);
  float value = graph ? query(SHOWN, id, bar) : slider_value(id);
  float step = graph || id == 16 ? (float)fabs(real_high - low) * 0.1f : (real_high - low) * (1.0f / 30.0f);
  float next = more ? value + step : value - step;
  if (more && next > high) next = high;
  if (!more && next < low) next = low;
  if (graph) {
    float bottom = (float)((int)query(SCALE_LOW, id, 0) / 50) * 50.0f;
    float top = (float)((int)upper(query(SCALE_HIGH, id, 0)) / 50 + 1) * 50.0f;
    if (bottom < 0.0f) bottom = 0.0f;
    if (more && next > top) next = top;
    if (!more && next < bottom) next = bottom;
  }
  if ((graph || id == 16) && next == value) return;
  APPLY(VIEW, 0, next, id, graph ? bar : 0, 1);
}

static void print_item(int id, int bar, int *first) {
  int graph = id == 23 || id == 24;
  printf("%s[%d,%d,%.9g,%.9g,%.9g,%.9g,%.9g]", *first ? "" : ",", id, bar,
         graph ? query(SHOWN, id, bar) : slider_value(id), query(LIMIT_LOW, id, bar), query(LIMIT_HIGH, id, bar),
         query(SCALE_LOW, id, 0), query(SCALE_HIGH, id, 0));
  *first = 0;
}

static void menu(int type, int gameMode, unsigned uniques, const char *text, char *presses, const int *parts, int partCount, unsigned precision) {
  unsigned char sliders[SLIDER_COUNT];
  parse_sliders(text, sliders);
  unsigned int old = 0;
  __try {
    __control87_2(precision, _MCW_PC, &old, NULL);
    setup_car(type, uniques, sliders, parts, partCount);
    ((Compute)0x005b4dc0)(car_object, 0, gameMode, 1, 1);
    for (char *p = presses; *p && *p != '-';) {
      int id = (int)strtol(p, &p, 10), bar = 0;
      char kind = 0;
      if (*p == '.') bar = (int)strtol(p + 1, &p, 10);
      if (*p == '.') kind = p[1], p += 2;
      if (*p == ',') p++;
      if (id < 0 || id > 24 || bar < 0 || bar > 8 || !kind) break;
      if (kind != 'Z') {
        press(id, bar, kind == 'R');
        continue;
      }
      // "Reset to default" puts the stored positions back to the middle; the car is computed anew.
      memcpy(sliders, car_object + SLIDERS, SLIDER_COUNT);
      if (id == 23) memset(sliders + 23, 100, 9);
      else if (id == 24) memset(sliders + 32, 100, 9);
      else if (id == 16 || id == 17) sliders[16] = sliders[17] = 100;
      else sliders[id] = 100;
      setup_car(type, uniques, sliders, parts, partCount);
      ((Compute)0x005b4dc0)(car_object, 0, gameMode, 1, 1);
    }
    printf("{\"type\":%d,\"bytes\":\"", type);
    for (int i = 0; i < SLIDER_COUNT; i++) printf("%02x", car_object[SLIDERS + i]);
    printf("\",\"shown\":[");
    int first = 1;
    for (int id = 0; id <= 24; id++) {
      if (!HAS(VIEW, 0, id)) continue;
      if (id < 23) print_item(id, 0, &first);
      else for (int bar = 0; bar < 9; bar++) print_item(id, bar, &first);
    }
    printf("]");
    // Torque and turbo curve as the menu leaves them.
    print_floats("curves", (const float *)(car_object + 0x230), 18);
    printf("}\n");
    __control87_2(_PC_53, _MCW_PC, &old, NULL);
  } __except (note_fault(GetExceptionInformation())) {
    __control87_2(_PC_53, _MCW_PC, &old, NULL);
    printf("\n{\"type\":%d,\"error\":\"fault at %08lx reading %08lx\"}\n", type, fault_address, fault_data);
  }
}

// ---------------------------------------------------------------- a new car, as the dealer makes it

#define CAR_DB ((unsigned char *)0x0083ad90) // the player's cars; stock catalogue at its start
#define STOCK_COUNT (*(int *)(CAR_DB + 0x540))
#define STOCK_SIZE 0x1c
#define RECORD_SIZE 0x7f8    // career record in memory
#define SAVED_SIZE 0x7f2     // the same record in a savegame

typedef void(__fastcall *Reset)(void *owned, void *edx);
typedef void(__fastcall *Create)(void *record, void *edx, u32 handle, void *stock);
typedef void *(__fastcall *Serialize)(void *record, void *edx, void *out, int *remaining);

#define RESET_OWNED ((Reset)0x00503e70)
#define FROM_STOCK ((Create)0x00516b90)
#define SERIALIZE ((Serialize)0x00516620)

static void newcar(int index, u32 handle, unsigned precision) {
  static __declspec(align(16)) unsigned char record[RECORD_SIZE + 64], out[SAVED_SIZE + 64];
  unsigned int old = 0;
  __try {
    if (index < 0 || index >= STOCK_COUNT) { printf("{\"error\":\"no stock car %d\",\"count\":%d}\n", index, STOCK_COUNT); return; }
    memset(record, 0, sizeof record);
    memset(out, 0, sizeof out);
    // As FUN_00516480 prepares a career slot and FUN_005348e0 buys a car into it.
    RESET_OWNED(record + 0x434, 0);
    *(u32 *)(record + 8) = handle;
    __control87_2(precision, _MCW_PC, &old, NULL);
    FROM_STOCK(record, 0, handle, CAR_DB + index * STOCK_SIZE);
    __control87_2(_PC_53, _MCW_PC, &old, NULL);
    *(u32 *)(record + 0x14) = 4;
    record[0x7f4] = 0;
    record[0x7f5] = 1;
    int remaining = SAVED_SIZE;
    SERIALIZE(record, 0, out, &remaining);
    printf("{\"index\":%d,\"count\":%d,\"remaining\":%d,\"record\":\"", index, STOCK_COUNT, remaining);
    for (int i = 0; i < SAVED_SIZE; i++) printf("%02x", out[i]);
    printf("\"}\n");
  } __except (note_fault(GetExceptionInformation())) {
    __control87_2(_PC_53, _MCW_PC, &old, NULL);
    printf("{\"index\":%d,\"error\":\"fault at %08lx reading %08lx\"}\n", index, fault_address, fault_data);
  }
}

// ---------------------------------------------------------------- the player's cars of a savegame

#define CARS_SIZE 39230      // the cars at the start of a savegame's data

typedef unsigned char *(__fastcall *Block)(void *db, void *edx, void *data, int size);
typedef unsigned char *(__fastcall *Find)(void *db, void *edx, u32 handle);

#define LOAD_CARS ((Block)0x00516850)
#define SAVE_CARS ((Block)0x005166b0)
#define FIND_CAR ((Find)0x00503680) // a career car by its slot handle

// The cars as the game would save them right now.
static void dump_cars(const char *path) {
  static unsigned char out[CARS_SIZE + 64];
  __try {
    int written = (int)(SAVE_CARS(CAR_DB, 0, out, CARS_SIZE) - out);
    FILE *file = fopen(path, "wb");
    size_t put = file ? fwrite(out, 1, CARS_SIZE, file) : 0;
    if (file) fclose(file);
    if (put != CARS_SIZE) printf("{\"error\":\"cannot write the cars\"}\n");
    else printf("{\"written\":%d}\n", written);
  } __except (note_fault(GetExceptionInformation())) {
    printf("{\"error\":\"fault at %08lx reading %08lx\"}\n", fault_address, fault_data);
  }
}

// The game reads the cars as it does when it loads a profile, then writes them again.
static void cars(const char *path) {
  static unsigned char in[CARS_SIZE + 64], out[CARS_SIZE + 64];
  FILE *file = fopen(path, "rb");
  size_t got = file ? fread(in, 1, CARS_SIZE, file) : 0;
  if (file) fclose(file);
  if (got != CARS_SIZE) { printf("{\"error\":\"cannot read the cars\"}\n"); return; }
  __try {
    LOAD_CARS(CAR_DB, 0, in, CARS_SIZE);
    int written = (int)(SAVE_CARS(CAR_DB, 0, out, CARS_SIZE) - out);
    int differences = 0, first = -1;
    for (int i = 0; i < CARS_SIZE; i++)
      if (in[i] != out[i]) { differences++; if (first < 0) first = i; }
    printf("{\"written\":%d,\"differences\":%d,\"first\":%d,\"career\":[", written, differences, first);
    for (int i = 0; i < 5; i++) {
      const unsigned char *record = CAR_DB + 0x5954 + i * RECORD_SIZE;
      u32 handle = *(const u32 *)(record + 8);
      printf("%s[%u,%d,%d,%d,%u]", i ? "," : "", handle, FIND_CAR(CAR_DB, 0, handle) == record,
             record[0x7f5], record[0x7f4], *(const u32 *)(record + 0x20));
    }
    printf("]}\n");
  } __except (note_fault(GetExceptionInformation())) {
    printf("{\"error\":\"fault at %08lx reading %08lx\"}\n", fault_address, fault_data);
  }
}

// ---------------------------------------------------------------- career progress of a savegame

#define DATA_SIZE 54930                          // the data of a savegame: cars, then career, ...
#define CAREER ((unsigned char *)0x0085ad40)
#define CAREER_CAR (*(u32 *)(CAREER + 0x8740))   // slot handle of the car the career drives
#define PART_GATES (*(int *)0x00838460)          // parts that can be locked, three levels each

typedef void(__fastcall *Stats)(void *career, void *edx, void *out);
typedef char(__cdecl *Bought)(int flags, int part);

#define LOAD_CAREER ((Block)0x00529230)
#define CAREER_STATS ((Stats)0x00528a60)
#define PERF_BOUGHT ((Bought)0x005155a0)         // flag 2: bought for the driven car

// The shop's lock check takes the part in EAX and its level in EDI.
static int part_open(int part, int level) {
  int open;
  __asm {
    push 4
    mov eax, part
    mov edi, level
    mov ecx, 0x00515360
    call ecx
    add esp, 4
    movzx eax, al
    mov open, eax
  }
  return open;
}

// The game loads cars and career of a savegame and answers what its shops and statistics say.
static void career(const char *path) {
  static unsigned char in[DATA_SIZE + 64];
  static u32 stats[0x200];
  FILE *file = fopen(path, "rb");
  size_t got = file ? fread(in, 1, DATA_SIZE, file) : 0;
  if (file) fclose(file);
  if (got != DATA_SIZE) { printf("{\"error\":\"cannot read the savegame data\"}\n"); return; }
  __try {
    LOAD_CARS(CAR_DB, 0, in, CARS_SIZE);
    LOAD_CAREER(CAREER, 0, in + CARS_SIZE, DATA_SIZE - CARS_SIZE);
    CAREER_STATS(CAREER, 0, stats);
    int open = 0, parts = PART_GATES;
    for (int part = 1; part <= parts; part++)
      for (int level = 1; level <= 3; level++) open += part_open(part, level);
    const float *f = (const float *)stats;
    printf("{\"parts\":%d,\"open\":%d,\"events\":%.9g,\"gated\":%.9g,\"overall\":%.9g,\"stage\":%u,\"money\":%d,\"bought\":[",
           3 * parts, open, f[0x1a], f[0x15], f[0x26], stats[0x1b], *(const int *)(CAREER + 0x7134));
    for (int i = 0; i < 5; i++) {
      CAREER_CAR = *(const u32 *)(CAR_DB + 0x5954 + i * RECORD_SIZE + 8);
      int bought = 0;
      for (int part = 0; part < 128; part++) bought += PERF_BOUGHT(2, part) != 0;
      printf("%s%d", i ? "," : "", bought);
    }
    printf("]}\n");
  } __except (note_fault(GetExceptionInformation())) {
    printf("{\"error\":\"fault at %08lx reading %08lx\"}\n", fault_address, fault_data);
  }
}

static void list_cars(void) {
  __try {
    const unsigned char *table = *(unsigned char **)CAR_TABLE_PTR;
    printf("{\"cars\":[");
    for (int i = 0; i < 64; i++) {
      const char *name = (const char *)table + i * CAR_RECORD_SIZE;
      int n = 0;
      while (n < 24 && name[n] >= 32 && name[n] < 127 && name[n] != '"' && name[n] != '\\') n++;
      printf("%s\"%.*s\"", i ? "," : "", n, name);
    }
    printf("]}\n");
  } __except (note_fault(GetExceptionInformation())) {
    printf("\"]}\n{\"error\":\"car table fault at %08lx reading %08lx\"}\n", fault_address, fault_data);
  }
}

static int child(unsigned precision) {
  static char line[1 << 16];
  setvbuf(stdout, NULL, _IOLBF, 1 << 16);
  list_cars();
  fflush(stdout);
  while (fgets(line, sizeof line, stdin)) {
    char *word = strtok(line, " \r\n");
    if (!word) continue;
    if (!strcmp(word, "quit")) break;
    if (!strcmp(word, "newcar")) {
      // newcar <stock index> <slot handle, hex>
      char *index = strtok(NULL, " \r\n"), *handle = strtok(NULL, " \r\n");
      if (index && handle) newcar(atoi(index), (u32)strtoul(handle, NULL, 16), precision);
      fflush(stdout);
      continue;
    }
    if (!strcmp(word, "cars") || !strcmp(word, "dumpcars") || !strcmp(word, "career")) {
      // cars|dumpcars <file with the cars of a savegame>, career <file with its whole data>
      char *path = strtok(NULL, "\r\n");
      if (path) (!strcmp(word, "cars") ? cars : !strcmp(word, "career") ? career : dump_cars)(path);
      fflush(stdout);
      continue;
    }
    int is_menu = !strcmp(word, "menu");
    if (!is_menu && strcmp(word, "run")) continue;
    // run <type> <mode> <unique bits> <82 hex slider digits or -> [part ids...]
    // menu <type> <mode> <unique bits> <82 hex slider digits or -> <presses or -> [part ids...]
    char *head[5];
    int h = 0, wanted = is_menu ? 5 : 4;
    while (h < wanted && (head[h] = strtok(NULL, " \r\n"))) h++;
    if (h < wanted) continue;
    char sliders[2 * SLIDER_COUNT + 2];
    snprintf(sliders, sizeof sliders, "%s", head[3]);
    int type = atoi(head[0]), parts[PART_COUNT], n = 0;
    while (n < PART_COUNT && (word = strtok(NULL, " \r\n"))) parts[n++] = atoi(word);
    if (type < 0 || type > 63) continue;
    if (is_menu) menu(type, atoi(head[1]), (unsigned)atoi(head[2]), sliders, head[4], parts, n, precision);
    else run(type, atoi(head[1]), (unsigned)atoi(head[2]), sliders, parts, n, precision);
    fflush(stdout);
  }
  return 0;
}

int main(int argc, char **argv) {
  if (argc == 3 && !strcmp(argv[1], "--child")) return child(atoi(argv[2]) ? _PC_53 : _PC_24);
  if (argc < 2) { fprintf(stderr, "usage: dyno <snapshot> [--pc53]\n"); return 2; }
  return parent(argc, argv);
}
