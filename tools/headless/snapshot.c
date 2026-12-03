// Copies the memory of a running speed2.exe into a file. Read-only: the game is not changed.
// Format: "NFSUSNP1", then records { u32 base, u32 size, u32 protect, bytes[size] }.
#include <windows.h>
#include <tlhelp32.h>
#include <stdio.h>
#include <string.h>
#include <stdlib.h>

static DWORD find_process(const char *name) {
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
  PROCESSENTRY32 entry = { sizeof entry };
  DWORD pid = 0;
  for (BOOL ok = Process32First(snap, &entry); ok; ok = Process32Next(snap, &entry))
    if (!_stricmp(entry.szExeFile, name)) pid = entry.th32ProcessID;
  CloseHandle(snap);
  return pid;
}

// Base addresses of the game and of the mods that live in its folder (their hooks sit in the code).
static int game_modules(DWORD pid, DWORD_PTR *bases, int max) {
  HANDLE snap = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
  MODULEENTRY32 m = { sizeof m };
  char folder[MAX_PATH] = "";
  int n = 0;
  if (Module32First(snap, &m)) {
    strcpy(folder, m.szExePath);
    char *slash = strrchr(folder, '\\');
    if (slash) slash[1] = 0;
    do {
      if (n < max && !_strnicmp(m.szExePath, folder, strlen(folder))) {
        bases[n++] = (DWORD_PTR)m.modBaseAddr;
        printf("  %08lx %s\n", (DWORD)(DWORD_PTR)m.modBaseAddr, m.szModule);
      }
    } while (Module32Next(snap, &m));
  }
  CloseHandle(snap);
  return n;
}

int main(int argc, char **argv) {
  if (argc != 2) { fprintf(stderr, "usage: snapshot <out file>\n"); return 2; }
  DWORD pid = find_process("speed2.exe");
  if (!pid) { fprintf(stderr, "speed2.exe is not running\n"); return 1; }
  HANDLE game = OpenProcess(PROCESS_QUERY_INFORMATION | PROCESS_VM_READ, FALSE, pid);
  if (!game) { fprintf(stderr, "cannot open the game (error %lu)\n", GetLastError()); return 1; }
  FILE *out = fopen(argv[1], "wb");
  if (!out) { fprintf(stderr, "cannot write %s\n", argv[1]); return 1; }
  fwrite("NFSUSNP1", 1, 8, out);
  static DWORD_PTR bases[256];
  int modules = game_modules(pid, bases, 256);

  MEMORY_BASIC_INFORMATION info;
  unsigned char *address = (unsigned char *)0x10000;
  unsigned long long total = 0;
  unsigned regions = 0;
  while ((ULONG_PTR)address < 0xFFFE0000u && VirtualQueryEx(game, address, &info, sizeof info)) {
    unsigned char *next = (unsigned char *)info.BaseAddress + info.RegionSize;
    // The game, its mods and the data they allocated; system libraries are not needed.
    int ofGame = 0;
    for (int i = 0; i < modules; i++) ofGame |= (DWORD_PTR)info.AllocationBase == bases[i];
    int wanted = info.State == MEM_COMMIT && !(info.Protect & (PAGE_GUARD | PAGE_NOACCESS)) &&
                 (info.Type == MEM_PRIVATE || ofGame);
    if (wanted) {
      unsigned char *data = malloc(info.RegionSize);
      SIZE_T got = 0;
      if (data && ReadProcessMemory(game, info.BaseAddress, data, info.RegionSize, &got) && got == info.RegionSize) {
        DWORD head[3] = { (DWORD)(DWORD_PTR)info.BaseAddress, (DWORD)info.RegionSize, info.Protect };
        fwrite(head, sizeof head, 1, out);
        fwrite(data, 1, got, out);
        total += got;
        regions++;
      }
      free(data);
    }
    if (next <= address) break;
    address = next;
  }
  fclose(out);
  CloseHandle(game);
  printf("%u regions, %.1f MB\n", regions, total / 1048576.0);
  return 0;
}
