// Runs server/worker.js without Cloudflare, for the tests: rooms with storage in memory.
import worker, { CircleRoom } from "../server/worker.js";

export class FakeCloudflare {
  constructor(siteOrigins = "https://site.test") {
    this.rooms = new Map();
    this.env = {
      SITE_ORIGINS: siteOrigins,
      ROOMS: { idFromName: (name) => name, get: (name) => ({ fetch: (url, init) => this.room(name).fetch(new Request(url, init)) }) },
    };
  }

  room(name) {
    if (!this.rooms.has(name)) {
      const saved = new Map();
      const storage = {
        saved,
        get: async (key) => structuredClone(saved.get(key)),
        put: async (key, value) => void saved.set(key, structuredClone(value)),
        setAlarm: async (time) => void (storage.alarm = time),
        deleteAll: async () => { saved.clear(); storage.alarm = null; },
      };
      const room = new CircleRoom({ storage });
      // Like a Durable Object: one request at a time.
      let last = Promise.resolve();
      this.rooms.set(name, { storage, room, fetch: (request) => (last = last.then(() => room.fetch(request))) });
    }
    return this.rooms.get(name);
  }

  fetch(request) {
    return worker.fetch(request, this.env);
  }
}
