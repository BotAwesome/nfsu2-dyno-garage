# NFSU2 Dyno Garage

Dyno, tuning sliders and a one-tap optimizer for *Need for Speed Underground 2*, built on the values from the game files. Unofficial fan tool.

## Start

**Play it in the browser: <https://botawesome.github.io/nfsu2-dyno-garage/>**

Offline: build it (below) and double-click `dist/index.html`. No server needed.

Not affiliated with or endorsed by Electronic Arts.

Development:

```powershell
npm install
```

```powershell
npm run dev
```

Other commands: `npm test` (tests of the math and the savegame handling), `npm run build` (writes `dist/index.html`), `npm run extract` (reads the game data again from the parent game folder), `npm run deploy` (tests, builds and publishes the page).

## Two views

- **Simple** (default): pick a car, upgrades and race type, press **Run Dyno** or **Auto Tune**, move four big sliders.
- **Expert**: all game sliders (ECU, turbo, gears, suspension, aero, nitrous), telemetry, test run, single upgrade packages, setup export and import.

## My Garage (savegames)

1. Press **Open my savegame** (or drop the file on it): a PC profile (`SAVEGAMES\NFS Underground 2\<name>\<name>`) or the ZIP backup exported by nfsu2.xyz.
2. Pick one of your cars: career, My Cars, or the extra garage slots of nfsu2.xyz.
3. Tune it. Every race type has its own tuning set, as in the game.
4. Press **Save into savegame**. Chrome and Edge can write straight into the opened file (the original is downloaded as `.backup` first); otherwise the changed file is downloaded.

Only the car's parts, package levels, unique flags and tuning bytes are written; the three checksums are renewed and every other byte stays. The stored car rating is the stock value and is left alone. Close the game before replacing a profile. The file never leaves your computer. A ZIP is calculated with the original 2004 data, a PC profile with the data of this installation (switch in the expert view under *Car*).

## Languages

English is the base language, German is included. To add one:

1. Copy `src/i18n/en.js` to `src/i18n/<code>.js` and translate the values.
2. Register it in `LANGUAGES` in `src/i18n/index.js`.
3. Run `npm test`: it checks that all keys and placeholders are there.

## Where the numbers come from

NFSU2 has no VLT database (that starts with Most Wanted). Car data lives in chunk files.

| Label | Meaning | Examples |
|---|---|---|
| GAME FILE | read from `GLOBAL/GLOBALB.BUN` (original, 2004) or `GlobalB.lzc` (your install) | mass, rpm, 9 torque points, turbo curve, gears, tire radius, packages, slider rules |
| GAME CODE | calculation rebuilt from `speed2.exe` | package effects, unique bonuses, slider limits, dyno bars, race type factors, garage dyno test |
| ESTIMATE | physical approximation | traction, wheelspin, nitrous force, corner speed, balance, lateral G, tracks, weight split |

## How the game's dyno calculates

- Torque in kNm at nine points, spread evenly from idle to maximum rpm, linear in between.
- Total torque = engine curve + turbo curve.
- Power: kW = kNm × rpm × π ÷ 30. In imperial units the game shows **hp = Nm × rpm ÷ 7121**. Metric PS is Nm × rpm ÷ 7023.5.
- Peaks are searched in steps of 50 rpm from idle to maximum.
- ECU and turbo bars: raising a bar drags both neighbors along by 25 % each, the next six give up 25 % each. Every bar is capped by the peak power of the starting curve.
- Loading a setup keeps the sum of the nine torque values.
- Garage test run: 1/60 s steps, no traction limit, shift at redline minus 200 rpm, a correction factor per car for 0-60 and 0-100 mph.
- While shifting, every second step still drives with full torque in the old gear.
- Top speed, car rating and the three result bars come from a thrust curve over speed (`src/physics/results.js`); the bar scales are read from the game data.

## What has been checked

- Stock power of twelve cars matches the factory figures (within 1.5 hp).
- A "Dyno Results" screenshot from the game shows 319.8 kW at 8950 rpm and 365.7 Nm at 7950 rpm. The rebuild gives exactly that for a Corolla AE86 with engine, turbo and ECU level 3.
- A run of a stock Corolla AE86 in a running game: 0-60 8.53 s, 0-100 24.90 s, top speed 201.2 km/h, 129.9 Nm at 5000 rpm, 83.6 kW at 6650 rpm and the three bars; the app shows the same.
- Headless check against the game's own code, `npm run game:verify`:
  - 31 cars × 11 upgrade sets: times, mass, torque, top speed, rating, thrust curve and bars match in all 341 cases.
  - 600 random setups with sliders, ECU/turbo bars, gears and unique parts: all match.
- Savegames: opening and saving an unchanged car writes nothing; optimized cars written into a copy of a real profile give the same times and top speed in the game's code (12 of 12).
- **Not checked:** loading a changed savegame in the running game or on nfsu2.xyz.
- **Open:** the screenshot above shows 0-60 in 2.39 s and 0-100 in 5.99 s, the app gives 2.96 s and 7.56 s for all level 3 packages. The setup behind that picture is unknown.

## Limits

- Based on decompiling this `speed2.exe` with Ghidra.
- Which suspension slider is spring, shock or sway bar was derived from part unlocks and value ranges.
- Two unique curves look the same in all files; which belongs to the engine and which to the ECU is not certain.
- The code knows no suspension unique, but uniques for brakes and tires.
- nfsu2.xyz balances cars in online races; that is not modelled. Solo play uses the original data.
- Lap times come from the driving model. Use them to compare setups, not to predict in-game times.

## Layout

```
tools/extract_cars.py     reads GLOBALB.BUN / GlobalB.lzc and speed2.exe into src/data/game.json
src/physics/              packages, dyno, results, sliders, driving model, optimizer
src/save/                 savegame and ZIP reading and writing
tools/headless/           asks the game's own code without opening the game
src/i18n/                 languages and units
src/ui/                   simple view
src/ui/expert/            expert view
```

## License

The code of this tool is released into the public domain ([Unlicense](LICENSE)): use, change and share it however you like, no credit needed.
This does not cover *Need for Speed Underground 2* itself: the game, its name and the car values read from its files (`src/data/game.json`) belong to their owners.
