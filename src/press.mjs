import { restingSpan, stock } from './stock.mjs';
export const moves = Object.freeze({ advance: 2, shim: 1, hold: 0, lift: -1 });
export function force(material, position, memory) {
  const { spring, branch } = stock(material);
  return (spring + branch) * position - branch * memory;
}
export function initial(material) {
  return { travel: 1, memory: 0, load: force(material, 1, 0) };
}
export function stroke(material, state, move) {
  if (!Object.hasOwn(moves, move)) throw new RangeError('Unknown press command');
  const travel = state.travel + moves[move];
  if (travel < 0 || travel > restingSpan) throw new RangeError('Travel is outside the press');
  const alpha = stock(material).memory;
  const jump = force(material, travel, state.memory);
  const memory = alpha * state.memory + (1 - alpha) * travel;
  return { travel, jump, memory, load: force(material, travel, memory), move };
}
