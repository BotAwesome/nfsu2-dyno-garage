/**
 * Asks for a savegame: with the browser's file dialog where it can hand out a handle (so a PC profile
 * can be written back), else through the given file input, which then reports on its own. Answers
 * whether a savegame was opened here; null if the player closed the dialog.
 */
export async function pickSave(garage, input) {
  if (typeof window.showOpenFilePicker !== 'function') {
    input.click();
    return null;
  }
  try {
    const [handle] = await window.showOpenFilePicker();
    return await garage.open(await handle.getFile(), handle);
  } catch (error) {
    if (error.name === 'AbortError') return null;
    garage.fail(error);
    return false;
  }
}
