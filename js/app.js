// Runs the front page: the sample circle, or a real one when the address ends in
// #circle=<id>. The buttons and the assistant call the same methods here, so both follow
// the same rules. A method that refuses returns {ok: false, reason} and changes nothing.
import { CircleRules } from "./circle-rules.js";
import { SampleCircle } from "./sample-circle.js";
import { SERVER } from "./server-address.js";
import { SharedCircle } from "./shared-circle.js";
import { shareLink } from "./share-link.js";
import { listOf, naira } from "./words.js";

const byId = (id) => document.getElementById(id);
const refuse = (reason) => ({ ok: false, reason });

class CirclePage {
  /** Load the circle that the address names, then show it. */
  static async open() {
    const id = new URLSearchParams(location.hash.slice(1)).get("circle");
    const circle = SERVER && id ? new SharedCircle(id) : new SampleCircle();
    const loaded = await circle.refresh();
    return new CirclePage(circle, loaded.ok ? "" : loaded.reason);
  }

  constructor(circle, problem) {
    this.circle = circle;
    this.problem = problem; // Why a real circle can't be shown, if it can't.
    this.draft = []; // The months tapped so far, best first.
    this.draftOf = ""; // The member and saved ranking the draft started from.

    byId("month-boxes").addEventListener("click", (event) => this.tapMonth(event.target.closest("button")?.dataset.month));
    byId("clear").addEventListener("click", () => { this.draft = []; this.render(); });
    this.onPress("save", "rank-status", () => this.circle.saveRanking(this.draft));
    this.onPress("find", "swap-status", () => this.circle.findSwaps());
    this.onPress("say-yes", "swap-status", () => this.circle.answer({ agree: true, expectedVersion: this.view.version }));
    this.onPress("say-no", "swap-status", () => this.circle.answer({ agree: false, expectedVersion: this.view.version }));
    if (circle.isSample) this.setUpSample();
    else this.setUpReal();
    this.render();
  }

  setUpSample() {
    byId("start-own").hidden = !SERVER;
    for (const member of this.view.members) byId("me").append(new Option(member.name, member.id));
    byId("me").addEventListener("change", (event) => { this.circle.me = event.target.value; this.render(); });
    byId("reset").addEventListener("click", () => { this.circle.reset(); this.render(); byId("me").focus(); });
  }

  setUpReal() {
    for (const part of document.querySelectorAll("[data-only=sample]")) part.hidden = true;
    for (const part of document.querySelectorAll("[data-only=real]")) part.hidden = false;
    byId("organiser").hidden = !this.circle.isOrganiser;
    byId("assistant-panel").open = false; // Most members have no AI key and don't need one.
    this.onPress("join-button", "join-status", async () => {
      const name = byId("who").value;
      if (!name) return refuse("Choose your name from the list first.");
      const outcome = await this.circle.pick(name);
      if (outcome.ok) requestAnimationFrame(() => byId("work").scrollIntoView());
      return outcome;
    });
    this.onPress("put-down", "join-status", () => this.circle.putDown());
    this.onPress("go-ahead", "swap-status", () => this.circle.goAhead());
    this.onPress("free-button", "organiser-status", async () => {
      const outcome = await this.circle.free(byId("free").value);
      return { ...outcome, say: outcome.message };
    });
    this.onPress("delete-button", "organiser-status", async () => {
      if (!byId("delete-sure").checked) return refuse("Tick the box first. A deleted circle can't be brought back.");
      return this.circle.delete();
    });
    shareLink(byId("share"), byId("copy"), () => ({ name: this.view.name, link: location.href }));
    // The page's own links would replace the circle's id in the address.
    for (const link of document.querySelectorAll("a[href^='#']")) {
      link.addEventListener("click", (event) => {
        event.preventDefault();
        document.querySelector(link.hash).scrollIntoView();
      });
    }
    this.watch();
  }

  /** The other members use their own phones, so keep looking for what they changed. */
  watch() {
    let quiet = 0;
    const look = async () => {
      if (document.visibilityState !== "visible" || this.circle.gone || this.view?.stage === "final") return;
      quiet += 1;
      if (quiet > 60 && quiet % 6 > 0) return; // After five quiet minutes, look less often.
      const before = JSON.stringify(this.view);
      const loaded = await this.circle.refresh();
      this.problem = loaded.ok ? "" : loaded.reason;
      if (JSON.stringify(this.view) === before && !this.circle.gone) return;
      quiet = 0;
      this.render();
    };
    setInterval(look, 5000);
    document.addEventListener("visibilitychange", () => { quiet = 0; look(); });
  }

