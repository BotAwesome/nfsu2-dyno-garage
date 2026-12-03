# NFSU2 Dyno Garage

Web app (React, Vite, single-file build) that rebuilds the garage dyno of Need for Speed Underground 2.
The owner wants to do as little by hand as possible: verify against the game yourself, headless.

## Commands

| Command | What it does | Needs |
|---|---|---|
| `npm test` | math and savegame tests | nothing |
| `npm run build` | writes `dist/index.html` | nothing |
| `npm run game:verify` | compares the rebuild with the game's own code: 31 cars × 11 upgrade sets (`tools/headless/data/report.json`) and 600 random setups (`verify-tune.mjs`, `--show` prints the first mismatch) | snapshot |
| `npm run game:ask -- COROLLA "[0,0,0,3,3,0,0,3,0,0]"` | one car as the game computes it (JSON) | snapshot |
| `npm run game:snapshot` | builds the helpers and copies the memory of the running game | game running once, VS C++ Build Tools |

Never ask the owner to read dyno values from the screen or to drive the game when the headless
tools can answer. A new snapshot is only needed if `tools/headless/data/speed2.snapshot` is missing
or the game's mods changed. The snapshot (about 800 MB) stays local; do not copy or upload it.

## After changing anything in `src/physics/`

1. `npm test`
2. `npm run game:verify` (exit code 1 = mismatch; read `report.json`)
3. `npm run build`

## Headless dyno

`tools/headless/dyno.exe` maps the snapshot into a new 32-bit process at the original addresses and
calls the game's functions. Package levels order: weight, drivetrain, nos, engine, turbo,
suspension, brakes, ecu, tires, aero.

| Address | Function |
|---|---|
| `0x5b4dc0` | computes a car object (thiscall: mode, withDyno, packages) |
| `0x5b06a0` | garage test run: 0-60, 0-100, quarter mile |
| `0x5b5930` | top speed in m/s |
| `0x5b53a0` / `0x5b6a20` / `0x5b5490` | bars: acceleration / top speed / handling |
| `0x5ac7d0` | shift points |

Car object offsets: type 0x0, results 0x14..0x20, physics 0x30, mass 0x140, gears 0x208,
rpm 0x220, torque 0x230, setup 0x2e0, installed part flags 0x330, tuning view 0x374,
thrust curve 0x55c.

Bar and rating scales: data chunk `0x34A32` (in memory at `0x86b3d0`), read by `extract_cars.py`.
Numbers in `game.json` keep full single precision; do not round them.

## Savegames (`src/save/`)

Profile = 54966 bytes with three EA CRC32 checksums; car records are described in `records.js`,
their positions in `profile.js`. nfsu2.xyz exports a ZIP (profile plus `GARAGE.DAT`). Write only the
car fields. The rating in a record is the stock rating: never overwrite it.
Treat the player's save files as read-only; test with copies or synthetic profiles.
