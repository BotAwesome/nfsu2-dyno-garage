<div align="center">

<img src="docs/assets/logo.svg" width="300" alt="Dyno Garage logo">

# Dyno Garage

**The garage dyno of Need for Speed Underground 2, rebuilt in your browser.**

Tune any car, let one button find a better setup, and edit your savegame –
built on the values and the calculations of the game itself.

**Nothing to install, nothing uploaded.** Your savegame never leaves your computer.

[![Open in the browser](https://img.shields.io/badge/open-in%20the%20browser-6cc21f)](https://botawesome.github.io/nfsu2-dyno-garage/)
[![License: Unlicense](https://img.shields.io/badge/license-Unlicense-1a1c19)](LICENSE)
![One HTML file](https://img.shields.io/badge/offline-one%20HTML%20file-2b2b2b)
![Desktop and phone](https://img.shields.io/badge/desktop-%2B%20phone-2b2b2b)
![8 languages](https://img.shields.io/badge/languages-8-2b2b2b)

[**Open the tool**](https://botawesome.github.io/nfsu2-dyno-garage/) ·
[Screenshots](#screenshots) ·
[Savegame editor](#savegames) ·
[Car planner](#planner) ·
[Build from source](#build-from-source)

<img src="docs/screenshots/desktop-tuning.jpg" alt="Tuning page: car, dyno graph, results and quick tuning sliders">

</div>

<a name="highlights"></a>
<img src="docs/readme/banner-highlights.svg" width="100%" alt="Highlights">

<table>
<tr>
<td width="50%" valign="top">

<img src="docs/readme/icon-dyno.svg" width="40" alt=""><br>
**Dyno**<br>
Power and torque curve, 0-60, 0-100, top speed and the game's three bars for all 31 cars,
with every upgrade level and unique part. Each run is compared with the one before.

</td>
<td width="50%" valign="top">

<img src="docs/readme/icon-auto.svg" width="40" alt=""><br>
**Auto Tune**<br>
One press finds a better setup for the race type on screen – or for circuit/sprint, URL,
drag, drift and Street X in one go. **Undo** brings the old one back.

</td>
</tr>
<tr>
<td valign="top">

<img src="docs/readme/icon-save.svg" width="40" alt=""><br>
**Savegame editor**<br>
Add, swap and remove cars, unlock parts, set your money, show shops or finish the career.
Works with PC profiles and with the ZIP backup of nfsu2.xyz.

</td>
<td valign="top">

<img src="docs/readme/icon-copy.svg" width="40" alt=""><br>
**Copy a tuning**<br>
Take over sliders, ECU and turbo bars from another car – from your savegame or one you
tuned here – for one race type or all five.

</td>
</tr>
<tr>
<td valign="top">

<img src="docs/readme/icon-hand.svg" width="40" alt=""><br>
**Set it in the game by hand**<br>
**Before and after** compares your setup on the dyno, and lists every slider and bar with
the numbers of the game's Performance Tuning menu, plus the button presses in order.

</td>
<td valign="top">

<img src="docs/readme/icon-expert.svg" width="40" alt=""><br>
**Simple or expert**<br>
Four big sliders for everyone. The expert view adds all game sliders, gears, telemetry,
a test run, single upgrade packages and setup export.

</td>
</tr>
<tr>
<td valign="top">

<img src="docs/readme/icon-phone.svg" width="40" alt=""><br>
**Desktop and phone**<br>
Made for 1080p screens. On a phone the pages are a bar at the bottom, with **Run Dyno**
and **Auto Tune** right above it.

</td>
<td valign="top">

<img src="docs/readme/icon-languages.svg" width="40" alt=""><br>
**8 languages**<br>
English, German, Spanish, French, Italian, Polish, Brazilian Portuguese and Russian.
Your browser's language is picked first.

</td>
</tr>
</table>

<a name="screenshots"></a>
<img src="docs/readme/banner-screenshots.svg" width="100%" alt="Screenshots">

<table>
<tr>
<td width="50%"><img src="docs/screenshots/desktop-savegame.jpg" alt="Savegame editor with career garage and My Cars"></td>
<td width="50%"><img src="docs/screenshots/desktop-cars.jpg" alt="Choosing a car by picture and base values"></td>
</tr>
<tr>
<td><img src="docs/screenshots/desktop-expert.jpg" alt="Expert view with gear ratio sliders"></td>
<td><img src="docs/screenshots/desktop-tuning.jpg" alt="Simple view after Auto Tune"></td>
</tr>
</table>

<p align="center">
  <img src="docs/screenshots/phone-tuning.jpg" width="30%" alt="Choosing a car on a phone">
  <img src="docs/screenshots/phone-dyno.jpg" width="30%" alt="Dyno on a phone after Auto Tune">
  <img src="docs/screenshots/phone-savegame.jpg" width="30%" alt="Savegame editor on a phone">
</p>

The savegame in these screenshots is artificial. The car pictures are own renders made for this tool.

<a name="start"></a>
<img src="docs/readme/banner-start.svg" width="100%" alt="Get started">

| | |
|---|---|
| **In the browser** | Open <https://botawesome.github.io/nfsu2-dyno-garage/>. |
| **Offline** | [Build it](#build-from-source) and double-click `dist/index.html`. No server needed. |

1. Pick a car, its upgrades and the race type.
2. Press **Run Dyno** or **Auto Tune**.
3. Move the sliders, or [open your savegame](#savegames) and tune your own cars.

<a name="savegames"></a>
<img src="docs/readme/banner-savegames.svg" width="100%" alt="Savegame editor">

1. Press **Open my savegame** (or drop the file on it): a PC profile (`SAVEGAMES\NFS Underground 2\<name>\<name>`) or the ZIP backup exported by nfsu2.xyz.
2. Pick one of your cars: career, My Cars, or the extra garage slots of nfsu2.xyz.
3. Tune it. Every race type has its own tuning set, as in the game.
4. Press **Save**. Chrome and Edge can write straight into the opened file (the original is downloaded as `.backup` first); otherwise the changed file is downloaded.

Close the game before replacing a profile.

| Action | What happens |
|---|---|
| **Add a car** (empty slot) / **Swap car** | any of the 31 cars arrives as from the dealer: stock, free. A locked career slot opens. |
| **Remove car** | the slot becomes free. One of the career slots 1–5 always keeps a car. |
| **Unlock all parts** (one career car or all) | every part is marked as bought for that car. |
| **Set money** | 0 to 999,999,999. |
| **Show shops on the map** | only the shops your career has already earned. |
| **Complete the career** | every race and photo goal counts as won, the story ends, shops, parts and dealer cars open. |

Your file changes only when you save; **Discard all changes** takes it back. Only what you changed is written: the checksums are renewed and every other byte stays.

The opened savegame, with its unsaved changes, is kept in your browser, so a reload loses nothing. A note then reminds you to load the newest one if you have played since; **Close savegame** removes the copy.

<details>
<summary><b>Details on nfsu2.xyz backups and what is written</b></summary>

- Slots 6–10 of nfsu2.xyz live in `GARAGE.DAT`, which is tied to the cars of the profile by a fingerprint (so is `MODPARTS.DAT`). The tool renews both whenever cars change. If a backup already has a `GARAGE.DAT` that does not match, the app says so and offers to connect it again.
- Tuning a car writes its parts, package levels, unique flags and tuning bytes (the stored car rating is the stock value and is left alone). Adding or removing a car writes its whole record and the references to it; money and career actions write their own fields.
- A ZIP is calculated with the original 2004 data, a PC profile with the data of the installation the tool was built from (switch in the expert view under *Car & Parts*).

</details>

<a name="planner"></a>
## Car planner

Build the look of a car before you buy it: body kits and widebody, spoiler, mirrors, lamps, exhaust,
rims and brakes, the game's paints, four vinyl layers with three colours each, decals, neon, HUD and
audio – only the parts and colours the game offers for that car.

- **In 3D with your own game.** Press **Show in 3D: choose game folder** to see the car, a picture of
  every part and the decals. The models are read on your computer, nothing is uploaded, and this
  repository contains none of them. Without the folder you see the car's picture and choose by name.
  Audio, HUD, engine looks and some extras are saved but not drawn on the car. Chrome and Edge remember
  the folder.
- **Shuffle:** a random look for the whole car or just the open category; **Undo** takes it back.
- **Plans** are kept in your browser, with undo, and a look can be carried over to another car as far as
  its parts exist there.
- **Share** a design as a small JSON file or text, with a name and your name as author. It holds the car
  and the chosen parts, nothing else of your savegame; loading one only accepts parts the game offers
  for that car.
- **Into your savegame:** onto one of your cars, or as a new car into a free slot; optionally all parts of
  that car are marked as bought. The file changes only when you press **Save**.
- The planner fills the window: only the list of choices scrolls.

Edited cars may break the rules of an online service; use planned cars in your own game.

<a name="accuracy"></a>
<img src="docs/readme/banner-accuracy.svg" width="100%" alt="Checked against the game">

<img src="docs/readme/checks.svg" width="100%" alt="341 of 341 car and upgrade cases, 600 of 600 random setups, 1497 of 1500 tuning menu cases and 40 of 40 edited garages match the game">

The calculations follow the game and are compared with it automatically, value by value.

| Label in the app | Meaning | Examples |
|---|---|---|
| GAME FILE | read from `GLOBAL/GLOBALB.BUN` (original, 2004) or `GlobalB.lzc` (an installation) | mass, rpm, 9 torque points, turbo curve, gears, tire radius, packages, slider rules |
| GAME LOGIC | calculated the way the game does it | package effects, unique bonuses, slider limits, dyno bars, race type factors, garage dyno test |
| ESTIMATE | physical approximation | traction, wheelspin, nitrous force, corner speed, balance, lateral G, tracks, weight split |

<details>
<summary><b>What has been checked – and what has not</b></summary>

- Stock power of twelve cars matches the factory figures (within 1.5 hp).
- A "Dyno Results" screenshot from the game shows 319.8 kW at 8950 rpm and 365.7 Nm at 7950 rpm. The rebuild gives exactly that for a Corolla AE86 with engine, turbo and ECU level 3.
- A run of a stock Corolla AE86 in a running game: 0-60 8.53 s, 0-100 24.90 s, top speed 201.2 km/h, 129.9 Nm at 5000 rpm, 83.6 kW at 6650 rpm and the three bars; the app shows the same.
- Automatic comparison with the game, `npm run game:verify`:
  - 31 cars × 11 upgrade sets: times, mass, torque, top speed, rating, thrust curve and bars match in all 341 cases.
  - 600 random setups with sliders, ECU/turbo bars, gears and unique parts: all match.
  - Performance Tuning menu, 1500 random cases with button presses (54131 values): the list of sliders, their values and limits match everywhere; in 3 cases one ECU bar ends one stored step (1 %) apart.
  - 20 optimized cars: the listed button presses, replayed against the game, give exactly the predicted slider positions.
- Savegames: opening and saving an unchanged car writes nothing; optimized cars written into a copy of a real profile give the same times and top speed in the game's calculation (12 of 12).
- Garage and career, as the game reads them: new stock cars match the dealer's for all 31 cars; 40 randomly edited garages (480 changes) load and are saved again byte for byte; a completed career counts as 100 % and opens all 258 shop levels; an unlocked car has all 128 performance parts marked as bought.
- Car planner: 124 planned cars with 10756 random choices, written into artificial profiles, are loaded by the game's own loader without a difference.
- **Not checked:** body parts and vinyls of an unlocked car in the shop, how a planned car looks in the running game, loading a changed savegame in the running game or on nfsu2.xyz, and pressing a listed sequence by hand in the running game.
- **Open:** that game screenshot shows 0-60 in 2.39 s and 0-100 in 5.99 s, the app gives 2.96 s and 7.56 s for all level 3 packages. The setup behind the picture is unknown.

</details>

<details>
<summary><b>How the game's dyno calculates</b></summary>

- Torque in kNm at nine points, spread evenly from idle to maximum rpm, linear in between.
- Total torque = engine curve + turbo curve.
- Power: kW = kNm × rpm × π ÷ 30. In imperial units the game shows **hp = Nm × rpm ÷ 7121**. Metric PS is Nm × rpm ÷ 7023.5.
- Peaks are searched in steps of 50 rpm from idle to maximum.
- ECU and turbo bars: raising a bar drags both neighbors along by 25 % each, the next six give up 25 % each. Every bar is capped by the peak power of the starting curve.
- Loading a setup keeps the sum of the nine torque values.
- Garage test run: 1/60 s steps, no traction limit, shift at redline minus 200 rpm, a correction factor per car for 0-60 and 0-100 mph.
- While shifting, every second step still drives with full torque in the old gear.
- Top speed, car rating and the three result bars come from a thrust curve over speed (`src/physics/results.js`); the bar scales are read from the game data.

</details>

<details>
<summary><b>Limits</b></summary>

- Made for one version of the game. NFSU2 has no VLT database (that starts with Most Wanted); car data lives in chunk files.
- Two unique curves look the same in all files; which belongs to the engine and which to the ECU is not certain.
- The code knows no suspension unique, but uniques for brakes and tires.
- Garage slots 11–20 (`GARAGE2.DAT`) are not supported; the file is left as it is.
- nfsu2.xyz balances cars in online races; that is not modelled. Solo play uses the original data.
- Lap times come from the driving model. Use them to compare setups, not to predict in-game times.
- The game moves a slider in 30 steps and a curve bar in 10, so some values cannot be set exactly by hand; the list shows what you get.
- Copying a tuning copies positions, not values or parts. Settings without the needed part are left out.
- The Performance Tuning menu names in Spanish, French and Italian are the ones from the game; the game has no Polish, Portuguese or Russian, so those keep the English menu names.

</details>

<a name="build-from-source"></a>
<img src="docs/readme/banner-build.svg" width="100%" alt="Build from source">

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

| Command | What it does | Also needs |
|---|---|---|
| `npm test` | tests of the math and the savegame handling | |
| `npm run build` | writes `dist/index.html`, the whole tool in one file | |
| `npm run deploy` | tests, builds and publishes the page | push access |
| `npm run extract` | reads the game data again from the parent game folder | the game |
| `npm run extract:planner` | reads the part lists of the car planner (names, colours, slots) | the unmodified game |
| `npm run game:verify` | compares the results with the game | a local snapshot of the game |
| `npm run game:stock` | reads dealer cars and career tables | a local snapshot of the game |
| `npm run game:render` | renders the car pictures from the installed game | the game, Python with numpy and Pillow |

To add a language, copy `src/i18n/en.js` to `src/i18n/<code>.js`, translate the values, register it in `LANGUAGES` in `src/i18n/index.js` and run `npm test`: it checks that all keys and placeholders are there.

<a name="project-layout"></a>
<img src="docs/readme/banner-layout.svg" width="100%" alt="Project layout">

| Path | What |
|---|---|
| `src/physics/` | packages, dyno, results, sliders, tuning menu, driving model, optimizer |
| `src/save/` | savegame, garage, career and ZIP reading and writing |
| `src/planner/` | the car planner: choices per car, colours, and the 3D view of the player's own game files |
| `src/ui/` | the interface, with its own symbols (`Glyph.jsx`) and logo (`Logo.jsx`) |
| `src/ui/expert/` | expert view |
| `src/i18n/` | languages and units |
| `src/data/` | car, stock car, career and part list values read from the game |
| `src/assets/cars/` | rendered car pictures |
| `tools/extract_cars.py` | reads the car data of an installed game into `src/data/game.json` |
| `tools/headless/` | compares with the game without opening it |
| `tools/render/` | renders the car pictures; model and texture files are only read and never part of this repository |
| `test/` | tests with artificial savegames |

<a name="license"></a>
<img src="docs/readme/banner-license.svg" width="100%" alt="Credits and license">

The career rules follow the [NFSU2 Savegame Editor](https://github.com/hackch/NFSU2-Savegame-Editor) by hackch (MIT, see [THIRD-PARTY.md](THIRD-PARTY.md)). The tool is built with [React](https://react.dev), [Recharts](https://recharts.org), [Tailwind CSS](https://tailwindcss.com) and [Vite](https://vite.dev).

The code of this tool is released into the public domain ([Unlicense](LICENSE)): use, change and share it however you like, no credit needed.

This does not cover *Need for Speed Underground 2* itself: the game, its name, the car values read from its files (`src/data/`) and the pictures rendered from its car models (`src/assets/cars/`) belong to their owners. Unofficial fan tool, not affiliated with or endorsed by Electronic Arts.
