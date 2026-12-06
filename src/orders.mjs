import { current } from './journal.mjs';
import { moves, stroke } from './press.mjs';
import { restingSpan } from './stock.mjs';
export function forecast(journal) {
  const now = current(journal);
  return Object.entries(moves).flatMap(([move, amount]) => {
    const travel = now.travel + amount;
    return travel >= 0 && travel <= restingSpan ? [stroke(journal.material, now, move)] : [];
  });
}
