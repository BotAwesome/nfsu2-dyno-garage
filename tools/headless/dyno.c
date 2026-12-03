// Runs the game's own garage dyno without the game: the memory snapshot of speed2.exe is mapped
// into a fresh process at the original addresses and the original functions are called.
//
// usage: dyno <snapshot> [--pc53]        then one request per line on stdin:
//   run <carType> <gameMode> <uniqueBits> <sliderHex|-> [part ids...]      -> one JSON line
//   quit
#include <windows.h>
#include <float.h>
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

static void run(int type, int gameMode, unsigned uniques, const char *sliders, const int *parts, int partCount, unsigned precision) {
  static __declspec(align(16)) unsigned char car[OBJECT_SIZE];
  memset(car, 0, sizeof car);
  *(int *)car = type;
  car[4] = 0xff;
  *(int *)(car + TUNING) = type;
  *(unsigned char **)(car + TUNING + 8) = car + SETUP;
  *(unsigned char **)(car + TUNING + 12) = car + PHYSICS;
  // Same start values as the car objects found in the game's memory.
  *(int *)(car + TUNING + 4) = 1;
  memset(car + SLIDERS, 100, SLIDER_COUNT);
  // Speed/thrust curve of the car: 64 samples stored inside the object.
  *(int *)(car + 0x55c) = 64;
  *(unsigned char **)(car + 0x56c) = car + 0x45c;
  car[0x570] = 0xff;
  for (int i = 0; i < partCount; i++)
    if (parts[i] >= 0 && parts[i] < PART_COUNT) car[PART_FLAGS + parts[i]] = 1;
  for (int i = 0; i < 10; i++) *(int *)(car + UNIQUE_FLAGS + 4 * i) = (uniques >> i) & 1;
  // Slider positions as the game stores them: 41 bytes, 100 = middle. "-" keeps the middle.
  if (strlen(sliders) == 2 * SLIDER_COUNT)
    for (int i = 0; i < SLIDER_COUNT; i++) {
      unsigned value;
      if (sscanf(sliders + 2 * i, "%2x", &value) == 1) car[SLIDERS + i] = (unsigned char)value;
    }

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
  char line[1024];
  setvbuf(stdout, NULL, _IOLBF, 1 << 16);
  list_cars();
  fflush(stdout);
  while (fgets(line, sizeof line, stdin)) {
    char *word = strtok(line, " \r\n");
    if (!word) continue;
    if (!strcmp(word, "quit")) break;
    if (strcmp(word, "run")) continue;
    // run <type> <mode> <unique bits> <82 hex slider digits or -> [part ids...]
    const char *head[4];
    int h = 0;
    while (h < 4 && (head[h] = strtok(NULL, " \r\n"))) h++;
    if (h < 4) continue;
    char sliders[2 * SLIDER_COUNT + 2];
    snprintf(sliders, sizeof sliders, "%s", head[3]);
    int type = atoi(head[0]), parts[PART_COUNT], n = 0;
    while (n < PART_COUNT && (word = strtok(NULL, " \r\n"))) parts[n++] = atoi(word);
    if (type < 0 || type > 63) continue;
    run(type, atoi(head[1]), (unsigned)atoi(head[2]), sliders, parts, n, precision);
    fflush(stdout);
  }
  return 0;
}

int main(int argc, char **argv) {
  if (argc == 3 && !strcmp(argv[1], "--child")) return child(atoi(argv[2]) ? _PC_53 : _PC_24);
  if (argc < 2) { fprintf(stderr, "usage: dyno <snapshot> [--pc53]\n"); return 2; }
  return parent(argc, argv);
}
