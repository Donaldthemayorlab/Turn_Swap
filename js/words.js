// How months, money and lists of names are written, on the page and on the server.

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const names = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * Consecutive payout months.
 *
 * @param {string} first  The first month, such as "2027-02".
 * @param {number} count  How many months.
 * @returns {{id: string, short: string, label: string}[]} Such as {id: "feb-2027",
 *   short: "Feb", label: "February 2027"}. The assistant passes the ids around.
 */
export function monthsFrom(first, count) {
  const [year, month] = first.split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const at = month - 1 + index;
    const name = MONTH_NAMES[at % 12];
    const inYear = year + Math.floor(at / 12);
    const short = name.slice(0, 3);
    return {
      id: `${short.toLowerCase()}-${inYear}`,
      // After a year the same names come round again, so say which year.
      short: count > 12 ? `${short} ${String(inYear).slice(2)}` : short,
      label: `${name} ${inYear}`,
    };
  });
}

/** 20000 becomes "₦20,000". */
export const naira = (amount) => `₦${amount.toLocaleString("en-GB")}`;

/** ["Bayo", "Dupe", "Efe"] becomes "Bayo, Dupe and Efe". */
export const listOf = (words) => names.format(words);
