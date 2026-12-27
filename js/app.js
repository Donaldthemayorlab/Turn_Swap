// Runs the page. The buttons and the assistant call the same methods here, so both follow
// the same rules. A method that refuses returns {ok: false, reason} and changes nothing.
import { CIRCLE } from "./circle-data.js";
import { rankByNeed } from "./rank-by-need.js";
import { findSwapRings } from "./swap-rings.js";

const MONTHS = new Map(CIRCLE.months.map((month) => [month.id, month]));
const MEMBERS = new Map(CIRCLE.members.map((member) => [member.id, member]));
const byId = (id) => document.getElementById(id);
const refuse = (reason) => ({ ok: false, reason });

class CirclePage {
  constructor() {
    byId("card-name").textContent = CIRCLE.name;
    byId("card-contribution").textContent = `${CIRCLE.contribution} a month`;
    byId("card-pot").textContent = CIRCLE.pot;
    for (const member of CIRCLE.members) {
      byId("me").append(new Option(member.name, member.id));
    }
    this.start();

    byId("me").addEventListener("change", (event) => this.switchMember(event.target.value));
    byId("month-boxes").addEventListener("click", (event) => this.tapMonth(event.target.closest("button")?.dataset.month));
    byId("clear").addEventListener("click", () => { this.draft = []; this.render(); });
    byId("save").addEventListener("click", () => this.show("rank-status", this.saveRanking(this.draft)));
    byId("find").addEventListener("click", () => this.show("swap-status", this.findSwaps()));
    byId("lock").addEventListener("click", () => this.askToLock(true));
    byId("lock-no").addEventListener("click", () => this.askToLock(false));
    byId("lock-yes").addEventListener("click", () => this.show("swap-status", this.lockOrder({ expectedVersion: this.version })));
    byId("reset").addEventListener("click", () => { this.start(); byId("me").focus(); });
  }

  /** Put the sample back to how it was when the page opened. */
  start() {
    this.me = CIRCLE.members[0].id;
    this.saved = {}; // Rankings saved on this page, by member id. They replace the sample ones.
    this.draft = [...(this.rankingOf(this.me) ?? [])]; // The months tapped so far, best first.
    this.result = null; // {order, rings} once swaps are found.
    this.locked = false;
    this.version = 1; // Goes up with every change, so nobody can lock an order they haven't seen.
    byId("me").value = this.me;
    this.render();
  }

  // ---- What the page and the assistant can do ----

  /** Everything the visitor may know. Other members' rankings are left out on purpose. */
  getState() {
    const me = MEMBERS.get(this.me);
    const ranking = this.rankingOf(this.me);
    return {
      circle: { name: CIRCLE.name, eachPaysIn: `${CIRCLE.contribution} a month`, pot: CIRCLE.pot, note: byId("sample-note").textContent.trim() },
      months: CIRCLE.months.map(({ id, label }) => ({ id, label })),
      members: CIRCLE.members.map((member) => ({
        name: member.name,
        drew: MONTHS.get(member.drew).label,
        rankingIn: this.rankingOf(member.id) !== null,
      })),
      visitor: { name: me.name, drew: MONTHS.get(me.drew).label, ranking: ranking && ranking.map((id) => MONTHS.get(id).label) },
      newOrder: this.newOrder(),
      locked: this.locked,
      version: this.version,
      howItWorks: [...document.querySelectorAll("#how-it-works li")].map((item) => item.textContent.trim()),
    };
  }

  /** Save the visitor's own ranking. Months they leave out follow in calendar order. */
  saveRanking(months) {
    if (this.locked) return refuse("The order is locked, so rankings can't change.");
    if (!Array.isArray(months) || months.length === 0) return refuse("Pick at least one month first.");
    if (!months.every((id) => MONTHS.has(id))) return refuse("One of those isn't a payout month in this circle.");
    if (new Set(months).size !== months.length) return refuse("Each month can appear only once.");

    const rest = CIRCLE.months.map((month) => month.id).filter((id) => !months.includes(id));
    this.saved[this.me] = [...months, ...rest];
    this.draft = [...this.saved[this.me]];
    this.changed();
    return {
      ok: true,
      message: `${MEMBERS.get(this.me).name}'s ranking is saved.`,
      ranking: this.saved[this.me].map((id) => MONTHS.get(id).label),
      stillWaitingFor: this.waitingFor(),
      version: this.version,
    };
  }

