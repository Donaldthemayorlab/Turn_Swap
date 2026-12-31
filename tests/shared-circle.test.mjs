import assert from "node:assert/strict";
import { test } from "node:test";
import { SharedCircle } from "../js/shared-circle.js";
import { FakeCloudflare } from "./fake-cloudflare.mjs";

const FORM = { name: "Test circle", contribution: 20000, firstMonth: "2027-02", members: ["Ada", "Bola", "Chike"] };

/** A phone's connection to a new circle, over a network whose answers a test can hold back. */
async function openCircle() {
  const cloud = new FakeCloudflare();
  const network = { wait: null, loseNext: false };
  globalThis.fetch = async (url, init) => {
    const { wait, loseNext } = network;
    Object.assign(network, { wait: null, loseNext: false });
    network.firstKey ??= init.headers.Authorization.replace("Bearer ", "");
    const answer = await cloud.fetch(new Request(url, init));
    await wait;
    if (loseNext) throw new TypeError("The connection dropped.");
    return answer;
  };
  /** Hold back the answer to the next request until the test calls the function this returns. */
  const holdNext = () => {
    let release;
    network.wait = new Promise((resolve) => { release = resolve; });
    return release;
  };
  const { id } = await SharedCircle.start(FORM);
  return { id, organiserKey: network.firstKey, network, circle: new SharedCircle(id), holdNext };
}

test("a phone keeps its name when an older question is answered after it picked one", async () => {
  const { circle, holdNext } = await openCircle();
  const release = holdNext();
  const older = circle.refresh();
  await circle.pick("m1");
  release();
  await older;
  assert.equal(circle.view.me, "m1");
  await circle.refresh();
  assert.equal(circle.view.me, "m1");
});

test("a question asked while the name is being picked doesn't hide the name", async () => {
  const { circle, holdNext } = await openCircle();
  const picked = holdNext();
  const picking = circle.pick("m1");
  const asked = holdNext();
  const during = circle.refresh();
  picked();
  await picking;
  asked();
  await during;
  assert.equal(circle.view.me, "m1");
});

test("an answer that is overtaken by a later one still shows what it changed", async () => {
  const { circle, holdNext } = await openCircle();
  for (const act of [() => circle.pick("m1"), () => circle.saveRanking(["apr-2027"])]) {
    const release = holdNext();
    const slow = act();
    await circle.refresh();
    release();
    await slow;
  }
  assert.equal(circle.view.me, "m1");
  assert.equal(circle.view.ranking[0], "apr-2027");
});

test("when the answer to picking a name is lost, pressing again works", async () => {
  const { circle, network } = await openCircle();
  network.loseNext = true;
  assert.match((await circle.pick("m1")).reason, /can't reach its server/);
  await circle.refresh();
  assert.ok(circle.view.members[0].joined && circle.holds("m1"));
  assert.ok((await circle.pick("m1")).ok);
  assert.equal(circle.view.me, "m1");
});

test("a name that another phone has stays with that phone", async () => {
  const { id, circle } = await openCircle();
  await circle.pick("m1");
  const other = new SharedCircle(id);
  assert.match((await other.pick("m1")).reason, /already on another phone/);
  assert.equal(other.holds("m1"), false);
  assert.ok((await other.pick("m2")).ok);
  await circle.refresh();
  assert.equal(circle.view.me, "m1");
});

test("the organiser can free a name without losing their own", async () => {
  const { id, circle, organiserKey } = await openCircle();
  const organiser = new SharedCircle(id);
  organiser.phone.organiser = organiserKey;
  await circle.pick("m1");
  await organiser.pick("m2");
  assert.ok((await organiser.free("m1")).ok);
  assert.equal(organiser.view.me, "m2");
  await circle.refresh();
  assert.deepEqual([circle.phone.me, circle.holds("m1")], [null, false]);
});
