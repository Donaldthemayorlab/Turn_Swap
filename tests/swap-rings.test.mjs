// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE } from "../js/circle-data.js";
import { findSwapRings } from "../js/swap-rings.js";

const permutations = (list) =>
  list.length < 2 ? [list] : list.flatMap((item, i) => permutations(list.toSpliced(i, 1)).map((rest) => [item, ...rest]));

test("the sample circle finds a three-way and a two-way swap", () => {
  const now = Object.fromEntries(SAMPLE.members.map((m) => [m.id, m.month]));
  const { order, rings } = findSwapRings(Object.keys(now), now, SAMPLE.rankings);
  assert.deepEqual(order, { amaka: "may-2027", dupe: "jun-2027", efe: "feb-2027", bayo: "jul-2027", fatima: "mar-2027", chidi: "apr-2027" });
  assert.deepEqual(rings, [["amaka", "dupe", "efe"], ["bayo", "fatima"]]);
});

test("every possible four-person circle: months are shared out once, and nobody is worse off", () => {
  const ids = ["a", "b", "c", "d"];
  const months = ["1", "2", "3", "4"];
  const now = { a: "1", b: "2", c: "3", d: "4" };
  const all = permutations(months);
  for (const a of all) for (const b of all) for (const c of all) for (const d of all) {
    const rankings = { a, b, c, d };
    const { order } = findSwapRings(ids, now, rankings);
    assert.equal(new Set(Object.values(order)).size, 4);
    for (const id of ids) {
      assert.ok(rankings[id].indexOf(order[id]) <= rankings[id].indexOf(now[id]));
    }
  }
});

test("every possible three-person circle: a false ranking never gets a better month", () => {
  const ids = ["a", "b", "c"];
  const now = { a: "1", b: "2", c: "3" };
  const all = permutations(["1", "2", "3"]);
  for (const a of all) for (const b of all) for (const c of all) {
    const honest = { a, b, c };
    const { order } = findSwapRings(ids, now, honest);
    for (const liar of ids) for (const lie of all) {
      const result = findSwapRings(ids, now, { ...honest, [liar]: lie });
      assert.ok(honest[liar].indexOf(result.order[liar]) >= honest[liar].indexOf(order[liar]));
    }
  }
});