  get view() {
    return this.circle.view;
  }

  // ---- What the assistant can do. The page's buttons do the same through onPress ----

  /** Everything the visitor may know. Other members' rankings never reach this page. */
  async getState() {
    const loaded = await this.circle.refresh();
    if (!loaded.ok) return refuse(loaded.reason);
    this.render();
    const { view } = this;
    const me = this.member(view.me);
    return {
      circle: {
        name: view.name,
        eachPaysIn: `${naira(view.contribution)} a month`,
        peoplePayingIn: view.people,
        collectedEachMonth: naira(view.contribution * view.people),
        note: this.circle.isSample ? byId("sample-note").textContent.trim() : "This is a real circle. No money moves on this site.",
      },
      months: view.months.map(({ id, label }) => ({ id, label })),
      members: view.members.map((member) => ({ name: member.name, collectsIn: this.label(member.month), rankingIn: member.rankingIn })),
      visitor: me
        ? { name: me.name, collectsIn: this.label(me.month), ranking: view.ranking && view.ranking.map((id) => this.label(id)) }
        : "The visitor hasn't picked their name at the top of the page yet.",
      stage: view.stage,
      swaps: this.swapsInWords(),
      swapsFoundWithout: view.leftOut.map((id) => this.member(id).name),
      version: view.version,
      howItWorks: [...document.querySelectorAll("#how-it-works li:not([hidden])")].map((item) => item.textContent.trim()),
    };
  }

  async saveRanking(months) {
    return this.rankingSaved(await this.circle.saveRanking(months));
  }

  async rankByNeed(month) {
    return this.rankingSaved(await this.circle.rankByNeed(month));
  }

  async findSwaps() {
    const outcome = await this.circle.findSwaps();
    this.render();
    if (!outcome.ok) return refuse(outcome.reason);
    return {
      ok: true,
      message: outcome.message,
      forTheVisitor: byId("my-swap").textContent,
      swaps: this.swapsInWords(),
      orderIfAllAgree: this.rows().map((row) => ({ month: row.month.label, member: row.member.name, before: this.label(row.from) })),
      version: this.view.version,
    };
  }

  /** The check before the visitor confirms an answer, with what the dialog shows. */
  checkAnswer(request) {
    const check = CircleRules.checkAnswer(this.view, request);
    if (!check.ok) return check;
    const inWords = ({ from, to }) => `${this.label(from)} to ${this.label(to)}`;
    return {
      ok: true,
      details: {
        "Your answer": request.agree ? "Yes" : "No",
        ...Object.fromEntries(check.swap.moves.map((move) => [this.member(move.member).name, inWords(move)])),
      },
    };
  }

  async answerSwap(request) {
    const outcome = await this.circle.answer(request);
    this.render();
    if (!outcome.ok) return refuse(outcome.reason);
    return { ok: true, message: outcome.message, stage: this.view.stage, swaps: this.swapsInWords(), version: this.view.version };
  }

  // ---- Helpers ----

  member(id) {
    return this.view.members.find((member) => member.id === id) ?? null;
  }

  label(month) {
    return this.view.months.find(({ id }) => id === month).label;
  }

  names(ids) {
    return listOf(ids.map((id) => this.member(id).name));
  }

  waitingForRankings() {
    return this.view.members.filter((member) => !member.rankingIn).map((member) => member.name);
  }

  mySwap() {
    return this.view.swaps?.find((swap) => swap.moves.some((move) => move.member === this.view.me)) ?? null;
  }

  rankingSaved(outcome) {
    this.render();
    if (!outcome.ok) return refuse(outcome.reason);
    return {
      ok: true,
      message: outcome.message,
      ranking: this.view.ranking.map((id) => this.label(id)),
      stillWaitingFor: this.waitingForRankings(),
      version: this.view.version,
    };
  }

  swapsInWords() {
    const status = {
      waiting: (swap) => `needs a yes from ${this.names(swap.waitingFor)}`,
      agreed: () => "agreed by everyone in it, so it is final",
      off: () => "off, because someone in it said no",
    };
    return this.view.swaps && this.view.swaps.map((swap) => ({
      moves: swap.moves.map((move) => ({ member: this.member(move.member).name, from: this.label(move.from), to: this.label(move.to) })),
      status: status[swap.status](swap),
    }));
  }

