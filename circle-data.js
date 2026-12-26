// The sample circle. Every name, amount and ranking here is made up.
// Replace it with your own circle, or load it from a server when you add one.

export const CIRCLE = {
  name: "Sample circle",
  contribution: "₦20,000",
  pot: "₦120,000",

  // Payout months, in calendar order. The ids are what the assistant passes around.
  months: [
    { id: "feb", short: "Feb", label: "February 2027" },
    { id: "mar", short: "Mar", label: "March 2027" },
    { id: "apr", short: "Apr", label: "April 2027" },
    { id: "may", short: "May", label: "May 2027" },
    { id: "jun", short: "Jun", label: "June 2027" },
    { id: "jul", short: "Jul", label: "July 2027" },
  ],

  // drew: the month each member got in the draw the circle already did.
  // sampleRanking: best month first. The page never shows one member's ranking to another.
  members: [
    { id: "amaka", name: "Amaka", drew: "feb", sampleRanking: ["may", "apr", "jun", "mar", "jul", "feb"] },
    { id: "bayo", name: "Bayo", drew: "mar", sampleRanking: ["jul", "jun", "may", "apr", "mar", "feb"] },
    { id: "chidi", name: "Chidi", drew: "apr", sampleRanking: ["feb", "apr", "mar", "may", "jun", "jul"] },
    { id: "dupe", name: "Dupe", drew: "may", sampleRanking: ["jun", "jul", "may", "apr", "mar", "feb"] },
    { id: "efe", name: "Efe", drew: "jun", sampleRanking: ["feb", "mar", "apr", "may", "jun", "jul"] },
    { id: "fatima", name: "Fatima", drew: "jul", sampleRanking: ["mar", "apr", "may", "feb", "jun", "jul"] },
  ],
};
