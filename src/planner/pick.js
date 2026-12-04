// Which choice belongs to a clicked spot of the car.
const PAINT_OF = { skin: 'paint', spoiler: 'spoilerPaint', mirror: 'mirrorPaint', roof: 'roofPaint', rim: 'rimPaint', caliper: 'caliperPaint', exhaust: 'exhaustPaint' };

/**
 * `group` is the clicked group of triangles, `category` and `itemId` are what is open. Answers
 * {category, itemId} or null. While paint is open, a click on paint stays there.
 */
export function pickTarget(planner, group, category, itemId) {
  const to = (id) => {
    const home = planner.categories.find((c) => c.items.some((i) => i.id === id));
    return home ? { category: home.id, itemId: id } : null;
  };
  const vinyls = () => ({ category: 'vinyls', itemId: category === 'vinyls' && itemId ? itemId : 'vinyl0:picture' });
  if (group.place) return { category: 'decals', itemId: `${group.place}:${group.spot}` };
  if (category === 'paint' && PAINT_OF[group.role]) return to(PAINT_OF[group.role]);
  // The disc seen between the spokes belongs to a click on the wheel; only the caliper means the brakes.
  if (group.tag === 'brakes' && group.role !== 'caliper') return to('rims');
  if (group.tag) return to(group.tag);
  if (group.role === 'skin') return vinyls();
  if (group.role === 'glass') return to('tint');
  return null;
}
