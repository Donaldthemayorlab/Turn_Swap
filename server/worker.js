// The server for real circles. It runs on Cloudflare Workers, and each circle has its own
// CircleRoom, which keeps that circle's data and nothing else's.
//
// It never sees the AI chat or an AI key. Those go from the visitor's browser straight to
// the AI provider they chose. A ranking is only ever sent back to the phone that saved it.
import { CircleRules } from "../js/circle-rules.js";

const refuse = (reason) => ({ ok: false, reason });

/**
 * Takes requests from the site and passes each one to its circle's room.
 *
 * POST /circles starts a circle. POST /circles/<id>/<action> does one of CircleRoom's
 * actions. The phone's key is in the Authorization header.
 */
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (origin && !env.SITE_ORIGINS.split(" ").includes(origin)) {
      return reply(refuse("This server only answers its own site."), 403);
    }
    const cors = {
      "Access-Control-Allow-Origin": origin ?? "null",
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Max-Age": "86400",
      Vary: "Origin",
    };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const [, place, id, action, ...rest] = new URL(request.url).pathname.split("/");
    const starting = place === "circles" && id === undefined;
    const known = place === "circles" && /^[\w-]{22}$/.test(id ?? "") && CircleRoom.ACTIONS.includes(action) && rest.length === 0;
    if (request.method !== "POST" || !starting && !known) return reply(refuse("There is nothing here."), 404, cors);

    const text = await request.text();
    if (text.length > 8000) return reply(refuse("That is too long."), 413, cors);
    let input = null;
    try {
      input = JSON.parse(text);
    } catch {
      // Not JSON, so input stays null.
    }
    if (input === null || typeof input !== "object") return reply(refuse("Send a JSON object."), 400, cors);
    const key = await fingerprint(request.headers.get("Authorization"));

    const circle = starting ? newId() : id;
    const room = env.ROOMS.get(env.ROOMS.idFromName(circle));
    const answer = await room.fetch("https://room/", {
      method: "POST",
      body: JSON.stringify({ action: starting ? "start" : action, key, input }),
    });
    const outcome = await answer.json();
    if (starting && outcome.ok) outcome.id = circle;
    return reply(outcome, answer.status, cors);
  },
};

/**
 * One circle, in its own Durable Object. It handles one change at a time, so two phones
 * can't overwrite each other.
 *
 * What it stores: circle (see CircleRules), organiser (the fingerprint of the key of the
 * phone that started the circle), phones (member id to the fingerprint of the key of the
 * phone that uses that name) and changes (how many there have been, so that a phone can
 * tell which of two answers is newer).
 */
export class CircleRoom {
  static ACTIONS = ["view", "join", "rank", "need", "swaps", "go-ahead", "answer", "free", "delete"];

  /** A circle nobody has changed for this long is deleted. */
  static KEEP_MS = 60 * 24 * 60 * 60 * 1000;

  constructor(ctx) {
    this.storage = ctx.storage;
  }

  async fetch(request) {
    const { action, key, input } = await request.json();
    // Nothing below waits for anything but storage, so no other request comes in between.
    let room = await this.storage.get("room");
    if (action === "start") {
      const made = CircleRules.create(input);
      if (!made.ok) return reply(made);
      if (!key) return reply(refuse("Send a key for this phone."));
      room = { circle: made.data, organiser: key, phones: {}, changes: 0 };
      await this.save(room);
      return reply({ ok: true });
    }
    if (!room) return reply({ ...refuse("This circle was deleted, or the link isn't complete."), gone: true }, 404);

    if (action === "delete") {
      if (key !== room.organiser) return reply(refuse("Only the person who started this circle can delete it."));
      await this.storage.deleteAll();
      return reply({ ok: true, message: "The circle is deleted.", gone: true });
    }
    const outcome = this.act(room, action, key, input);
    if (outcome.ok && action !== "view") await this.save(room);
    return reply({ ...outcome, circle: this.viewFor(room, key) });
  }

  /** Do one action for the phone with this key. It changes room when it succeeds. */
  act(room, action, key, input) {
    const rules = new CircleRules(room.circle);
    const me = this.memberWith(room, key);
    if (action === "view") return { ok: true };
    if (action === "join") return this.join(room, rules, key, input.member);
    if (action === "free") return this.free(room, rules, key, input.member);
    if (action === "go-ahead") {
      if (key !== room.organiser) return refuse("Only the person who started this circle can go ahead without the others.");
      return rules.findSwaps({ wait: false });
    }
    if (!me) return refuse("Say which member you are first.");
    if (action === "rank") return rules.saveRanking(me, input.months);
    if (action === "need") return rules.rankByNeed(me, input.month);
    if (action === "swaps") return rules.findSwaps();
    return this.finish(room, rules, rules.answer(me, input));
  }

  /** Tie a member's name to the first phone that picks it. */
  join(room, rules, key, id) {
    const member = rules.member(id);
    if (!member || !key) return refuse("Pick a name from the list.");
    // A phone that never got the first answer asks again with the same key.
    const mine = this.memberWith(room, key);
    if (mine && mine !== id) return refuse("This phone already has a name in this circle.");
    if (!mine && room.phones[id]) return refuse(`${member.name} is already on another phone. If that isn't right, ask the person who started this circle to free the name.`);
    room.phones[id] = key;
    return { ok: true, message: `You're ${member.name}.` };
  }

  /** Let another phone pick a name. The old phone's ranking goes, so nobody can read it. */
  free(room, rules, key, id) {
    if (key !== room.organiser) return refuse("Only the person who started this circle can free a name.");
    const member = rules.member(id);
    if (!member || !room.phones[id]) return refuse("Nobody is using that name.");
    delete room.phones[id];
    if (!(room.circle.swaps ?? []).some((swap) => CircleRules.statusOf(swap) === "agreed")) {
      delete room.circle.rankings[id];
      rules.dropSwapsFrom(id);
    }
    return { ok: true, message: `${member.name}'s name is free. They can open the link and pick it again.` };
  }

  /** The rankings have done their job once the order is final, so delete them. */
  finish(room, rules, outcome) {
    if (rules.stage() === "final") room.circle.rankings = {};
    return outcome;
  }

  /** What the phone with this key may know. */
  viewFor(room, key) {
    const view = new CircleRules(room.circle).view(this.memberWith(room, key));
    for (const member of view.members) member.joined = Boolean(room.phones[member.id]);
    view.changes = room.changes;
    return view;
  }

  memberWith(room, key) {
    return key && Object.keys(room.phones).find((id) => room.phones[id] === key) || null;
  }

  async save(room) {
    room.changes = (room.changes ?? 0) + 1;
    await this.storage.put("room", room);
    await this.storage.setAlarm(Date.now() + CircleRoom.KEEP_MS);
  }

  async alarm() {
    await this.storage.deleteAll();
  }
}

function reply(body, status = 200, headers = {}) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

/** An id nobody can guess: 128 random bits in 22 characters. */
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** The SHA-256 of a phone's key, so that the key itself is never stored. */
async function fingerprint(authorization) {
  const key = /^Bearer ([\w-]{22,100})$/.exec(authorization ?? "")?.[1];
  if (!key) return "";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
