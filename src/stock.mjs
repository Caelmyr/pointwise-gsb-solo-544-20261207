const paints = {
  amber: { name: 'Amber', spring: 3, branch: 3, memory: 9 / 16 },
  slate: { name: 'Slate', spring: 1, branch: 5, memory: 3 / 4 },
};
export const stocks = Object.freeze(Object.keys(paints));
export const restingSpan = 6;
export function stock(name) {
  if (!stocks.includes(name)) throw new RangeError('Unknown cushion');
  return { ...paints[name] };
}
export function stockPlate() {
  return { position: 1, load: 6, span: restingSpan, date: 'Plate 04' };
}
