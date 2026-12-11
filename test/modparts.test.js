// MODPARTS.DAT entries of nfsu2.xyz that Dyno Garage carries along (same save code as Design Garage).
import assert from 'node:assert/strict';
import test from 'node:test';
import { customColours, FLAME_SLOT, identityTag, modParts, newModParts, writeModParts, writeOwnColours } from '../src/save/web.js';

const empty = () => {
  const bytes = new Uint8Array(16);
  new DataView(bytes.buffer).setUint32(0, 0x504d324e, true);
  new DataView(bytes.buffer).setUint32(4, 1, true);
  return bytes;
};
const record = Uint8Array.from({ length: 2034 }, (_, i) => (i * 5) % 251);
const tag = Buffer.from(identityTag(record)).toString('hex');
const hexAt = (b, at) => Buffer.from(b.subarray(at, at + 32)).toString('hex');

test('UG1 parts are kind 0 entries: handle, car, slot, UG1 key, stand-in, record tag (backup of 2026-12-11)', () => {
  const [handle, golf] = [0x319a8ca4, 0x00163087];
  const parts = [[12, 0x13f76ad0, 0xb14ecada], [64, 0x4c1e3c47, 0]];
  const bytes = writeModParts(empty(), handle, golf, record, parts);
  assert.equal(hexAt(bytes, 16), `a48c9a31873016000c000000d06af713daca4eb1${tag}00000000`);
  assert.deepEqual(modParts(bytes, golf, handle, record), parts);
});

test('brake disc finish (kind 19), nitrous flame (kind 5) and own neon colour (kind 11) as nfsu2.xyz writes them', () => {
  const [handle, supra] = [0x64ec2114, 0x03b8c48a];
  const own = {
    255: { 0: { colour: [0, 0, 0], shimmer: null, flag: 0, preset: 6 } },
    [FLAME_SLOT]: { 0: { colour: [0, 0, 0], shimmer: null, flag: 0, preset: 4 } },
    154: { [0xa5ab63d5]: { colour: [0x9f, 0xff, 0x38], shimmer: null, flag: 0 } },
  };
  const bytes = writeOwnColours(empty(), handle, supra, record, own);
  const hexes = [16, 48, 80].map((at) => hexAt(bytes, at)).sort();
  assert.deepEqual(hexes, [
    `1421ec648ac4b803060000000000000000000000${tag}13000000`,
    `1421ec648ac4b803040000000000000000000000${tag}05000000`,
    `1421ec648ac4b8039a009fff38005900d563aba5${tag}0b000000`,
  ].sort());
  const read = customColours(bytes, supra, handle);
  assert.equal(read[255][0].preset, 6);
  assert.equal(read[FLAME_SLOT][0].preset, 4);
});

test('a new MODPARTS2.DAT is the header and head entry of MODPARTS.DAT, as the game makes it', () => {
  const modparts = new Uint8Array(16 + 2 * 32);
  modparts.set(Buffer.from('4e324d50010000000200000029000000', 'hex'));
  modparts.set(Buffer.from('4d5048448cb584022900000006d5709b34a62976000000000000000003000000', 'hex'), 16);
  assert.equal(Buffer.from(newModParts(modparts)).toString('hex'), '4e324d50010000000100000029000000' + '4d5048448cb584022900000006d5709b34a62976000000000000000003000000');
});
