// What the assistant can do on this page. Each action calls the same method the page's own
// buttons use, so the rules live in js/app.js and nowhere else.
import { App } from "./js/app.js";
import { CIRCLE } from "./js/circle-data.js";

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false };

export function registerActions(actions) {
  actions.register({
    name: "get_circle",
    description: "Read the circle: the months, who drew which month, whose ranking is in, the visitor's own ranking, the new order if swaps were found, whether it is locked, the version, and how the site stays fair. Changes nothing. Call it before answering about the circle, and again in each turn that needs it: the visitor can also use the page.",
    effect: "read",
    inputSchema: NO_INPUT,
    execute: () => App.page.getState(),
  });

  actions.register({
    name: "rank_by_need",
    description: "Rank the payout months for a visitor who needs the money by a certain month, and save that as their ranking, in place of any earlier one. The site puts that month first, then the earlier months, then the later ones. Call it when the visitor says when they need the money. Pass the month only, never the visitor's reason. Returns the full ranking, or ok false with a reason.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["month"],
      properties: {
        month: {
          type: "string",
          enum: CIRCLE.months.map((month) => month.id),
          description: "The id of the month they need the money by, from website_get_circle.",
        },
      },
    },
    execute: ({ month }) => App.page.rankByNeed(month),
  });

  actions.register({
    name: "save_ranking",
    description: "Save the visitor's own ranking of payout months, best first, in place of any earlier one. Call it only when the visitor puts the months in order themselves. Give the months they care about; the site adds the rest in calendar order. Pass months only, never the visitor's reason. Returns the full ranking, or ok false with a reason.",
    effect: "write",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["months"],
      properties: {
        months: {
          type: "array",
          minItems: 1,
          maxItems: CIRCLE.months.length,
          items: { type: "string", enum: CIRCLE.months.map((month) => month.id) },
          description: "Month ids from website_get_circle, best first, each at most once.",
        },
      },
    },
    execute: ({ months }) => App.page.saveRanking(months),
  });

  actions.register({
    name: "find_swaps",
    description: "Find swaps that leave nobody worse off, and show the new order on the page. Call it only when the visitor asks for swaps and every ranking is in. Returns the new order, who swapped with whom, the month the visitor gets and the new version, or ok false with a reason. Does not lock anything.",
    effect: "write",
    inputSchema: NO_INPUT,
    execute: () => App.page.findSwaps(),
  });

  actions.register({
    name: "lock_order",
    description: "Make the new order final for the whole circle. It can't be undone. Call it only when the visitor asks to lock the order. In the turn you call it, first call website_get_circle and wait for its result: this needs its current version. The browser asks the visitor to confirm. Returns the final order, or ok false with a reason.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["expectedVersion"],
      properties: {
        expectedVersion: { type: "integer", minimum: 0, description: "The version from website_get_circle in this turn." },
      },
    },
    execute: (request) => App.page.lockOrder(request),
  });
}
