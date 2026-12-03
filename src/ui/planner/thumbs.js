// Small pictures of single choices, drawn one after the other on one hidden canvas.
import { bounds, createView } from '../../planner/game/view.js';
import { groupLook, lookOf } from '../../planner/look.js';

const SIZE = { width: 260, height: 168 };

/** Where each kind of choice is best looked at from. */
export const ANGLES = {
  widebody: [0.75, 0.2], frontBumper: [0.5, 0.12], rearBumper: [2.65, 0.14], skirt: [1.57, 0.1], hood: [0.25, 0.85], spoiler: [2.45, 0.35],
  roofScoop: [0.75, 0.5], mirrors: [0.55, 0.15], headlights: [0.12, 0.06], taillights: [3.05, 0.1], exhaust: [2.55, 0.25], engine: [0.7, 0.75],
  rims: [1.5708, 0], brakes: [1.5708, 0], vinyl: [1.5708, 0.12],
};

export function createThumbs(car3d) {
  const canvas = document.createElement('canvas');
  const view = createView(canvas);
  const done = new Map();
  const queue = [];
  let busy = false;
  let closed = false;

  async function draw({ planner, keys, only }) {
    const groups = await car3d.scene(planner, keys, only);
    if (closed || !groups.length) return null;
    const skin = only === 'vinyl' ? await car3d.skin(planner, keys) : null;
    const look = lookOf(planner, keys);
    view.setGroups(groups);
    view.setSkin(skin);
    [view.camera.azimuth, view.camera.elevation] = ANGLES[only];
    view.fit(bounds(groups), SIZE.width / SIZE.height, only === 'vinyl' ? 0.98 : 1.06);
    view.render((group) => groupLook(look, group), SIZE);
    return canvas.toDataURL('image/webp', 0.85);
  }

  async function work() {
    if (busy) return;
    busy = true;
    while (queue.length && !closed) {
      // The newest wish first: that is what is on screen now.
      const job = queue.pop();
      if (!job.wanted()) { done.delete(job.id); job.resolve(null); continue; }
      job.resolve(await draw(job).catch(() => null));
      await new Promise((next) => setTimeout(next));
    }
    busy = false;
  }

  const decals = new Map();
  /** A decal's own picture, flat; null if the game folder has none for it. */
  function decal(option, onWindow) {
    const id = `${option.key}|${onWindow}`;
    if (!decals.has(id)) {
      const found = car3d.decalPicture(option, onWindow);
      let url = null;
      if (found) {
        const flat = document.createElement('canvas');
        flat.width = found.width;
        flat.height = found.height;
        flat.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(found.rgba), found.width, found.height), 0, 0);
        url = flat.toDataURL('image/webp', 0.9);
      }
      decals.set(id, url);
    }
    return decals.get(id);
  }

  return {
    decal,
    /** The picture of `keys` showing `only`; null if there is nothing to show or nobody waits any more. */
    get(id, job, wanted) {
      if (!done.has(id)) {
        done.set(id, new Promise((resolve) => queue.push({ ...job, id, wanted, resolve })));
        queueMicrotask(work);
      }
      return done.get(id);
    },
    close() {
      closed = true;
      view.destroy();
    },
  };
}
