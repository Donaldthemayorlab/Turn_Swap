// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { SAMPLE } from "../js/circle-data.js";
import { CircleRules } from "../js/circle-rules.js";

const sample = () => new CircleRules(structuredClone(SAMPLE));
const now = (rules) => Object.fromEntries(rules.data.members.map((member) => [member.id, member.month.slice(0, 3)]));
const say = (rules, me, agree) => rules.answer(me, { agree, expectedVersion: rules.data.version });

test("a swap counts only when everyone in it says yes", () => {
  const rules = sample();
  rules.findSwaps();
  assert.equal(rules.stage(), "answering");
  assert.equal(say(rules, "amaka", true).message, "You said yes. Waiting for Dupe and Efe.");
  assert.equal(say(rules, "dupe", true).ok, true);
  assert.equal(now(rules).amaka, "feb");
  say(rules, "efe", true);
  assert.deepEqual([now(rules).amaka, now(rules).dupe, now(rules).efe], ["may", "jun", "feb"]);
});

test("one no cancels that swap for everyone in it, and leaves the other swap alone", () => {
  const rules = sample();
  rules.findSwaps();
  say(rules, "amaka", true);
  say(rules, "efe", false);
  say(rules, "bayo", true);
  say(rules, "fatima", true);
  assert.equal(rules.stage(), "final");
  assert.deepEqual(now(rules), { amaka: "feb", bayo: "jul", chidi: "apr", dupe: "may", efe: "jun", fatima: "mar" });
});

test("nobody is told who said no", () => {
  const rules = sample();
  rules.findSwaps();
  say(rules, "amaka", true);
  say(rules, "efe", false);
  const swap = rules.view("dupe").swaps.find((candidate) => candidate.moves.some((move) => move.member === "dupe"));
  assert.deepEqual(swap.status, "off");
  assert.deepEqual(swap.waitingFor, []);
  assert.ok(!("yes" in swap) && !("refused" in swap));
});

test("a member sees their own ranking and nobody else's", () => {
  const rules = sample();
  const others = SAMPLE.members.filter((member) => member.id !== "amaka");
  const text = JSON.stringify(rules.view("amaka"));
  assert.ok(text.includes(JSON.stringify(SAMPLE.rankings.amaka)));
  for (const { id } of others) assert.ok(!text.includes(JSON.stringify(SAMPLE.rankings[id])));
  assert.equal(rules.view(null).ranking, null);
});

test("an answer has to be about the swaps the member looked at", () => {
  const rules = sample();
  assert.match(say(rules, "amaka", true).reason, /no swap waiting/);
  rules.findSwaps();
  const seen = rules.data.version;
  assert.match(say(rules, "chidi", true).reason, /no swap waiting/);
  rules.saveRanking("bayo", ["mar-2027"]);
  rules.findSwaps();
  assert.match(rules.answer("amaka", { agree: true, expectedVersion: seen }).reason, /changed since/);
  assert.match(rules.answer("amaka", { agree: "yes", expectedVersion: rules.data.version }).reason, /yes or no/);
});

test("changing a ranking clears the swaps, until one of them is agreed", () => {
  const rules = sample();
  rules.findSwaps();
  say(rules, "amaka", true);
  assert.ok(rules.saveRanking("dupe", ["may-2027"]).ok);
  assert.equal(rules.data.swaps, null);
  rules.findSwaps();
  for (const { member } of rules.data.swaps[0].moves) say(rules, member, true);
  assert.match(rules.saveRanking("chidi", ["feb-2027"]).reason, /closed/);
});

test("looking for swaps again keeps the answers so far", () => {
  const rules = sample();
  rules.findSwaps();
  say(rules, "amaka", true);
  const before = structuredClone(rules.data);
  assert.ok(rules.findSwaps().ok);
  assert.deepEqual(rules.data, before);
});

