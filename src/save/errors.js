/** Carries a translation key instead of a text. */
export class SaveError extends Error {
  constructor(key, vars) {
    super(key);
    this.key = key;
    this.vars = vars;
  }
}