  /** Who collects when if every swap that isn't off goes ahead, one row for each month. */
  rows() {
    const going = (this.view.swaps ?? []).filter((swap) => swap.status !== "off").flatMap((swap) => swap.moves);
    const moves = new Map(going.map((move) => [move.member, move]));
    return this.view.months.map((month) => {
      const member = this.view.members.find((candidate) => (moves.get(candidate.id)?.to ?? candidate.month) === month.id);
      return { month, member, from: moves.get(member.id)?.from ?? month.id };
    });
  }

  tapMonth(id) {
    if (!id) return;
    this.draft = this.draft.includes(id) ? this.draft.filter((other) => other !== id) : [...this.draft, id];
    this.render();
  }

  /**
   * Run a button's work once per press, then draw the page again. When the work is refused,
   * say why. When it isn't, the page itself shows what changed, unless the outcome has more
   * to say.
   */
  onPress(id, status, work) {
    const button = byId(id);
    button.addEventListener("click", async () => {
      button.disabled = true;
      byId(status).textContent = "";
      const outcome = await work();
      button.disabled = false;
      this.render();
      const said = outcome.ok ? outcome.say : outcome.reason;
      if (said) byId(status).textContent = said;
      // A button that has done its work may be gone. Don't leave the keyboard at the top.
      if (document.activeElement === document.body) byId(status).focus();
    });
  }

  // ---- Drawing ----

  render() {
    const { view, circle } = this;
    const lost = !view || circle.gone;
    byId("card").hidden = lost;
    byId("work").hidden = lost;
    if (!circle.isSample) this.drawRealIntro(lost);
    if (lost) return;

    const start = `${view.me} ${view.ranking}`;
    if (this.draftOf !== start) {
      this.draft = [...(view.ranking ?? [])];
      this.draftOf = start;
    }
    byId("card-name").textContent = view.name;
    byId("card-contribution").textContent = `${naira(view.contribution)} a month`;
    byId("card-pot").textContent = `${naira(view.contribution * view.people)} a month`;
    this.drawOrder();
    this.drawRanking();
    this.drawSwaps();
  }

  drawRealIntro(lost) {
    const { view, circle } = this;
    byId("join").hidden = lost || Boolean(view.me);
    byId("joined").hidden = lost || !view.me;
    byId("organiser").hidden = lost || !circle.isOrganiser;
    byId("title").textContent = !lost ? view.name : circle.gone ? "This circle isn't here." : "Your circle can't open yet.";
    if (lost) {
      byId("lead").textContent = circle.gone ? "It was deleted, or the link isn't complete. Ask the person who sent you the link." : this.problem;
      return;
    }
    byId("lead").textContent = [
      `${view.people} people pay in ${naira(view.contribution)} each month, and one of them collects ${naira(view.contribution * view.people)}.`,
      view.people > view.members.length && `${view.members.length} of them haven't collected yet.`,
      view.stage === "ranking" && "See if swapping months helps anyone.",
    ].filter(Boolean).join(" ");
    // Nobody is chosen at first, so a quick tap on the button can't take someone else's name.
    const taken = (member) => member.joined && !circle.holds(member.id);
    const people = view.members.map((member) => new Option(taken(member) ? `${member.name} (on another phone)` : member.name, member.id));
    CirclePage.fillSelect(byId("who"), [new Option("Choose your name", ""), ...people], [false, ...view.members.map(taken)]);
    CirclePage.fillSelect(byId("free"), view.members.filter((member) => member.joined).map((member) => new Option(member.name, member.id)));
    byId("free-button").disabled = !view.members.some((member) => member.joined);
    if (view.me) byId("joined-line").textContent = `You're ${this.member(view.me).name}. You collect in ${this.label(this.member(view.me).month)}.`;
    byId("see-swap").hidden = !this.mySwap()?.waitingFor.includes(view.me);
  }

