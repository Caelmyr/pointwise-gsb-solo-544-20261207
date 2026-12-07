// Builds tampered archive files WITH freshly recomputed checksums (mutate first,
// hash once), to prove the app's semantic replay rejects them at the UI readback.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { checksum } from '/workspace/src/archive.mjs';

const ARC = '/workspace/artifacts/archives';
const OUT = '/workspace/artifacts/tamper';
mkdirSync(OUT, { recursive: true });
const read = n => JSON.parse(readFileSync(`${ARC}/${n}`, 'utf8'));

function tampered(name, target, mutate) {
  const wire = read(target);
  const { checksum: _old, ...payload } = wire;
  mutate(payload);
  payload.checksum = checksum(payload); // correct rehash over the mutated payload
  writeFileSync(`${OUT}/${name}`, JSON.stringify(payload, null, 2));
  console.log('wrote', name, 'checksum', payload.checksum);
}

tampered('tamper-seat-rename.json', 'seat-free-final.json', p => { p.seatId = 'weight'; });
tampered('tamper-seat-name-field.json', 'seat-free-final.json', p => { p.seatName = 'Renamed-Free'; });
tampered('tamper-seat-reading.json', 'seat-free-beat1.json', p => { p.beats[0].reading = 0.99; p.beats[0].eReal = 0.99; });
tampered('tamper-covered-fill.json', 'seat-covered-final.json', p => { p.beats[1].reading = p.beats[1].eReal; });
tampered('tamper-ticket-prefix.json', 'ticket-short-sealed.json', p => { p.executedPrefix = ['advance', 'hold']; });
tampered('tamper-ticket-jump.json', 'ticket-short-sealed.json', p => { p.readings[2].jump = 18; });
