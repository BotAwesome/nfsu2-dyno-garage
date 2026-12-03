/** The name of a garage slot; the extra slots of nfsu2.xyz count on after the five career slots. */
export const slotName = (t, slot) => t(slot.group === 'myCars' ? 'garage.slot.mine' : 'garage.slot.career', { n: (slot.group === 'extra' ? 5 : 0) + slot.slot + 1 });
