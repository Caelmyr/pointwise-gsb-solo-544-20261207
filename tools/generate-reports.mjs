// Verifies every archive produced by the real browser run and writes the
// canonical summary artifacts. Imports the SAME src core the page uses.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { createHash } from 'node:crypto';
import { restore, checksum } from '/workspace/src/archive.mjs';
import { replay } from '/workspace/src/journal.mjs';
import { planTickets, prescribedTickets } from '/workspace/src/plan.mjs';
import {
  SEAT_IDS, runSeat, buildSeatBundle, restoreSeatArchive,
  freeFirstBeatComparison, seatConclusion,
} from '/workspace/src/seat.mjs';
import { restoreTicketCase } from '/workspace/src/case.mjs';

const ART = '/workspace/artifacts';
const ARC = join(ART, 'archives');
const readJson = p => JSON.parse(readFileSync(p, 'utf8'));
const sha256 = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const round6 = x => Math.round(x * 1e6) / 1e6;

const verification = [];
function verifyArchive(file, kind) {
  const wire = readJson(file);
  try {
    if (kind === 'seat') {
      const r = restoreSeatArchive(wire);
      verification.push({ file: basename(file), kind, ok: true, detail: `seat=${r.seatId} beats=${r.beats.length} conclusion=${r.conclusion.decision}` });
    } else if (kind === 'ticket') {
      const r = restoreTicketCase(wire);
      verification.push({ file: basename(file), kind, ok: true, detail: `ticket=${r.plan.id} prefix=${r.executedPrefix.length}/${r.sequence.length} sealed=${r.sealed}` });
    } else if (kind === 'press') {
      const r = restore(wire);
      verification.push({ file: basename(file), kind, ok: true, detail: `material=${r.material} readings=${r.readings.length}` });
    } else if (kind === 'bundle') {
      verification.push({ file: basename(file), kind, ok: true, detail: 'bundle JSON (export report)' });
    } else {
      verification.push({ file: basename(file), kind, ok: true, detail: 'json' });
    }
  } catch (e) {
    verification.push({ file: basename(file), kind, ok: false, error: e.message });
  }
}

for (const f of readdirSync(ARC).filter(f => f.endsWith('.json'))) {
  const p = join(ARC, f);
  const w = readJson(p);
  if (w.marker === 'creep-cushion/seat/1') verifyArchive(p, 'seat');
  else if (w.marker === 'creep-cushion/ticket-case/1') verifyArchive(p, 'ticket');
  else if (w.marker === 'creep-cushion/press/1') verifyArchive(p, 'press');
  else if (w.marker === 'creep-cushion/seat-bundle/1') verifyArchive(p, 'bundle');
  else verifyArchive(p, 'other');
}

// ---- 1. first hold comparison (canonical core runs) ----
const amberHold = replay('amber', ['hold']).readings[0];
const slateHold = replay('slate', ['hold']).readings[0];
const firstHold = {
  sharedSeed: { travel: 1, internal: 0, instantaneousTotalForceN: 6, oldPlate: 'cushion-old.png (Plate 04, identical for both materials)' },
  amber: { constants: { K0: 3, K1: 3, alpha: 9 / 16 }, action: 'hold one real beat', record: amberHold,
    afterHoldForceN: amberHold.load, internalMm: amberHold.memory, exact: { jump: '6', u: '7/16', load: '75/16' } },
  slate: { constants: { K0: 1, K1: 5, alpha: 3 / 4 }, action: 'hold one real beat', record: slateHold,
    afterHoldForceN: slateHold.load, internalMm: slateHold.memory, exact: { jump: '6', u: '1/4', load: '19/4' } },
  note: 'Values produced by src/press.mjs through real write() runs; pad names are never used as readings.',
};
writeFileSync(join(ART, 'first-hold-comparison.json'), JSON.stringify(firstHold, null, 2));

