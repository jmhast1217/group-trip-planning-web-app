// The rules for "does this fit everyone?". Plain arithmetic, so it never depends on the AI.
import type { DateRange, Idea } from "./types.ts";

const DAY = 86_400_000;
const toDay = (d: string) => Date.parse(d + "T00:00:00Z") / DAY;
const fromDay = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

export function isDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function freeDays(ranges: DateRange[], today: string) {
  const days = new Set<number>();
  for (const r of ranges) {
    for (let d = Math.max(toDay(r.start), toDay(today)); d <= toDay(r.end); d++) days.add(d);
  }
  return days;
}

export function isFree(ranges: DateRange[], start: string, end: string) {
  const days = freeDays(ranges, start);
  for (let d = toDay(start); d <= toDay(end); d++) if (!days.has(d)) return false;
  return true;
}

/**
 * Finds stretches of 2+ days when everyone is free. If there are none, finds the
 * stretches when the largest number of people are free for the whole stretch.
 */
export function findWindows(everyone: DateRange[][], today: string) {
  const free = everyone.map((r) => freeDays(r, today));
  const all = [...new Set(free.flatMap((s) => [...s]))].sort((a, b) => a - b);
  if (!all.length) return { count: 0, windows: [] as DateRange[] };

  // Most people free on both of two neighbouring days = the best possible attendance.
  const together = (a: number, b: number) => free.filter((s) => s.has(a) && s.has(b)).length;
  let count = 0;
  for (const d of all) count = Math.max(count, together(d, d + 1));
  if (!count) return { count: 0, windows: [] as DateRange[] };

  const windows: DateRange[] = [];
  let reached = -Infinity;
  for (const d of all) {
    let group = free.filter((s) => s.has(d) && s.has(d + 1));
    if (group.length < count) continue;
    let end = d + 1;
    for (;;) {
      const next = group.filter((s) => s.has(end + 1));
      if (next.length < count) break;
      group = next;
      end++;
    }
    if (end > reached) {
      windows.push({ start: fromDay(d), end: fromDay(end) });
      reached = end;
    }
  }
  return { count, windows: windows.slice(0, 20) };
}

export const personTotal = (idea: Idea, personId: string) =>
  idea.lodging + idea.food + idea.activities + (idea.travel[personId] ?? 0);

/** Removes any sentence that mentions money, so AI text can't give away a private budget. */
export function removeMoneyTalk(text: string, budgets: number[]) {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => {
      if (/[$€£]|\b(usd|eur|gbp|cad|aud|dollars?|euros?|pounds?|budgets?)\b/i.test(s)) return false;
      const numbers = (s.match(/\d[\d,.]*/g) ?? []).map((n) => Number(n.replace(/[,.]+$/, "").replace(/,/g, "")));
      return !numbers.some((n) => budgets.includes(n));
    })
    .join(" ")
    .trim();
}
