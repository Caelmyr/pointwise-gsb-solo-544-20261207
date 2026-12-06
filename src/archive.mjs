import { replay } from './journal.mjs';
const marker = 'creep-cushion/press/1';
const fields = ['move', 'travel', 'jump', 'memory', 'load'];
export function checksum(value) {
  let sum = 2166136261;
  for (const ch of JSON.stringify(value)) sum = Math.imul(sum ^ ch.charCodeAt(0), 16777619);
  return (sum >>> 0).toString(16).padStart(8, '0');
}
export function snapshot(journal) {
  const payload = { marker, material: journal.material, readings: journal.readings };
  return { ...payload, checksum: checksum(payload) };
}
export function restore(wire) {
  const { checksum: check, ...payload } = wire;
  if (payload.marker !== marker || check !== checksum(payload) || !Array.isArray(payload.readings)) throw new Error('Archive is not a press record');
  const rebuilt = replay(payload.material, payload.readings.map(record => record.move));
  if (!rebuilt.readings.every((record, index) => fields.every(field => record[field] === payload.readings[index][field]))) {
    throw new Error('Recorded readings disagree with the press history');
  }
  return rebuilt;
}
export function csv(journal) {
  return [fields.join(','), ...journal.readings.map(row => fields.map(field => row[field]).join(','))].join('\n') + '\n';
}