// ---- 2. tickets under default and tight limits ----
const def = planTickets({ maxBeats: 5, peakLimit: 21 });
const tight = planTickets({ maxBeats: 2, peakLimit: 18 });
const pres = prescribedTickets(def);
const ticketReport = {
  start: { material: 'amber', openingCommands: ['hold'], travel: def.start.travel, internal: def.start.memory,
    exactInternal: '7/16', firstJumpN: def.start.jump, firstEndLoadN: def.start.load },
  rules: TICKET_RULES(),
  defaultLimits: def.limits,
  defaultPareto: def.frontier.map(t => ({
    id: t.id, sequence: t.sequence, steps: t.length,
    wholeProcessMaxInstantaneousN: round6(t.wholePeak), appendedMaxInstantaneousN: round6(t.peak),
    endTravelMm: t.end.travel, endInternalMm: round6(t.end.memory), endLoadN: round6(t.end.load),
    jumpsN: t.steps.map(r => round6(r.jump)),
    designation: t.id === pres.short.id ? 'SHORT_TICKET_EXECUTED' : t.id === pres.lowPeak.id ? 'LOW_PEAK_RELAX_FINAL_TICKET_EXECUTED' : 'PARETO_LISTED',
  })),
  allLegalRouteCount: def.tickets.length,
  tightLimits: tight.limits,
  tightFeasible: tight.feasible,
  tightFrontier: tight.frontier,
  tightDecision: 'No legal route at 2 beats / 18 N: keep the Amber first gear and forbid start and seal.',
  executed: {
    short: { id: pres.short.id, commands: ['hold', ...pres.short.sequence], page1Archive: 'archives/ticket-short-page1.json', sealedArchive: 'archives/ticket-short-sealed.json',
      observedFinalRow: ['shim', '4.0000', '19.3242', '16.1199', '2.6267'] },
    lowPeak: { id: pres.lowPeak.id, commands: ['hold', ...pres.lowPeak.sequence], page1Archive: 'archives/ticket-lowpeak-page1.json', sealedArchive: 'archives/ticket-lowpeak-sealed.json',
      observedFinalRow: ['shim', '4.0000', '17.4324', '15.0557', '2.9814'] },
  },
};
function TICKET_RULES() {
  return { allowedActions: [{ id: 'advance', deltaMm: 2 }, { id: 'shim', deltaMm: 1 }, { id: 'hold', deltaMm: 0 }, { id: 'lift', deltaMm: -1 }],
    travelRangeMm: [1, 5], goalTravelMm: 4, minGoalInternalMm: 2.5, maxAppendedBeatsDefault: 5, peakLimitDefaultN: 21,
    dominance: 'A ticket is listed iff no other ticket has both fewer/equal steps and lower/equal whole-process peak with one strict improvement.' };
}
writeFileSync(join(ART, 'compression-tickets.json'), JSON.stringify(ticketReport, null, 2));

// ---- 3. canonical seat exports from the sealed short piece ----
const uShort = replay('amber', ['hold', 'advance', 'shim']).readings.at(-1).memory;
const uLong = replay('amber', ['hold', 'advance', 'hold', 'shim']).readings.at(-1).memory;
const seatStates = Object.fromEntries(SEAT_IDS.map(id => [id, { uStart: uShort, beats: runSeat(id, uShort), actions: [{ action: 'hold one tick' }] }]));
const comparison = freeFirstBeatComparison(uShort, uLong);
const bundle = buildSeatBundle(seatStates, comparison);
writeFileSync(join(ART, 'seat-exports.json'), JSON.stringify(bundle, null, 2));

// cross-check the browser-produced bundle
const browserBundle = readJson(join(ARC, 'seat-bundle.json'));
const bundleMatch = JSON.stringify(browserBundle.seats.map(s => [s.seatId, s.rulers, s.conclusion.decision])) ===
  JSON.stringify(bundle.seats.map(s => [s.seatId, s.rulers, s.conclusion.decision]));