  /** Put new options in a select, but only when they changed, so an open list stays open. */
  static fillSelect(select, options, disabled = []) {
    options.forEach((option, index) => { option.disabled = disabled[index] ?? false; });
    const looks = (list) => [...list].map((option) => `${option.value} ${option.text} ${option.disabled}`).join();
    if (looks(select.options) === looks(options)) return;
    const chosen = select.value;
    select.replaceChildren(...options);
    const keep = options.find((option) => option.value === chosen && !option.disabled) ?? options.find((option) => !option.disabled);
    if (keep) keep.selected = true;
  }

  drawRanking() {
    const { view, draft } = this;
    const closed = view.stage === "final" || (view.swaps ?? []).some((swap) => swap.status === "agreed");
    byId("rank").hidden = !view.me || !this.circle.isSample && view.stage === "final";
    this.drawBoxes(closed);
    const unsaved = (view.ranking ?? []).join() !== draft.join();
    const late = view.stage === "answering" && view.leftOut.includes(view.me);
    byId("save").disabled = closed || draft.length === 0 || !unsaved;
    byId("clear").disabled = closed || draft.length === 0;
    byId("rank-status").textContent = closed
      ? "Rankings are closed."
      : unsaved && draft.length > 0 ? "Save this ranking to use it."
      : view.ranking ? `${this.member(view.me).name}'s ranking is in${late ? ", but the swaps below were found before it" : ""}.` : "";
  }

  drawBoxes(closed) {
    const holder = byId("month-boxes");
    const { months } = this.view;
    if (holder.children.length !== months.length) {
      holder.replaceChildren(...months.map((month) => {
        const box = document.createElement("button");
        box.type = "button";
        box.dataset.month = month.id;
        const name = document.createElement("span");
        name.textContent = month.short;
        const mark = document.createElement("span");
        mark.className = "mark";
        box.append(name, mark);
        return box;
      }));
    }
    months.forEach((month, index) => {
      const place = this.draft.indexOf(month.id) + 1;
      const box = holder.children[index];
      box.disabled = closed;
      box.setAttribute("aria-pressed", String(place > 0));
      box.setAttribute("aria-label", place > 0 ? `${month.label}, your choice number ${place}` : `${month.label}, not ranked`);
      box.lastElementChild.textContent = place > 0 ? String(place) : "";
    });
  }

  drawSwaps() {
    const { view } = this;
    const waiting = this.waitingForRankings();
    const total = view.members.length;
    const found = view.swaps !== null && view.swaps.length > 0;
    const going = (view.swaps ?? []).filter((swap) => swap.status !== "off");
    const asked = going.flatMap((swap) => swap.waitingFor);

    byId("find").hidden = view.stage !== "ranking";
    byId("find").disabled = waiting.length > 0 || !view.me;
    byId("without").hidden = !(this.circle.isOrganiser && view.stage === "ranking" && waiting.length > 0 && total - waiting.length > 1);
    byId("left-out").hidden = view.leftOut.length === 0;
    byId("left-out").textContent = view.leftOut.length > 0 ? `This search didn't wait for ${this.names(view.leftOut)}. Nothing changes for them.` : "";
    byId("swap-status").textContent = {
      ranking: () => [
        found ? "Every swap is off, so everyone keeps their month. Anyone can change their ranking, then find swaps again." : view.swaps && CircleRules.summary(view),
        waiting.length > 0 ? `${total - waiting.length} of ${total} rankings are in. Waiting for ${listOf(waiting)}.` : !view.swaps && `All ${total} rankings are in.`,
      ].filter(Boolean).join(" "),
      answering: () => `${CircleRules.summary({ members: view.members, swaps: going })} ${this.circle.isSample ? "In this sample, everyone else says yes." : `Waiting for ${this.names(asked)}.`}`,
      final: () => "The order is final.",
    }[view.stage]();

    const mine = this.mySwap();
    const move = mine?.moves.find((candidate) => candidate.member === view.me);
    const open = mine?.status === "waiting";
    const answered = open && !mine.waitingFor.includes(view.me);
    byId("my-swap").textContent = !found || !view.me ? "" : this.mySwapInWords(mine, move, answered);
    byId("answer").hidden = !open;
    if (open) {
      const others = mine.moves.filter((candidate) => candidate !== move);
      byId("answer-others").textContent = `${others.map((other) => `${this.member(other.member).name} moves from ${this.label(other.from)} to ${this.label(other.to)}.`).join(" ")} The swap is final when ${others.length === 1 ? "you both" : `all ${mine.moves.length} of you`} say yes. If anyone stays, it's off.`;
      byId("answer-rule").textContent = view.leavingRule ? `Your circle's rule for leaving early: ${view.leavingRule}` : "";
      byId("say-yes").hidden = answered;
      byId("say-yes").textContent = `Yes, swap to ${this.label(move.to)}`;
      byId("say-no").textContent = answered ? `Stay in ${this.label(move.from)} instead` : `Stay in ${this.label(move.from)}`;
    }

    byId("outcome").hidden = !found;
    byId("outcome-caption").textContent = view.stage === "final" ? "Final order" : "New order, if everyone agrees";
    byId("stamp").hidden = view.stage !== "final";
    byId("reset").hidden = !this.circle.isSample || view.stage !== "final";
    byId("outcome-rows").replaceChildren(...this.rows().map(({ month, member, from }) => {
      const line = document.createElement("tr");
      const moved = from !== month.id;
      line.className = moved ? "swapped" : "";
      for (const text of [month.label, member.name, moved ? this.label(from) : "Same month"]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        line.append(cell);
      }
      return line;
    }));
  }

