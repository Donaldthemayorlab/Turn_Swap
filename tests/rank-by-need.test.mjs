// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { CIRCLE } from "../js/circle-data.js";
import { rankByNeed } from "../js/rank-by-need.js";

const months = CIRCLE.months.map((month) => month.id);

test("money needed by May: May, then back to February, and only then June and July", () => {
  assert.deepEqual(rankByNeed(months, "may"), ["may", "apr", "mar", "feb", "jun", "jul"]);
});

test("for every month: it comes first, every month appears once, and none that is too late beats one in time", () => {
  for (const needed of months) {
    const ranking = rankByNeed(months, needed);
    assert.equal(ranking[0], needed);
    assert.deepEqual([...ranking].sort(), [...months].sort());
    const tooLate = ranking.map((month) => months.indexOf(month) > months.indexOf(needed));
    assert.deepEqual(tooLate, [...tooLate].sort());
  }
});
