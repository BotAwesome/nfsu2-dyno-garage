// The custom cars of Underground 2 Revived (nfsu2.xyz). The profile holds each as the stock car it is built on;
// here they get their name and are tuned as that car. No part data: Dyno Garage only needs the cars.
import ug1 from './ug1.json';
export const BASE_OF = { HS2000: 'RSX', INTEGRA: 'RSX', IMPREZA25: 'IMPREZAWRX' };
export const CUSTOM_IDS = Object.keys(BASE_OF);
const NAMES = { HS2000: ['Honda', 'S2000'], INTEGRA: ['Acura', 'Integra'], IMPREZA25: ['Subaru', 'Impreza 2.5 RS'] };
export const CUSTOM_CARS = CUSTOM_IDS.map((id) => ({ id, maker: NAMES[id][0], name: `${NAMES[id][0]} ${NAMES[id][1]}` }));

/**
 * The Underground 1 vinyls and spoilers of nfsu2.xyz (from Design Garage, `tools/extract_ug1.mjs`): [key, the key the
 * profile's record holds instead]. The savegame keeps them in MODPARTS.DAT, so a look written back keeps them.
 */
export const MOD_PARTS = [...ug1.vinyls.map((v) => [v.k, 0]), ...Object.values(ug1.spoilers).flat().map((s) => [s.k, s.from])];
