# NFSU2 Dyno Garage

Web app (React, Vite, single-file build) that rebuilds the garage dyno of Need for Speed Underground 2.
The owner wants to do as little by hand as possible: verify against the game yourself, headless.

## Commands

| Command | What it does | Needs |
|---|---|---|
| `npm test` | math and savegame tests | nothing |
| `npm run build` | writes `dist/index.html` | nothing |
| `npm run game:verify` | compares the rebuild with the game's own code: 31 cars × 11 upgrade sets (`tools/headless/data/report.json`), 600 random setups (`verify-tune.mjs`), 1500 tuning menu cases plus 20 transfer plans (`verify-menu.mjs`) and the garage and career writing (`verify-save.mjs`); `--show` prints the first mismatch | snapshot |
| `npm run game:stock` | regenerates `src/data/stockcars.json` and `career.json` | snapshot |
| `npm run game:render [-- CAR --out DIR]` | renders `src/assets/cars/*.webp` from `../CARS` (no running game) | Python, numpy, Pillow |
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

## Performance Tuning menu (`src/physics/menu.js`, `transfer.js`)

Displayed values, limits and button presses; `runMenu` in `oracle.mjs` plays presses in the game.
Sliders move by 1/30 of their current range, nitrous and graph bars by 1/10; the stored byte is
`trunc(position*100 + 100.5)`. "Reset to default" resets one slider, or all nine bars.

| Address | Function |
|---|---|
| `0x5b3e40` / `0x5b2ba0` / `0x5b2bd0` | shown value / slider low / high (thiscall on car+0x374: id, bar, shown) |
| `0x5b4670` | sets a shown value, stores positions, pushes neighbours |
| `0x5aca50` / `0x5b09a0` | full raw range / drawn scale |
| `0x599d90` / `0x5997e0` | take unique bonuses off / add them around every change |
| `0x50fe90` | slider id to label in the language files |

## Design Garage

The car planner was split off on 2026-12-05 into its own project, Design Garage (`../DesignGarage`).
`src/save/`, `src/physics/`, `src/data/`, the car pictures and `tools/headless/` exist there as copies;
a fix in the savegame code belongs in both: compare with `git diff --no-index`. Its snapshot is a hard
link to this one; after a new `game:snapshot` link it again.

## Car pictures (`tools/render/`)

Only the rendered pictures belong in the project. Never copy, commit or publish the game's model or
texture files or anything extracted from them (meshes, textures): decided by the owner.
`nfs.py` reads `GEOMETRY.BIN`/`TEXTURES.BIN` (JDLZ blocks; HUFF textures are skipped), parts are found
by the hash of their name (`<CAR>_KIT00_<PART>_A`). Car space: x forward, y left, z up; the wheel
model shows its face towards -y. Wheel positions come from the car type table in `GlobalB.lzc`.

## Savegames (`src/save/`)

Profile = 54966 bytes with three EA CRC32 checksums; car records are described in `records.js`,
their positions in `profile.js`, adding/removing/unlocking cars in `slots.js`, career progress in
`career.js`. Write only what the player's action covers. The rating in a record is the stock rating:
never overwrite it. Treat the player's save files as read-only; test with copies or synthetic
profiles (`test/synthetic.js`).

nfsu2.xyz exports a ZIP: profile, `GARAGE.DAT` (career slots 6–10) and `MODPARTS.DAT`. Both carry an
FNV-1a 64 of the profile's cars part (`web.js`); renew it whenever the cars change, or the browser game
ignores the file.

| Address | Function (headless commands `newcar`, `dumpcars`, `cars`, `career`) |
|---|---|
| `0x5348e0` / `0x516b90` | buys a car into a career slot / creates it from the dealer's stock entry |
| `0x5166b0` / `0x516850` | saves / loads the player's cars |
| `0x529230` / `0x528a60` | loads the career / career statistics |
| `0x515360` / `0x5155a0` | is a part level open (EAX part, EDI level) / performance part bought |

In a hidden Browser pane Chromium holds back a dialog's `close` event until a frame is drawn; a
scripted browser check has to dispatch it on the closed dialog.

## Layout

The desktop target is a 1920×1080 monitor: at 125 % Windows scaling (what the owner uses) that is
about 1536×826 CSS px, at 100 % about 1920×950. The tuning page of the simple view should fit both
without scrolling. Only the page scrolls: no column gets a scrollbar of its own. Button classes sit in `@layer components`, so utilities on
a button win.
Pages are chosen by the address hash (`src/ui/usePage.js`).

Phone means narrower than 48rem (`PHONE` in `src/ui/useMedia.js`, the same width in `src/index.css`): pages
as a bottom bar, the dyno buttons docked above it (a portal, because a blurred window would trap a
fixed bar). Check 320 and 375 px.

The owner wants no stock emoji: symbols come from `src/ui/Glyph.jsx`, the logo from `src/ui/Logo.jsx`.
Texts stay short.

## Versions and custom cars (Underground 2 Revived)

Same as in Design Garage: `prefs.version` (`original` | `revived`, asked once, `VersionAsk.jsx`), and the custom cars of
Revived (S2000, Integra, Impreza 2.5 RS) are read from `MODPARTS.DAT` (`save/web.js`, `savefile.js`): the profile holds
them as their base car, here they get their own name and are tuned as that base car (`physicsId`). The savegame code is
shared with Design Garage; copy fixes both ways. Underground 1 vinyls and spoilers sit in `MODPARTS.DAT` as kind 0
entries with a stand-in in the record; `data/ug1.json` (copied from Design Garage) gives `registerModParts` the stand-ins,
so a look written back keeps them. Design Garage's CLAUDE.md describes the other entries (discs, neons, flame).
