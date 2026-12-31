// A real circle, which the server keeps (server/worker.js). SampleCircle has the same
// methods for the sample.
import { SERVER } from "./server-address.js";

/**
 * One phone's connection to one circle.
 *
 * The phone makes a random key for each name it picks and keeps it in this browser. The
 * server knows which member a key belongs to, so there are no accounts or passwords.
 */
export class SharedCircle {
  isSample = false;

  /** What the server last said this phone may know, or null before the first answer. */
  view = null;

  /** True once the server says the circle doesn't exist. */
  gone = false;

  /** @param {string} id  The circle's id, from the end of its link. */
  constructor(id) {
    this.id = id;
    this.phone = SharedCircle.recall(id);
  }

  /**
   * Start a circle on the server, with this phone as its organiser.
   *
   * @param {Object} form  See CircleRules.create().
   * @returns {Promise<{ok: boolean, id?: string, reason?: string}>}
   */
  static async start(form) {
    const organiser = SharedCircle.newKey();
    const outcome = await SharedCircle.post("circles", organiser, form);
    if (outcome.ok) SharedCircle.remember(outcome.id, { me: null, keys: {}, organiser });
    return outcome;
  }

  /** True on the phone that started the circle. */
  get isOrganiser() {
    return Boolean(this.phone.organiser);
  }

  /** True when this phone has already picked that name. */
  holds(member) {
    return Object.hasOwn(this.phone.keys, member);
  }

  /** The key for the name this phone is using now, if there is one. */
  get key() {
    return this.phone.keys[this.phone.me];
  }

  async refresh() {
    const key = this.key;
    const outcome = await this.act("view");
    // The organiser freed this phone's name, so its key is no longer good for anything.
    if (outcome.ok && key && key === this.key && !outcome.circle.me) {
      delete this.phone.keys[this.phone.me];
      this.phone.me = null;
      this.save();
    }
    return outcome;
  }

  /** Use a name on this phone: one it already has, or a free one. */
  async pick(member) {
    // Keep the key before sending it. If the answer gets lost on a bad connection, the next
    // press sends the same key, and the server knows that the name is this phone's.
    this.phone.keys[member] ??= SharedCircle.newKey();
    this.save();
    const outcome = await this.act("join", { member }, this.phone.keys[member]);
    if (outcome.ok) this.phone.me = member;
    else if (outcome.circle) delete this.phone.keys[member]; // Another phone has the name.
    this.save();
    return outcome;
  }

  /** Let someone else use this phone. It keeps its keys, so the names stay taken. */
  async putDown() {
    this.phone.me = null;
    this.save();
    return this.act("view");
  }

  saveRanking(months) {
    return this.act("rank", { months });
  }

  rankByNeed(month) {
    return this.act("need", { month });
  }

  findSwaps() {
    return this.act("swaps");
  }

  answer(request) {
    return this.act("answer", request);
  }

  /** For the organiser: find swaps without the members who haven't ranked. */
  goAhead() {
    return this.organise("go-ahead");
  }

  /** For the organiser: let another phone pick this name. */
  free(member) {
    return this.organise("free", { member });
  }

  /** For the organiser: delete the circle and everything in it. */
  delete() {
    return this.organise("delete");
  }

  /** Send one action as the organiser, then look again as the member this phone is. */
  async organise(action, input = {}) {
    const outcome = await SharedCircle.post(`circles/${this.id}/${action}`, this.phone.organiser, input);
    if (outcome.gone) this.gone = true;
    else await this.refresh();
    return outcome;
  }

  /** Send one action and keep the newest view that comes back. */
  async act(action, input = {}, key = this.key) {
    const { me } = this.phone;
    const outcome = await SharedCircle.post(`circles/${this.id}/${action}`, key, input);
    // Answers can arrive late and out of order. Skip one that is older than what the page
    // shows, and one to a question from before this phone changed names.
    const changes = (view) => view?.changes ?? 0;
    if (outcome.circle && changes(outcome.circle) >= changes(this.view) && me === this.phone.me) this.view = outcome.circle;
    if (outcome.gone) this.gone = true;
    return outcome;
  }

  static async post(path, key, input) {
    try {
      const response = await fetch(`${SERVER}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...key && { Authorization: `Bearer ${key}` } },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(15000),
      });
      return await response.json();
    } catch {
      return { ok: false, reason: "The site can't reach its server. Check your connection, then try again." };
    }
  }

  static newKey() {
    return crypto.randomUUID() + crypto.randomUUID();
  }

  // ---- What this browser remembers about a circle: me, keys by member id, organiser ----

  static recall(id) {
    try {
      const saved = JSON.parse(localStorage.getItem(`turn-swap-${id}`));
      if (saved?.keys) return saved;
    } catch {
      // Storage is blocked or damaged. The visitor can still pick a free name.
    }
    return { me: null, keys: {}, organiser: "" };
  }

  static remember(id, phone) {
    try {
      localStorage.setItem(`turn-swap-${id}`, JSON.stringify(phone));
    } catch {
      // The key still works until this tab closes.
    }
  }

  save() {
    SharedCircle.remember(this.id, this.phone);
  }
}
