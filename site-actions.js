// What the assistant can do on this page. Each action calls the same method the page's own
// buttons use, so the rules live in js/app.js and nowhere else.
import { App } from "./js/app.js";

const NO_INPUT = { type: "object", properties: {}, additionalProperties: false };

export function registerActions(actions) {
  const months = App.page.view.months.map((month) => month.id);

  actions.register({
    name: "get_circle",
    description: "Read the circle: the months, who collects when, whose ranking is in, the visitor's own ranking, the swaps and who still has to answer, the version, and how the site stays fair. The stage is ranking, then answering while a swap waits for a yes or no, then final. Changes nothing. Call it before answering about the circle, and again in each turn that needs it: the visitor can also use the page.",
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
          enum: months,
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
          maxItems: months.length,
          items: { type: "string", enum: months },
          description: "Month ids from website_get_circle, best first, each at most once.",
        },
      },
    },
    execute: ({ months }) => App.page.saveRanking(months),
  });

  actions.register({
    name: "find_swaps",
    description: "Find swaps that leave nobody worse off, and show them on the page. Call it only when the visitor asks for swaps and every ranking is in. Returns who would swap with whom, what it means for the visitor and the new version, or ok false with a reason. Nothing is final until everyone in a swap says yes.",
    effect: "write",
    inputSchema: NO_INPUT,
    execute: () => App.page.findSwaps(),
  });

  actions.register({
    name: "answer_swap",
    description: "Send the visitor's own yes or no to the swap they were offered. The last yes makes the swap final and one no cancels it, and neither can be undone. Call it only when the visitor says yes or no to the swap. In the turn you call it, first call website_get_circle and wait for its result: this needs its current version. The browser asks the visitor to confirm. Returns what happened, or ok false with a reason.",
    effect: "irreversible",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["agree", "expectedVersion"],
      properties: {
        agree: { type: "boolean", description: "True when the visitor says yes to the swap, false when they say no." },
        expectedVersion: { type: "integer", minimum: 0, description: "The version from website_get_circle in this turn." },
      },
    },
    execute: (request) => App.page.answerSwap(request),
  });
}
