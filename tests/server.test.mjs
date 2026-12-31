// Run with: node --test "tests/*.test.mjs"
import assert from "node:assert/strict";
import { test } from "node:test";
import { FakeCloudflare } from "./fake-cloudflare.mjs";

const FORM = { name: "Test circle", contribution: 5000, firstMonth: "2027-02", members: ["Amaka", "Bayo", "Chidi"], leavingRule: "The group keeps a fee." };
const KEYS = { organiser: "organiser-key-1234567890", m1: "amaka-phone-key-1234567890", m2: "bayo-phone-key-12345678901", m3: "chidi-phone-key-1234567890" };
// Amaka wants March, Bayo wants February, and Chidi likes his own month.
const RANKINGS = { m1: ["mar-2027", "feb-2027", "apr-2027"], m2: ["feb-2027", "mar-2027", "apr-2027"], m3: ["apr-2027", "mar-2027", "feb-2027"] };

const start = async (form = FORM) => {
  const cloud = new FakeCloudflare();
  const send = async (path, key, body = {}, origin = "https://site.test") => {
    const headers = { Authorization: `Bearer ${key}`, ...origin && { Origin: origin } };
    const response = await cloud.fetch(new Request(`https://api.test/${path}`, { method: "POST", headers, body: JSON.stringify(body) }));
    return { status: response.status, headers: response.headers, ...await response.json() };
  };
  const { id } = await send("circles", KEYS.organiser, form);
  return { cloud, send, id, act: (action, key, body) => send(`circles/${id}/${action}`, key, body) };
};
const joinAll = async (act) => { for (const id of ["m1", "m2", "m3"]) await act("join", KEYS[id], { member: id }); };
const rankAll = async (act) => { for (const id of ["m1", "m2", "m3"]) await act("rank", KEYS[id], { months: RANKINGS[id] }); };

test("three phones: join, rank, swap, agree", async () => {
  const { act, cloud, id } = await start();
  await joinAll(act);
  await rankAll(act);
  const found = await act("swaps", KEYS.m3);
  assert.equal(found.circle.stage, "answering");
  const expectedVersion = found.circle.version;
  await act("answer", KEYS.m1, { agree: true, expectedVersion });
  const last = await act("answer", KEYS.m2, { agree: true, expectedVersion });
  assert.equal(last.circle.stage, "final");
  assert.deepEqual(last.circle.members.map((member) => member.month), ["mar-2027", "feb-2027", "apr-2027"]);
  // The rankings are deleted once the order is final.
  assert.deepEqual(cloud.room(id).storage.saved.get("room").circle.rankings, {});
});

test("no reply ever holds someone else's ranking or a key", async () => {
  const { act, send, id, cloud } = await start();
  await joinAll(act);
  await rankAll(act);
  const askers = { ...KEYS, stranger: "a-key-nobody-has-given-out" };
  for (const [who, key] of Object.entries(askers)) {
    for (const action of ["view", "swaps"]) {
      const text = JSON.stringify(await act(action, key));
      for (const owner of Object.keys(RANKINGS)) {
        assert.equal(text.includes(JSON.stringify(RANKINGS[owner])), owner === who, `${who} ${action} ${owner}`);
      }
      for (const secret of Object.values(KEYS)) assert.ok(!text.includes(secret));
    }
  }
  // Nor is a key itself in storage.
  const stored = JSON.stringify(cloud.room(id).storage.saved.get("room"));
  for (const secret of Object.values(KEYS)) assert.ok(!stored.includes(secret));
  assert.equal((await send(`circles/${id}/view`, "")).circle.ranking, null);
});

test("a name belongs to the first phone that picks it, until the organiser frees it", async () => {
  const { act } = await start();
  await joinAll(act);
  await rankAll(act);
  const thief = "another-phone-key-1234567890";
  assert.match((await act("join", thief, { member: "m1" })).reason, /already on another phone/);
  assert.match((await act("free", KEYS.m2, { member: "m1" })).reason, /Only the person who started/);
  assert.ok((await act("free", KEYS.organiser, { member: "m1" })).ok);
  // The next phone on that name starts without the old ranking.
  const next = await act("join", thief, { member: "m1" });
  assert.equal(next.circle.me, "m1");
  assert.equal(next.circle.ranking, null);
  assert.equal((await act("view", KEYS.m1)).circle.me, null);
});