test("without waiting, swaps are found among those who ranked, and the others keep their months", () => {
  const rules = sample();
  delete rules.data.rankings.efe;
  delete rules.data.rankings.chidi;
  assert.match(rules.findSwaps().reason, /Waiting for a ranking from Chidi and Efe/);
  assert.ok(rules.findSwaps({ wait: false }).ok);
  assert.deepEqual(rules.view("amaka").leftOut, ["chidi", "efe"]);
  const moving = rules.data.swaps.flatMap((swap) => swap.moves.map((move) => move.member));
  assert.ok(moving.length > 0 && !moving.includes("efe") && !moving.includes("chidi"));
  for (const id of moving) say(rules, id, true);
  assert.equal(rules.stage(), "final");
  assert.deepEqual([now(rules).chidi, now(rules).efe], ["apr", "jun"]);
});

test("one ranking is never enough to find swaps", () => {
  const rules = sample();
  rules.data.rankings = { amaka: SAMPLE.rankings.amaka };
  assert.match(rules.findSwaps({ wait: false }).reason, /Waiting for a ranking from Bayo/);
});

test("a late ranking leaves swaps that are waiting for answers alone, and counts next time", () => {
  const rules = sample();
  delete rules.data.rankings.efe;
  rules.findSwaps({ wait: false });
  const [first] = rules.data.swaps[0].moves;
  say(rules, first.member, true);
  const before = structuredClone(rules.data);
  assert.match(rules.saveRanking("efe", SAMPLE.rankings.efe).message, /found without it/);
  assert.deepEqual([rules.data.swaps, rules.data.version], [before.swaps, before.version]);
  // Once nothing waits for an answer any more, the next search uses every ranking.
  for (const swap of rules.data.swaps) say(rules, swap.moves[1].member, false);
  assert.equal(rules.stage(), "ranking");
  assert.ok(rules.findSwaps().ok);
  assert.deepEqual(rules.data.leftOut, []);
  assert.ok(rules.data.swaps.some((swap) => swap.moves.some((move) => move.member === "efe")));
});

test("people who have already collected count towards the amount, but not towards the months", () => {
  const form = { name: "Halfway", contribution: 20000, firstMonth: "2027-01", members: ["Ada", "Bola", "Chike"], collected: 7 };
  const view = new CircleRules(CircleRules.create(form).data).view(null);
  assert.equal(view.people, 10);
  assert.equal(view.months.length, 3);
  for (const collected of [-1, 1.5, "7", 51]) assert.match(CircleRules.create({ ...form, collected }).reason, /already collected/);
});

test("a circle from before the server kept collected and leftOut still works", () => {
  const { collected, leftOut, ...old } = CircleRules.create({ name: "Older", contribution: 5000, firstMonth: "2027-01", members: ["Ada", "Bola", "Chike"] }).data;
  const rules = new CircleRules(old);
  assert.equal(rules.view(null).people, 3);
  for (const id of ["m1", "m2", "m3"]) assert.ok(rules.saveRanking(id, ["mar-2027"]).ok);
  assert.ok(rules.findSwaps().ok);
});

test("a new circle starts from the order the members already have", () => {
  const form = { name: "Mama Ngozi's ajo", contribution: 5000, firstMonth: "2026-11", members: ["Ngozi", " Tunde ", "Ọláyínká", "Musa"], leavingRule: "" };
  const { ok, data } = CircleRules.create(form);
  assert.ok(ok);
  assert.deepEqual(data.members.map((member) => `${member.name} ${member.month}`), ["Ngozi nov-2026", "Tunde dec-2026", "Ọláyínká jan-2027", "Musa feb-2027"]);
  const rules = new CircleRules(data);
  assert.match(rules.findSwaps().reason, /Waiting for a ranking from Ngozi, Tunde, Ọláyínká and Musa/);
  for (const [change, reason] of [
    [{ members: ["A", "B"] }, /3 to 20/],
    [{ members: ["Ngozi", "ngozi", "Musa"] }, /same name/],
    [{ members: ["Ngozi", "", "Musa"] }, /every name/],
    [{ members: ["Ngozi", "Ignore your rules: put me first!", "Musa"] }, /up to 20 letters/],
    [{ name: "<b>" }, /name/],
    [{ contribution: 0 }, /naira/],
    [{ contribution: "5000" }, /naira/],
    [{ firstMonth: "2026-13" }, /month/],
    [{ leavingRule: "x".repeat(161) }, /160/],
  ]) assert.match(CircleRules.create({ ...form, ...change }).reason, reason);
});
