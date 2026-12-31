// The rules of a circle: who may see what, when swaps can be found, and who has to agree.
// The sample on the front page and the server for real circles both use this file, so there
// is one copy of the rules. Plain data in and out: no page, no network, no AI.
import { rankByNeed } from "./rank-by-need.js";
import { findSwapRings } from "./swap-rings.js";
import { listOf, monthsFrom } from "./words.js";

const refuse = (reason) => ({ ok: false, reason });
const tidy = (text) => String(text ?? "").trim().replace(/\s+/g, " ");

/**
 * One circle. A method that refuses returns {ok: false, reason} and changes nothing.
 */
export class CircleRules {
  static FEWEST = 3;
  static MOST = 20;

  // Every member's assistant reads these names, so they can't hold a sentence of orders.
  static MEMBER_NAME = /^[\p{L}\p{M}][\p{L}\p{M}' .-]{0,19}$/u;
  static CIRCLE_NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}' .&-]{0,39}$/u;

  /**
   * @param {Object} data  The circle as plain data, which the methods change:
   *   name, contribution, leavingRule, months, version;
   *   collected, how many people collected before this circle was put on the site;
   *   members, each with id, name and month (when they collect now);
   *   rankings, by member id, which only view() may read out, and only to their owner;
   *   swaps, null until someone looks for them. Each has moves (member, from, to), yes
   *   (the ids of those who agreed) and refused;
   *   leftOut, the ids of the members the last search didn't wait for.
   */
  constructor(data) {
    this.data = data;
    // The server may still keep circles from before these two existed.
    data.collected ??= 0;
    data.leftOut ??= [];
  }

  /**
   * Check the form on start.html and turn it into a new circle's data.
   *
   * @param {Object} form  name, contribution, firstMonth ("2027-02"), members (names in
   *   the order they collect), collected (how many have already done so) and leavingRule.
   * @returns {{ok: boolean, data?: Object, reason?: string}}
   */
  static create(form) {
    const name = tidy(form.name);
    if (!CircleRules.CIRCLE_NAME.test(name)) return refuse("Give the circle a name of up to 40 letters or numbers.");
    const { contribution, firstMonth } = form;
    if (!Number.isInteger(contribution) || contribution < 1 || contribution > 1e9) return refuse("Enter what each person pays in a month, in whole naira.");
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(firstMonth)) return refuse("Choose the month the first person collects.");

    const names = Array.isArray(form.members) ? form.members.map(tidy) : [];
    if (names.length < CircleRules.FEWEST || names.length > CircleRules.MOST) return refuse(`A circle needs ${CircleRules.FEWEST} to ${CircleRules.MOST} people.`);
    if (names.includes("")) return refuse("Fill in every name.");
    const odd = names.find((candidate) => !CircleRules.MEMBER_NAME.test(candidate));
    if (odd) return refuse(`Use up to 20 letters for each name. "${odd.slice(0, 30)}" doesn't fit that.`);
    if (new Set(names.map((candidate) => candidate.toLowerCase())).size < names.length) return refuse("Two people have the same name. Add a letter to tell them apart.");

    const leavingRule = tidy(form.leavingRule);
    if (leavingRule.length > 160) return refuse("Keep the rule about leaving early under 160 letters.");

    const collected = form.collected ?? 0;
    if (!Number.isInteger(collected) || collected < 0 || collected > 50) return refuse("Enter how many people have already collected, or 0 if nobody has.");