test("a phone that never got the answer can pick the same name again", async () => {
  const { act } = await start();
  await act("join", KEYS.m1, { member: "m1" });
  assert.equal((await act("join", KEYS.m1, { member: "m1" })).circle.me, "m1");
  assert.match((await act("join", KEYS.m1, { member: "m2" })).reason, /already has a name/);
});

test("only the organiser can go ahead without a member who hasn't ranked", async () => {
  const { act } = await start();
  await joinAll(act);
  for (const id of ["m1", "m2"]) await act("rank", KEYS[id], { months: RANKINGS[id] });
  assert.match((await act("swaps", KEYS.m1)).reason, /Waiting for a ranking from Chidi/);
  assert.match((await act("go-ahead", KEYS.m1)).reason, /Only the person who started/);
  assert.ok((await act("go-ahead", KEYS.organiser)).ok);
  const { circle } = await act("view", KEYS.m3);
  assert.equal(circle.stage, "answering");
  assert.deepEqual(circle.leftOut, ["m3"]);
  // Freeing the name of someone the swaps don't use leaves the swaps alone.
  await act("free", KEYS.organiser, { member: "m3" });
  assert.equal((await act("view", KEYS.m1)).circle.stage, "answering");
});

test("a phone without a name can't rank, look for swaps or answer", async () => {
  const { act } = await start();
  for (const [action, body] of [["rank", { months: ["feb-2027"] }], ["need", { month: "feb-2027" }], ["swaps", {}], ["answer", { agree: true, expectedVersion: 1 }]]) {
    assert.match((await act(action, "a-key-nobody-has-given-out", body)).reason, /Say which member/);
  }
});

test("only the organiser can delete the circle, and then it is gone", async () => {
  const { act, cloud, id } = await start();
  await joinAll(act);
  assert.match((await act("delete", KEYS.m1)).reason, /Only the person who started/);
  assert.ok((await act("delete", KEYS.organiser)).ok);
  assert.equal(cloud.room(id).storage.saved.size, 0);
  const after = await act("view", KEYS.m1);
  assert.equal(after.status, 404);
  assert.ok(after.gone);
});

test("a circle nobody touches for 60 days deletes itself", async () => {
  const { cloud, id } = await start();
  const { storage, room } = cloud.room(id);
  assert.ok(Math.abs(storage.alarm - Date.now() - 60 * 864e5) < 5000);
  await room.alarm();
  assert.equal(storage.saved.size, 0);
});

test("two phones that rank at the same moment both count", async () => {
  const { act } = await start();
  await joinAll(act);
  await Promise.all(["m1", "m2", "m3"].map((id) => act("rank", KEYS[id], { months: RANKINGS[id] })));
  assert.ok((await act("view", KEYS.m1)).circle.members.every((member) => member.rankingIn));
});

test("other sites, odd paths and broken requests are turned away", async () => {
  const { cloud, send, id } = await start();
  assert.equal((await send(`circles/${id}/view`, KEYS.m1, {}, "https://evil.test")).status, 403);
  assert.equal((await send(`circles/${id}/view`, KEYS.m1)).headers.get("Access-Control-Allow-Origin"), "https://site.test");
  for (const path of ["", "circles/short/view", `circles/${id}/constructor`, `circles/${id}/view/more`, `circles/${id}`]) {
    assert.equal((await send(path, KEYS.m1)).status, 404, path);
  }
  assert.equal((await send(`circles/${"x".repeat(22)}/view`, KEYS.m1)).status, 404);
  const raw = (body) => cloud.fetch(new Request(`https://api.test/circles/${id}/view`, { method: "POST", body })).then((response) => response.status);
  for (const body of ["{", "", "null", "7"]) assert.equal(await raw(body), 400, body);
  assert.equal(await raw(`"${"x".repeat(9000)}"`), 413);
  assert.match((await send("circles", KEYS.organiser, { ...FORM, members: ["A"] })).reason, /3 to 20/);
});
