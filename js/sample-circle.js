// The made-up circle on the front page. It lives in this browser tab and nowhere else.
import { SAMPLE } from "./circle-data.js";
import { CircleRules } from "./circle-rules.js";

/**
 * Lets one visitor try the page as any of the sample members. SharedCircle has the same
 * methods for a real circle.
 */
export class SampleCircle {
  isSample = true;

  constructor() {
    this.reset();
  }

  /** Put the sample back to how it was when the page opened. */
  reset() {
    this.rules = new CircleRules(structuredClone(SAMPLE));
    this.me = SAMPLE.members[0].id;
  }

  get view() {
    return this.rules.view(this.me);
  }

  /** Nobody else changes the sample, so there is nothing to fetch. */
  async refresh() {
    return { ok: true };
  }

  async saveRanking(months) {
    return this.rules.saveRanking(this.me, months);
  }

  async rankByNeed(month) {
    return this.rules.rankByNeed(this.me, month);
  }

  async findSwaps() {
    const outcome = this.rules.findSwaps();
    const inOne = this.view.swaps?.some((swap) => swap.moves.some((move) => move.member === this.me));
    if (outcome.ok && !inOne) this.othersAgree();
    return outcome;
  }

  async answer(request) {
    const outcome = this.rules.answer(this.me, request);
    if (!outcome.ok) return outcome;
    this.othersAgree();
    return request.agree ? { ok: true, message: "Everyone in your swap said yes, so it's final." } : outcome;
  }

  /** The made-up members always say yes. */
  othersAgree() {
    for (const { waitingFor } of this.view.swaps) {
      for (const id of waitingFor) {
        this.rules.answer(id, { agree: true, expectedVersion: this.rules.data.version });
      }
    }
  }
}