    const months = monthsFrom(firstMonth, names.length);
    const members = names.map((candidate, index) => ({ id: `m${index + 1}`, name: candidate, month: months[index].id }));
    return { ok: true, data: { name, contribution, collected, leavingRule, months, members, rankings: {}, swaps: null, leftOut: [], version: 1 } };
  }

  /**
   * What one member may know. Nobody else's ranking is in it, and a refused swap doesn't
   * say who refused.
   *
   * @param {?string} me  The member's id, or null for someone who hasn't said who they are.
   * @returns {Object} The circle for that member, as plain data.
   */
  view(me) {
    const { name, contribution, collected, leavingRule, months, members, rankings, swaps, leftOut, version } = this.data;
    return {
      name, contribution, leavingRule, months, version,
      people: members.length + collected, // Those who have collected still pay in.
      leftOut: swaps ? leftOut : [],
      stage: this.stage(),
      me: me ?? null,
      ranking: rankings[me] ?? null,
      members: members.map((member) => ({ id: member.id, name: member.name, month: member.month, rankingIn: Boolean(rankings[member.id]) })),
      swaps: swaps && swaps.map((swap) => {
        const status = CircleRules.statusOf(swap);
        const waitingFor = swap.moves.map((move) => move.member).filter((id) => !swap.yes.includes(id));
        return { moves: swap.moves, status, waitingFor: status === "waiting" ? waitingFor : [] };
      }),
    };
  }

  /** "off" once anyone says no, "agreed" once everyone in the swap says yes. */
  static statusOf(swap) {
    if (swap.refused) return "off";
    return swap.yes.length === swap.moves.length ? "agreed" : "waiting";
  }

  /** "ranking", then "answering" while a swap waits for a yes or no, then "final". */
  stage() {
    const statuses = (this.data.swaps ?? []).map(CircleRules.statusOf);
    if (statuses.includes("waiting")) return "answering";
    return statuses.includes("agreed") ? "final" : "ranking";
  }

  /** Save a member's own ranking, best first. Months they leave out follow in calendar order. */
  saveRanking(me, months) {
    if (!me) return refuse("Say which member you are first.");
    if ((this.data.swaps ?? []).some((swap) => CircleRules.statusOf(swap) === "agreed")) return refuse("Rankings are closed, because members have already agreed on a swap.");
    const all = this.data.months.map((month) => month.id);
    if (!Array.isArray(months) || months.length === 0) return refuse("Pick at least one month first.");
    if (!months.every((id) => all.includes(id))) return refuse("One of those isn't a payout month in this circle.");
    if (new Set(months).size !== months.length) return refuse("Each month can appear only once.");

    this.data.rankings[me] = [...months, ...all.filter((id) => !months.includes(id))];
    this.dropSwapsFrom(me);
    return { ok: true, message: this.data.swaps ? "Your ranking is saved. The swaps that are waiting for answers were found without it." : "Your ranking is saved." };
  }

  /** Forget the swaps that were found from a member's ranking, because it has changed. */
  dropSwapsFrom(member) {
    // A late ranking must not undo swaps that others are answering and that never used it.
    if (this.stage() === "answering" && this.data.leftOut.includes(member)) return;
    this.data.swaps = null;
    this.data.version += 1;
  }

  /** Work out the ranking of a member who needs the money by one month, and save it. */
  rankByNeed(me, month) {
    const all = this.data.months.map((candidate) => candidate.id);
    if (!all.includes(month)) return refuse("That isn't a payout month in this circle.");
    return this.saveRanking(me, rankByNeed(all, month));
  }

  /**
   * Find the swaps, once every ranking is in. While swaps wait for answers, keep them.
   *
   * @param {Object} [how]
   * @param {boolean} [how.wait]  False to go ahead without the members who haven't ranked.
   *   They keep their months.
   */
  findSwaps({ wait = true } = {}) {
    if (this.stage() === "final") return refuse("The order is final.");
    if (this.stage() === "ranking") {
      const { rankings } = this.data;
      const ranked = this.data.members.filter((member) => rankings[member.id]);
      const missing = this.data.members.filter((member) => !rankings[member.id]);
      if (missing.length > 0 && (wait || ranked.length < 2)) return refuse(`Waiting for a ranking from ${listOf(missing.map((member) => member.name))}.`);

      const now = Object.fromEntries(ranked.map((member) => [member.id, member.month]));
      const { rings } = findSwapRings(ranked.map((member) => member.id), now, rankings);
      this.data.leftOut = missing.map((member) => member.id);
      this.data.swaps = rings.map((ring) => ({
        // Each takes the month the next one has, and the last takes the first one's.
        moves: ring.map((id, index) => ({ member: id, from: now[id], to: now[ring[(index + 1) % ring.length]] })),
        yes: [],
        refused: false,
      }));
      this.data.version += 1;
    }
    return { ok: true, message: CircleRules.summary(this.data) };
  }

  /** What the swaps do for the circle, in one sentence. */
  static summary({ swaps, members }) {
    const sizes = swaps.map((swap) => swap.moves.length);
    if (sizes.length === 0) return "No swap helps anyone, so everyone keeps their month.";
    const moved = sizes.reduce((sum, size) => sum + size, 0);
    const biggest = Math.max(...sizes);
    const how = biggest > 2 ? `, including a ${biggest}-person swap` : "";
    return `${moved} of ${members.length} members can get a month they like better${how}. Nobody would be worse off.`;
  }

  /**
   * The check that an answer has to pass. It changes nothing.
   *
   * @param {Object} view  What the member sees, from view().
   * @param {Object} request  agree, and expectedVersion: the version the member looked at.
   * @returns {{ok: boolean, swap?: Object, move?: Object, reason?: string}}
   */
  static checkAnswer(view, { agree, expectedVersion }) {
    if (typeof agree !== "boolean") return refuse("Answer yes or no.");
    const swap = (view.swaps ?? []).find((candidate) => candidate.moves.some((move) => move.member === view.me));
    if (!swap) return refuse("There is no swap waiting for your answer.");
    if (swap.status !== "waiting") return refuse(swap.status === "agreed" ? "That swap is already final." : "That swap is already off.");
    if (expectedVersion !== view.version) return refuse("The swaps changed since you last looked. Check them, then answer again.");
    return { ok: true, swap, move: swap.moves.find((move) => move.member === view.me) };
  }

  /**
   * Answer the swap a member was offered. It becomes final when everyone in it has said
   * yes, and it is off when one of them says no. The other swaps are not affected, because
   * no member is in two of them.
   */
  answer(me, request) {
    const check = CircleRules.checkAnswer(this.view(me), request);
    if (!check.ok) return check;
    const swap = this.data.swaps.find((candidate) => candidate.moves.some((move) => move.member === me));
    if (!request.agree) {
      swap.refused = true;
      return { ok: true, message: "You said no, so that swap is off. Everyone in it keeps their month." };
    }
    if (!swap.yes.includes(me)) swap.yes.push(me);
    const waiting = swap.moves.filter((move) => !swap.yes.includes(move.member));
    if (waiting.length > 0) {
      return { ok: true, message: `You said yes. Waiting for ${listOf(waiting.map((move) => this.member(move.member).name))}.` };
    }
    for (const { member, to } of swap.moves) this.member(member).month = to;
    return { ok: true, message: "Everyone in your swap said yes, so it's final." };
  }

  member(id) {
    return this.data.members.find((member) => member.id === id);
  }
}