  /** Rank the months for a visitor who needs the money by one of them, and save that. */
  rankByNeed(month) {
    if (!MONTHS.has(month)) return refuse("That isn't a payout month in this circle.");
    return this.saveRanking(rankByNeed([...MONTHS.keys()], month));
  }

  /** Find the swaps and show the new order. */
  findSwaps() {
    if (this.locked) return refuse("The order is already locked.");
    const waiting = this.waitingFor();
    if (waiting.length > 0) return refuse(`Waiting for a ranking from ${waiting.join(" and ")}.`);

    const ids = CIRCLE.members.map((member) => member.id);
    const drew = Object.fromEntries(CIRCLE.members.map((member) => [member.id, member.drew]));
    const rankings = Object.fromEntries(ids.map((id) => [id, this.rankingOf(id)]));
    this.changed();
    this.result = findSwapRings(ids, drew, rankings);
    this.render();
    const mine = this.result.order[this.me];
    return {
      ok: true,
      message: this.summary(),
      visitorMonth: MONTHS.get(mine).label,
      visitorGotChoice: this.rankingOf(this.me).indexOf(mine) + 1,
      newOrder: this.newOrder(),
      swaps: this.result.rings.map((ring) => ring.map((id) => MEMBERS.get(id).name)),
      version: this.version,
    };
  }

  /** The one check that locking has to pass. It changes nothing. */
  checkLock({ expectedVersion }) {
    if (this.locked) return refuse("The order is already locked.");
    if (!this.result) return refuse("There is no new order yet. Find swaps first.");
    if (expectedVersion !== this.version) return refuse("The circle changed since you last looked. Check the new order, then try again.");
    return { ok: true, newOrder: this.newOrder() };
  }

  /** Make the new order final. */
  lockOrder(request) {
    const check = this.checkLock(request);
    if (!check.ok) return check;
    this.locked = true;
    this.version += 1;
    this.render();
    return { ok: true, message: "The order is locked.", finalOrder: this.newOrder(), version: this.version };
  }

  // ---- Helpers ----

  /** Switch who the visitor is trying the page as. Only the page can do this, not the assistant. */
  switchMember(id) {
    this.me = id;
    this.draft = [...(this.rankingOf(id) ?? [])];
    this.render();
  }

  tapMonth(id) {
    if (!id || this.locked) return;
    this.draft = this.draft.includes(id) ? this.draft.filter((other) => other !== id) : [...this.draft, id];
    this.render();
    byId("month-boxes").querySelector(`[data-month="${id}"]`).focus();
  }

  /** A member's ranking, or null while the circle is still waiting for it. */
  rankingOf(id) {
    return this.saved[id] ?? MEMBERS.get(id).sampleRanking ?? null;
  }

  waitingFor() {
    return CIRCLE.members.filter((member) => this.rankingOf(member.id) === null).map((member) => member.name);
  }

  /** A ranking changed, so any order found earlier no longer counts. */
  changed() {
    this.result = null;
    this.version += 1;
    this.render();
  }

  newOrder() {
    if (!this.result) return null;
    return CIRCLE.months.map((month) => {
      const member = CIRCLE.members.find((candidate) => this.result.order[candidate.id] === month.id);
      return { month: month.label, member: member.name, drew: MONTHS.get(member.drew).label, swapped: member.drew !== month.id };
    });
  }

  summary() {
    const moved = this.newOrder().filter((row) => row.swapped).length;
    if (moved === 0) return "No swap helps anyone, so everyone keeps the month they drew.";
    const biggest = Math.max(...this.result.rings.map((ring) => ring.length));
    const how = biggest > 2 ? `, including a ${biggest}-person swap` : "";
    return `${moved} of ${CIRCLE.members.length} members get a month they like better${how}. Nobody is worse off.`;
  }

  // ---- Drawing ----

  show(id, outcome) {
    byId(id).textContent = outcome.ok ? outcome.message : outcome.reason;
  }

  askToLock(asking) {
    byId("lock-ask").hidden = !asking;
    byId("lock-row").hidden = asking;
    byId(asking ? "lock-no" : "lock").focus();
  }

