// Writes src/data/stockcars.json: every stock car as the game's dealer creates it.
// A new record is fully defined by the car's name hash, its stock rating and its 170 visual
// part keys; the rest is empty or on default (see newRecord in src/save/records.js).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { KEY_COUNT, nameHash, newRecord, stockData } from '../../src/save/records.js';
import { data, runNewCars } from './oracle.mjs';

const OUT = fileURLToPath(new URL('../../src/data/stockcars.json', import.meta.url));
const handle = nameHash('CAREER_SLOT_0');

/** The stock cars of the running game: { carId: { index, rating, keys } }, in the order of its list. */
export function readStockCars() {
  const first = runNewCars([{ index: 0, handle }])[0];
  if (first.error) throw new Error(first.error);
  const made = runNewCars(Array.from({ length: first.count }, (_, index) => ({ index, handle })));
  const known = new Map(data.installed.cars.map((c) => [nameHash(c.id), c.id]));
  return Object.fromEntries(made.map((car) => {
    if (car.error) throw new Error(`stock car: ${car.error}`);
    const stock = stockData(car.record);
    const id = known.get(stock.hash);
    if (!id) throw new Error(`unknown stock car ${stock.hash.toString(16)}`);
    const entry = { index: car.index, rating: stock.rating, keys: stock.keys };
    // The compact entry must rebuild the game's record byte for byte.
    const again = newRecord(id, entry, { handle, career: true });
    const at = again.findIndex((v, i) => v !== car.record[i]);
    if (stock.keys.length !== KEY_COUNT || again.length !== car.record.length || at >= 0) throw new Error(`${id}: record differs at ${at}`);
    return [id, entry];
  }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cars = readStockCars();
  writeFileSync(OUT, `${JSON.stringify(cars)}\n`);
  console.log(`${Object.keys(cars).length} stock cars written to src/data/stockcars.json`);
}
