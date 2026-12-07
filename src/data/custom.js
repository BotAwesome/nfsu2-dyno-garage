// The custom cars of Underground 2 Revived (nfsu2.xyz). The profile holds each as the stock car it is built on;
// here they get their name and are tuned as that car. No part data: Dyno Garage only needs the cars.
export const BASE_OF = { HS2000: 'RSX', INTEGRA: 'RSX', IMPREZA25: 'IMPREZAWRX' };
export const CUSTOM_IDS = Object.keys(BASE_OF);
const NAMES = { HS2000: ['Honda', 'S2000'], INTEGRA: ['Acura', 'Integra'], IMPREZA25: ['Subaru', 'Impreza 2.5 RS'] };
export const CUSTOM_CARS = CUSTOM_IDS.map((id) => ({ id, maker: NAMES[id][0], name: `${NAMES[id][0]} ${NAMES[id][1]}` }));