  render() {
    this.drawRing();
    this.drawBoxes();

    const mine = this.rankingOf(this.me);
    const unsaved = mine !== null && mine.join() !== this.draft.join();
    byId("save").disabled = this.locked || this.draft.length === 0 || !unsaved && mine !== null;
    byId("clear").disabled = this.locked || this.draft.length === 0;
    byId("rank-status").textContent = this.locked
      ? ""
      : unsaved ? "Save this ranking to use it." : mine ? `${MEMBERS.get(this.me).name}'s ranking is in.` : "";

    const waiting = this.waitingFor();
    const inCount = CIRCLE.members.length - waiting.length;
    byId("find").hidden = this.locked;
    byId("find").disabled = waiting.length > 0;
    if (this.locked) byId("swap-status").textContent = "The order is locked.";
    else if (this.result) byId("swap-status").textContent = this.summary();
    else if (waiting.length > 0) byId("swap-status").textContent = `${inCount} of ${CIRCLE.members.length} rankings are in. Waiting for ${waiting.join(" and ")}.`;
    else byId("swap-status").textContent = `All ${inCount} rankings are in.`;

    byId("outcome").hidden = !this.result;
    byId("lock-row").hidden = this.locked;
    byId("lock-ask").hidden = true;
    byId("stamp").hidden = !this.locked;
    byId("reset").hidden = !this.locked;
    byId("outcome-caption").textContent = this.locked ? "Final order" : "New order";
    byId("outcome-rows").replaceChildren(...(this.newOrder() ?? []).map((row) => {
      const line = document.createElement("tr");
      line.className = row.swapped ? "swapped" : "";
      for (const text of [row.month, row.member, row.swapped ? row.drew : "Same month"]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        line.append(cell);
      }
      return line;
    }));
  }

  drawBoxes() {
    byId("month-boxes").replaceChildren(...CIRCLE.months.map((month) => {
      const place = this.draft.indexOf(month.id) + 1;
      const box = document.createElement("button");
      box.type = "button";
      box.dataset.month = month.id;
      box.disabled = this.locked;
      box.setAttribute("aria-pressed", String(place > 0));
      box.setAttribute("aria-label", place > 0 ? `${month.label}, your choice number ${place}` : `${month.label}, not ranked`);
      const name = document.createElement("span");
      name.textContent = month.short;
      const mark = document.createElement("span");
      mark.className = "mark";
      mark.textContent = place > 0 ? String(place) : "";
      box.append(name, mark);
      return box;
    }));
  }

  /** The circle as a ring of months. Lines show who moved, from the month they drew. */
  drawRing() {
    const svg = byId("ring");
    const make = (tag, attributes, text) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      if (text) node.textContent = text;
      return node;
    };
    const seats = new Map(CIRCLE.months.map((month, index) => {
      const angle = (index / CIRCLE.months.length) * 2 * Math.PI - Math.PI / 2;
      return [month.id, { x: 200 + 146 * Math.cos(angle), y: 208 + 172 * Math.sin(angle) }];
    }));

    const parts = [];
    const head = make("marker", { id: "head", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" });
    head.append(make("path", { d: "M0 0 10 5 0 10z", class: "head" }));
    const defs = make("defs", {});
    defs.append(head);
    parts.push(defs);

    for (const member of CIRCLE.members) {
      const to = this.result?.order[member.id];
      if (!to || to === member.drew) continue;
      const a = seats.get(member.drew);
      const b = seats.get(to);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
      // Start and stop outside the boxes, and bow to one side so two-way swaps don't overlap.
      const gap = Math.min(51 / Math.abs(ux || 1e-9), 32 / Math.abs(uy || 1e-9));
      const [mx, my] = [(a.x + b.x) / 2 - uy * 16, (a.y + b.y) / 2 + ux * 16];
      parts.push(make("path", {
        d: `M${a.x + ux * gap} ${a.y + uy * gap} Q${mx} ${my} ${b.x - ux * gap} ${b.y - uy * gap}`,
        class: "move",
        "marker-end": "url(#head)",
      }));
    }

    const names = [];
    for (const month of CIRCLE.months) {
      const holder = CIRCLE.members.find((member) => (this.result ? this.result.order[member.id] : member.drew) === month.id);
      const { x, y } = seats.get(month.id);
      names.push(`${month.short} ${holder.name}`);
      parts.push(
        make("rect", { x: x - 46, y: y - 27, width: 92, height: 54, class: "seat" }),
        make("text", { x, y: y - 7, class: "seat-month" }, month.short),
        make("text", { x, y: y + 15, class: "seat-name" }, holder.name),
      );
    }
    svg.replaceChildren(...parts);
    svg.setAttribute("aria-label", `${this.result ? "The new order" : "The draw"}: ${names.join(", ")}.`);
    byId("ring-caption").textContent = this.result ? "The new order. Lines show each move." : "The draw";
  }
}

// site.js and site-actions.js use this same page object, so there is only one copy of the circle.
export class App {
  static page = new CirclePage();
}
