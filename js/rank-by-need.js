// Turns "I need the money by May" into a ranking. No AI here either: a month that comes too
// late must never end up above one that comes in time.

/**
 * Rank the payout months for someone who needs the money by one of them.
 *
 * @param {string[]} months  The circle's month ids, in calendar order.
 * @param {string} needed  The id of the month the money is needed by.
 * @returns {string[]} Every month id, best first: the needed month, the earlier months from
 *   the nearest back, then the later months from the nearest on.
 */
export function rankByNeed(months, needed) {
  const inTime = months.indexOf(needed) + 1;
  return [...months.slice(0, inTime).reverse(), ...months.slice(inTime)];
}
