import { stockPlate } from './stock.mjs';
export const palette = { background: '#e9e8de', rail: '#465b56', mat: '#e4a554', base: '#7b9186', ink: '#242e2a' };
export function geometry(travel) {
  return { deck: 121, cap: 65 + 8 * travel, center: 153, cushionWidth: 96 + 7 * travel };
}
export function image(canvas, travel = stockPlate().position) {
  const context = canvas.getContext('2d');
  const { deck, cap, center, cushionWidth } = geometry(travel);
  context.fillStyle = palette.background;
  context.fillRect(0, 0, 306, 150);
  context.strokeStyle = '#c8ccc0';
  context.lineWidth = 1;
  for (let i = 12; i < 300; i += 15) {
    context.beginPath(); context.moveTo(i, 0); context.lineTo(i, 150); context.stroke();
  }
  context.fillStyle = palette.rail;
  context.fillRect(50, 20, 5, 106); context.fillRect(251, 20, 5, 106);
  context.fillRect(50, 16, 206, 7); context.fillRect(center - 6, 21, 12, cap - 21);
  context.fillStyle = palette.mat;
  context.fillRect(center - cushionWidth / 2, cap + 8, cushionWidth, Math.max(3, deck - cap - 8));
  context.fillStyle = palette.rail;
  context.fillRect(center - 77, cap, 154, 8); context.fillRect(27, deck, 252, 7);
  context.fillStyle = palette.base;
  context.fillRect(60, deck + 7, 186, 6);
  context.fillStyle = palette.ink;
  for (let j = 32; j <= 108; j += 10) context.fillRect(267, j, j % 20 === 2 ? 17 : 9, 1);
  return canvas;
}
