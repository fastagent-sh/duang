/**
 * The ids closest to one that names nothing, for a caller to choose from: never resolved to one of
 * them (design §4). An id is close when few edits make it the one asked for, fewer for a short id
 * than for a long one, so an id unlike any gives none.
 */
export function closestIds(
  wanted: string,
  ids: Iterable<string>,
  limit = 3,
): string[] {
  const most = Math.max(2, Math.floor(wanted.length / 4));
  const near: { id: string; distance: number }[] = [];
  for (const id of new Set(ids)) {
    if (id === wanted) continue;
    const distance = editDistance(wanted, id, most);
    if (distance <= most) near.push({ id, distance });
  }
  return near
    .sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map((one) => one.id);
}

/**
 * The operations closest to an address: those at a host close to its own, by the address whole. The
 * host is compared first, so a wrong address is not measured against every operation of the catalog.
 */
export function closestAddresses(
  wanted: string,
  addresses: Iterable<string>,
  limit = 3,
): string[] {
  const hostOf = (address: string) => address.slice(0, address.indexOf("/"));
  const host = hostOf(wanted);
  const all = [...new Set(addresses)];
  const hosts = new Set(
    closestIds(host, new Set(all.map(hostOf)), Number.POSITIVE_INFINITY),
  );
  hosts.add(host);
  return closestIds(
    wanted,
    all.filter((address) => hosts.has(hostOf(address))),
    limit,
  );
}

/** Levenshtein distance, or `most + 1` as soon as it is known to be more than `most`. */
function editDistance(a: string, b: string, most: number): number {
  const alen = a.length;
  const blen = b.length;
  if (Math.abs(alen - blen) > most) return most + 1;
  let previous = new Int32Array(blen + 1);
  let current = new Int32Array(blen + 1);
  for (let j = 0; j <= blen; j++) previous[j] = j;
  for (let i = 1; i <= alen; i++) {
    current[0] = i;
    let least = i;
    const ac = a.charCodeAt(i - 1);
    for (let j = 1; j <= blen; j++) {
      const del = (previous[j] as number) + 1;
      const ins = (current[j - 1] as number) + 1;
      const sub =
        (previous[j - 1] as number) + (ac === b.charCodeAt(j - 1) ? 0 : 1);
      const value = Math.min(del, ins, sub);
      current[j] = value;
      if (value < least) least = value;
    }
    if (least > most) return most + 1;
    const tmp = previous;
    previous = current;
    current = tmp;
  }
  return previous[blen] ?? most + 1;
}
