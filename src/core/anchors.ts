import type { Anchor } from './db/articles';

// An ambiguous match is safer left unplaced. Never underline all equal strings.
export function relocate(text: string, anchor: Anchor): number | null {
  const { surface, start_offset: previous, before_text: before, after_text: after } = anchor;
  if (!surface) return null;
  const matches = (at: number) =>
    text.slice(Math.max(0, at - before.length), at) === before &&
    text.slice(at + surface.length, at + surface.length + after.length) === after;
  if (previous !== null && text.startsWith(surface, previous) && matches(previous)) return previous;
  let best: number | null = null,
    highest = 0,
    tied = false;
  for (let at = text.indexOf(surface); at !== -1; at = text.indexOf(surface, at + 1)) {
    let left = 0,
      right = 0;
    while (left < before.length && text[at - left - 1] === before[before.length - left - 1]) left++;
    while (right < after.length && text[at + surface.length + right] === after[right]) right++;
    const score = left + right;
    if (score > highest) {
      best = at;
      highest = score;
      tied = false;
    } else if (score === highest) tied = true;
  }
  return tied || highest < Math.min(8, before.length + after.length) ? null : best;
}
