import { stock } from './stock.mjs';
export const pans = ['free', 'weight', 'covered'];
export function fixture(pan) {
  if (!pans.includes(pan)) throw new RangeError('Unknown recovery seat');
  return { pan, targetLoad: pan === 'weight' ? 3 : 0, hidden: pan === 'covered' };
}
export function shift(material, internal, load) {
  const { spring, branch } = stock(material);
  return (load + branch * internal) / (spring + branch);
}
export function release(material, internal, pan, count) {
  if (!Number.isInteger(count) || count < 1 || count > 2) throw new RangeError('Recovery has two readings');
  const { targetLoad, hidden } = fixture(pan);
  return { pan, count, load: targetLoad, reading: hidden && count === 2 ? null : shift(material, internal, targetLoad) };
}
