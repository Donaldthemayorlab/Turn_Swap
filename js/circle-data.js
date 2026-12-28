// The sample circle on the front page. Every name, amount and ranking here is made up.
// Real circles are started on start.html and kept by the server (server/worker.js).
import { monthsFrom } from "./words.js";

export const SAMPLE = {
  name: "Sample circle",
  contribution: 20000,
  leavingRule: "Anyone who collects early and then stops paying owes the circle a fee.",
  months: monthsFrom("2027-02", 6),

  // month: when each member collects now. The page never shows one member's ranking to another.
  members: [
    { id: "amaka", name: "Amaka", month: "feb-2027" },
    { id: "bayo", name: "Bayo", month: "mar-2027" },
    { id: "chidi", name: "Chidi", month: "apr-2027" },
    { id: "dupe", name: "Dupe", month: "may-2027" },
    { id: "efe", name: "Efe", month: "jun-2027" },
    { id: "fatima", name: "Fatima", month: "jul-2027" },
  ],
  rankings: {
    amaka: ["may-2027", "apr-2027", "jun-2027", "mar-2027", "jul-2027", "feb-2027"],
    bayo: ["jul-2027", "jun-2027", "may-2027", "apr-2027", "mar-2027", "feb-2027"],
    chidi: ["feb-2027", "apr-2027", "mar-2027", "may-2027", "jun-2027", "jul-2027"],
    dupe: ["jun-2027", "jul-2027", "may-2027", "apr-2027", "mar-2027", "feb-2027"],
    efe: ["feb-2027", "mar-2027", "apr-2027", "may-2027", "jun-2027", "jul-2027"],
    fatima: ["mar-2027", "apr-2027", "may-2027", "feb-2027", "jun-2027", "jul-2027"],
  },
  swaps: null,
  version: 1,
};