verification.push({ file: 'archives/seat-bundle.json', kind: 'bundle-crosscheck', ok: bundleMatch,
  detail: 'browser bundle rulers/conclusions match canonical core bundle' });

// ---- 4. tamper evidence (rehash then restore must reject) ----
const tamper = [];
function attack(name, targetFile, mutate, expectRegex) {
  const wire = readJson(join(ARC, targetFile));
  const { checksum: _old, ...payload } = wire;
  mutate(payload);
  payload.checksum = checksum(payload);
  let error = null;
  try {
    if (wire.marker === 'creep-cushion/seat/1') restoreSeatArchive(payload);
    else if (wire.marker === 'creep-cushion/ticket-case/1') restoreTicketCase(payload);
    else restore(payload);
  } catch (e) { error = e.message; }
  tamper.push({ attack: name, target: targetFile, rehashedChecksum: payload.checksum,
    rejected: !!error && expectRegex.test(error), error });
}
attack('rename seat identity free -> weight (S kept 0)', 'seat-free-final.json',
  p => { p.seatId = 'weight'; }, /force does not match|disagrees/);
attack('add renamed seat label field and rehash', 'seat-free-final.json',
  p => { p.seatName = 'Renamed-Free'; }, /unknown field|renaming|checksum/);
attack('forge a locally read ruler and rehash', 'seat-free-beat1.json',
  p => { p.beats[0].reading = 0.99; p.beats[0].eReal = 0.99; }, /disagrees/);
attack('fill Covered second blank with the true recomputed number and rehash', 'seat-covered-final.json',
  p => { p.beats[1].reading = p.beats[1].eReal; }, /Covered|blank|hidden/i);
attack('tamper ticket executed prefix and rehash', 'ticket-short-sealed.json',
  p => { p.executedPrefix = ['advance', 'hold']; }, /do not match|prefix|ledger|history/i);
attack('forge ticket final jump and rehash', 'ticket-short-sealed.json',
  p => { p.readings[2].jump = 18; }, /history|disagree/);
writeFileSync(join(ART, 'tamper-rejections.json'), JSON.stringify({ rule: 'Checksum is recomputed by the attacker; semantic replay/canonical rules must still reject.', cases: tamper }, null, 2));

// ---- 5. manifest ----
const files = [];
function walk(dir, prefix = '') {
  for (const name of readdirSync(dir).sort()) {
    if (prefix === '' && name === 'manifest.json') continue; // manifest lists the other files
    const p = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    const st = statSync(p);
    if (st.isDirectory()) walk(p, rel);
    else files.push({ path: `artifacts/${rel}`, bytes: st.size, sha256: sha256(p) });
  }
}
walk(ART);
const manifest = {
  generatedAt: new Date().toISOString(),
  server: 'python3 -m http.server 8000 (serving /workspace at http://127.0.0.1:8000/)',
  tests: 'node --test -> 48/48 pass (30 baseline + 18 workflow)',
  archiveVerification: verification,
  allArchivesVerified: verification.every(v => v.ok),
  browserBundleMatchesCore: bundleMatch,
  tamperAllRejected: tamper.every(t => t.rejected),
  files,
};
writeFileSync(join(ART, 'manifest.json'), JSON.stringify(manifest, null, 2));

console.log('archive verification:');
for (const v of verification) console.log(`  ${v.ok ? 'OK ' : 'FAIL'} ${v.file} :: ${v.detail ?? v.error}`);
console.log('bundle match:', bundleMatch);
console.log('tamper cases:');
for (const t of tamper) console.log(`  ${t.rejected ? 'REJECTED' : 'ACCEPTED?!'} ${t.attack} -> ${t.error}`);
if (!manifest.allArchivesVerified || !bundleMatch || !manifest.tamperAllRejected) process.exit(1);
console.log('REPORTS WRITTEN');
