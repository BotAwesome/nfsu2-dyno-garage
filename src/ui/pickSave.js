/**
 * Asks for a savegame: with the browser's file dialog where it can hand out a handle (so a PC profile
 * can be written back), else through the given file input.
 */
export async function pickSave(garage, input) {
  if (typeof window.showOpenFilePicker !== 'function') return input.click();
  try {
    const [handle] = await window.showOpenFilePicker();
    await garage.open(await handle.getFile(), handle);
  } catch (error) {
    if (error.name !== 'AbortError') garage.fail(error);
  }
}
