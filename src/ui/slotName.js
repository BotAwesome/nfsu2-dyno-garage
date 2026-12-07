/** The name of a garage slot; the extra slots of nfsu2.xyz count on after the five career slots. */
export const slotName = (t, slot) => t(slot.group === 'myCars' ? 'garage.slot.mine' : 'garage.slot.career', { n: ({ extra: 5, extra2: 10 }[slot.group] ?? 0) + slot.slot + 1 });
