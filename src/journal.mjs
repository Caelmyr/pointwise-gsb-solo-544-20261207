import { initial, stroke } from './press.mjs';
export function create(material) {
  return { material, origin: initial(material), readings: [] };
}
export function current(journal) {
  return journal.readings.at(-1) ?? journal.origin;
}
export function write(journal, command) {
  const reading = stroke(journal.material, current(journal), command);
  return { ...journal, readings: [...journal.readings, reading] };
}
export function replay(material, commands) {
  if (!Array.isArray(commands) || commands.length > 200) throw new Error('Bad press history');
  return commands.reduce(write, create(material));
}
