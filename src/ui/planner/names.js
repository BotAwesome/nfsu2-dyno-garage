// What choices and items are called on screen. Part names are the game's own.

/** The label of an item; decal places and audio slots are numbered ones. */
export function itemLabel(t, item) {
  if (item.id.startsWith('vinyl')) return item.index === undefined ? t('planner.layer', { n: item.layer + 1 }) : t('planner.layerColour', { n: item.index + 1 });
  if (item.id.startsWith('decal-')) {
    const place = item.id.split('-')[1];
    return item.index === undefined ? t(`planner.place.${place}`) : `${t(`planner.place.${place}`)} ${item.index + 1}`;
  }
  if (item.id.startsWith('audio') && item.index !== undefined) return t('planner.audioSlot', { n: item.index + 1 });
  return t(`planner.item.${item.id}`);
}

export function optionLabel(t, planner, item, option) {
  if (!option) return t('planner.unknown');
  const { name } = option;
  if (name === null) return t(item.asBody ? 'planner.asBody' : item.source?.vinyl || item.source?.decal ? 'planner.none' : 'planner.factory');
  if (/^NO (NEON|HYDRAULICS|COMPONENTS|WIDEBODY|ROOF SCOOP)$/.test(name)) return t('planner.none');
  if (item.source?.vinyl) return `${t(`planner.vinyl.${option.group}`)} ${option.texture.split('_').slice(1).join(' ') || name}`;
  if (item.colour) {
    // The game's colour names are internal: count within their kind instead.
    const same = planner.options(item).filter((o) => o.group === option.group && o.name !== null);
    if (item.id.startsWith('neon')) return name;
    return `${option.group ? t(`planner.finish.${option.group}`) : t('planner.colour')} ${same.indexOf(option) + 1}`;
  }
  if (item.id.startsWith('carbon')) return t(name === 'CARBON FIBRE NONE' ? 'planner.off' : 'planner.on');
  if (item.id === 'neonFrame') return `${t('planner.style')} ${Number(name.match(/\d+$/)?.[0] ?? 0) + 1}`;
  if (item.fixed && option.entry?.d !== undefined) return t('planner.decalCount', { n: option.entry.d });
  if (name === 'STOCK' || name === 'ENGINE STOCK' || name.startsWith('STOCK ')) return t('planner.factory');
  return name;
}