  mySwapInWords(swap, move, answered) {
    const { name, month } = this.member(this.view.me);
    if (!swap) return `${name} isn't in a swap, and keeps ${this.label(month)}.`;
    if (swap.status === "off") return `Someone in ${name}'s swap said no, so ${name} keeps ${this.label(month)}.`;
    if (swap.status === "agreed") return `${name}'s swap is agreed. ${name} collects in ${this.label(move.to)} instead of ${this.label(move.from)}.`;
    if (answered) return `${name} said yes to ${this.label(move.to)}. Waiting for ${this.names(swap.waitingFor)}.`;
    return `${name} can collect in ${this.label(move.to)} instead of ${this.label(move.from)}.`;
  }

  /** The circle as a ring of months, or as a list when there are too many for a ring. */
  drawOrder() {
    const { view } = this;
    const rows = this.rows();
    const changed = rows.some((row) => row.from !== row.month.id);
    const title = view.stage === "final" ? "The final order" : changed ? "The new order, if everyone agrees" : "Who collects when";
    byId("order-caption").textContent = changed && rows.length <= 8 ? `${title}. Lines show each move.` : title;
    byId("ring").toggleAttribute("hidden", rows.length > 8); // An SVG has no hidden property.
    byId("order-list").hidden = rows.length <= 8;
    if (rows.length > 8) {
      byId("order-list").replaceChildren(...rows.map(({ month, member }) => {
        const line = document.createElement("li");
        const name = document.createElement("strong");
        name.textContent = member.name;
        line.append(`${month.short} `, name);
        return line;
      }));
      return;
    }

    const svg = byId("ring");
    const make = (tag, attributes, text) => {
      const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
      if (text) node.textContent = text;
      return node;
    };
    const seats = new Map(rows.map(({ month }, index) => {
      const angle = (index / rows.length) * 2 * Math.PI - Math.PI / 2;
      return [month.id, { x: 200 + 146 * Math.cos(angle), y: 208 + 172 * Math.sin(angle) }];
    }));

    const head = make("marker", { id: "head", viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto-start-reverse" });
    head.append(make("path", { d: "M0 0 10 5 0 10z", class: "head" }));
    const defs = make("defs", {});
    defs.append(head);
    const parts = [defs];

    for (const { month, from } of rows) {
      if (from === month.id) continue;
      const a = seats.get(from);
      const b = seats.get(month.id);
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
    for (const { month, member } of rows) {
      const { x, y } = seats.get(month.id);
      const name = member.name.length > 9 ? `${member.name.slice(0, 8)}…` : member.name;
      parts.push(
        make("rect", { x: x - 46, y: y - 27, width: 92, height: 54, class: "seat" }),
        make("text", { x, y: y - 7, class: "seat-month" }, month.short),
        make("text", { x, y: y + 15, class: "seat-name" }, name),
      );
    }
    svg.replaceChildren(...parts);
    svg.setAttribute("aria-label", `${title}: ${rows.map(({ month, member }) => `${month.short} ${member.name}`).join(", ")}.`);
  }
}

/**
 * The one page object, which site.js and site-actions.js share with the buttons.
 */
export const App = { page: await CirclePage.open() };
document.documentElement.classList.remove("opening");
