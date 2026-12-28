// Finds swaps that leave nobody worse off than the order they have now. Plain code, no AI.
// The method is called "top trading cycles" (Shapley and Scarf, 1974).

/**
 * Work out the new order.
 *
 * Each member still waiting points at whoever holds the best month left for them. Follow
 * the pointers and you always reach a loop. Everyone in the loop takes the month they
 * pointed at and leaves the table. Repeat until nobody is waiting. A member can always
 * point at their own month, so nobody can end up with one they like less.
 *
 * @param {string[]} members  Member ids.
 * @param {Object<string, string>} now  Member id to the month they have now.
 * @param {Object<string, string[]>} rankings  Member id to every month, best first.
 * @returns {{order: Object<string, string>, rings: string[][]}} The month each member
 *   gets, and each group that swaps. In a ring, each member takes the month the next one
 *   has, and the last takes the first one's.
 */
export function findSwapRings(members, now, rankings) {
  const holder = new Map(members.map((member) => [now[member], member]));
  const order = {};
  const rings = [];
  let waiting = [...members];

  while (waiting.length > 0) {
    const pointsAt = new Map();
    for (const member of waiting) {
      const best = rankings[member].find((month) => holder.has(month));
      pointsAt.set(member, holder.get(best));
    }

    const path = [];
    let next = waiting[0];
    while (!path.includes(next)) {
      path.push(next);
      next = pointsAt.get(next);
    }
    const ring = path.slice(path.indexOf(next));

    for (const member of ring) {
      order[member] = now[pointsAt.get(member)];
    }
    for (const member of ring) {
      holder.delete(now[member]);
    }
    waiting = waiting.filter((member) => !ring.includes(member));
    if (ring.length > 1) {
      rings.push(ring);
    }
  }
  return { order, rings };
}
