// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { CIRCLE } from "../js/circle-data.js";
import { findSwapRings } from "../js/swap-rings.js";

const permutations = (list) =>
  list.length < 2 ? [list] : list.flatMap((item, i) => permutations(list.toSpliced(i, 1)).map((rest) => [item, ...rest]));

test("the sample circle finds a three-way and a two-way swap", () => {
  const ids = CIRCLE.members.map((m) => m.id);
  const drew = Object.fromEntries(CIRCLE.members.map((m) => [m.id, m.drew]));
  const rankings = Object.fromEntries(CIRCLE.members.map((m) => [m.id, m.sampleRanking]));
  const { order, rings } = findSwapRings(ids, drew, rankings);
  assert.deepEqual(order, { amaka: "may", dupe: "jun", efe: "feb", bayo: "jul", fatima: "mar", chidi: "apr" });
  assert.deepEqual(rings, [["amaka", "dupe", "efe"], ["bayo", "fatima"]]);
});

test("every possible four-person circle: months are shared out once, and nobody is worse off", () => {
  const ids = ["a", "b", "c", "d"];
  const months = ["1", "2", "3", "4"];
  const drew = { a: "1", b: "2", c: "3", d: "4" };
  const all = permutations(months);
  for (const a of all) for (const b of all) for (const c of all) for (const d of all) {
    const rankings = { a, b, c, d };
    const { order } = findSwapRings(ids, drew, rankings);
    assert.equal(new Set(Object.values(order)).size, 4);
    for (const id of ids) {
      assert.ok(rankings[id].indexOf(order[id]) <= rankings[id].indexOf(drew[id]));
    }
  }
});

test("every possible three-person circle: a false ranking never gets a better month", () => {
  const ids = ["a", "b", "c"];
  const drew = { a: "1", b: "2", c: "3" };
  const all = permutations(["1", "2", "3"]);
  for (const a of all) for (const b of all) for (const c of all) {
    const honest = { a, b, c };
    const { order } = findSwapRings(ids, drew, honest);
    for (const liar of ids) for (const lie of all) {
      const result = findSwapRings(ids, drew, { ...honest, [liar]: lie });
      assert.ok(honest[liar].indexOf(result.order[liar]) >= honest[liar].indexOf(order[liar]));
    }
  }
});
