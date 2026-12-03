// The player's own game folder as a source of files. Everything is read on this computer and stays
// in memory: no file of the game is copied, stored or sent.
import { forget, keep, recall } from '../../keep.js';

const PROBE = 'CARS/240SX/GEOMETRY.BIN';

/** A folder chosen with showDirectoryPicker. */
function handleReader(root) {
  const child = async (folder, name, kind) => {
    const get = kind === 'file' ? 'getFileHandle' : 'getDirectoryHandle';
    try {
      return await folder[get](name);
    } catch (error) {
      // The game's own spelling of names differs from install to install.
      for await (const [found, handle] of folder.entries()) if (handle.kind === kind && found.toLowerCase() === name.toLowerCase()) return handle;
      throw error;
    }
  };
  return async (path) => {
    const names = path.split('/');
    let folder = root;
    for (const name of names.slice(0, -1)) folder = await child(folder, name, 'directory');
    const file = await (await child(folder, names.at(-1), 'file')).getFile();
    return new Uint8Array(await file.arrayBuffer());
  };
}

/** The files of an <input webkitdirectory>. */
function listReader(files) {
  const byPath = new Map();
  for (const file of files) byPath.set(file.webkitRelativePath.split('/').slice(1).join('/').toLowerCase(), file);
  return async (path) => {
    const file = byPath.get(path.toLowerCase());
    if (!file) throw new Error(`${path} is missing`);
    return new Uint8Array(await file.arrayBuffer());
  };
}

/** Accepts the game folder or its CARS folder; throws if it is neither. */
async function gameSource(read, name) {
  for (const prefix of ['', 'CARS/']) {
    const inside = prefix ? (path) => read(path.startsWith(prefix) ? path.slice(prefix.length) : `../${path}`) : read;
    try {
      await inside(PROBE);
      const cache = new Map();
      return {
        name,
        read(path) {
          if (!cache.has(path)) cache.set(path, inside(path).catch((error) => { cache.delete(path); throw error; }));
          return cache.get(path);
        },
      };
    } catch {
      // Try the next layout.
    }
  }
  throw new Error('not a game folder');
}

export const fromHandle = (handle) => gameSource(handleReader(handle), handle.name);
export const fromFiles = (files) => gameSource(listReader(files), files[0]?.webkitRelativePath.split('/')[0] ?? '');
export const canPickFolder = () => typeof window.showDirectoryPicker === 'function';

// The chosen folder is remembered as a handle (a permission, not a copy). Where the browser still
// grants it after a reload the folder opens by itself, otherwise it takes one click.
export const rememberFolder = (handle) => keep('game', handle);
export const recallFolder = () => recall('game');
export const forgetFolder = () => forget('game');
export const granted = async (handle) => (await handle.queryPermission?.({ mode: 'read' })) === 'granted';
