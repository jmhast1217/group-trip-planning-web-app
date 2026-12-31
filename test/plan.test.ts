import assert from "node:assert/strict";
import { test } from "node:test";
import { findWindows, isDate, isFree, personTotal, removeMoneyTalk } from "../lib/plan.ts";

const r = (start: string, end: string) => ({ start, end });
const today = "2027-01-01";

test("finds the dates everyone shares", () => {
  assert.deepEqual(findWindows([[r("2027-06-01", "2027-06-10")], [r("2027-06-05", "2027-06-20")]], today), {
    count: 2, windows: [r("2027-06-05", "2027-06-10")],
  });
});

test("joins date ranges that touch", () => {
  const { windows } = findWindows([[r("2027-06-01", "2027-06-03"), r("2027-06-04", "2027-06-08")]], today);
  assert.deepEqual(windows, [r("2027-06-01", "2027-06-08")]);
});

test("falls back to the most people when nobody overlaps fully", () => {
  const a = [r("2027-06-01", "2027-06-05")], b = [r("2027-06-03", "2027-06-09")], c = [r("2027-08-01", "2027-08-09")];
  assert.deepEqual(findWindows([a, b, c], today), { count: 2, windows: [r("2027-06-03", "2027-06-05")] });
});

test("a window never mixes different groups of people", () => {
  const sets = [[r("2027-06-01", "2027-06-04")], [r("2027-06-04", "2027-06-09")]];
  const { count, windows } = findWindows(sets, today);
  assert.equal(count, 1);
  for (const w of windows) assert.ok(sets.some((s) => isFree(s, w.start, w.end)));
});

test("a single shared day isn't a trip", () => {
  const { count } = findWindows([[r("2027-06-01", "2027-06-04")], [r("2027-06-04", "2027-06-09")]], today);
  assert.equal(count, 1);
});

test("ignores days in the past", () => {
  assert.deepEqual(findWindows([[r("2026-12-20", "2027-01-04")]], today).windows, [r("2027-01-01", "2027-01-04")]);
  assert.deepEqual(findWindows([[r("2026-12-01", "2026-12-04")]], today).windows, []);
});

test("rejects dates that don't exist", () => {
  assert.equal(isDate("2027-02-30"), false);
  assert.equal(isDate("2027-02-28"), true);
});

test("adds up one person's cost", () => {
  assert.equal(personTotal({ lodging: 300, food: 200, activities: 100, travel: { a: 250 } } as any, "a"), 850);
});

test("drops sentences that could reveal a budget", () => {
  assert.equal(removeMoneyTalk("Great beaches. Someone can only spend 1,200. Lovely food.", [1200]), "Great beaches. Lovely food.");
  assert.equal(removeMoneyTalk("Stays under $900!", [500]), "");
  assert.equal(removeMoneyTalk("Ride tram 28 at dusk.", [500]), "Ride tram 28 at dusk.");
});
