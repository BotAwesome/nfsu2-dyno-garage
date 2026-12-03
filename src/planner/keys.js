// Part keys are name hashes (h = h * 33 + c). So the key of "<name><suffix>" follows from the key of
// "<name>": a part's model is found without knowing the name it was made from.
export function extend(key, suffix) {
  let h = key;
  for (let i = 0; i < suffix.length; i++) h = (Math.imul(h, 33) + suffix.charCodeAt(i)) >>> 0;
  return h;
}
