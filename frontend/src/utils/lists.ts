/** `item` moved to the front of `list` without repeats, keeping at most `max`. */
export function pushRecent(list: readonly string[], item: string, max = 8): string[] {
  return [item, ...list.filter((x) => x !== item)].slice(0, max);
}

/** `item` added to `list` when it is not there, removed when it is. */
export function toggleIn(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}
