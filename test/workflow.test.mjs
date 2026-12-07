import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TICKET, planTickets, paretoFrontier, prescribedTickets, genuineOpening, ticketId,
} from '../src/plan.mjs';
import {
  SEATS, SEAT_IDS, seatBeat, runSeat, seatConclusion, buildSeatArchive,
  restoreSeatArchive, buildSeatBundle, freeFirstBeatComparison,
} from '../src/seat.mjs';
import { buildTicketCase, restoreTicketCase } from '../src/case.mjs';
import { checksum } from '../src/archive.mjs';
import { replay, write as writeJournal } from '../src/journal.mjs';

const DEFAULT_PLAN = planTickets({ maxBeats: 5, peakLimit: 21 });
const SHORT_SEQ = ['advance', 'shim'];
const LOWPEAK_SEQ = ['advance', 'hold', 'shim'];
const uShort = replay('amber', ['hold', 'advance', 'shim']).readings.at(-1).memory;
const uLong = replay('amber', ['hold', 'advance', 'hold', 'shim']).readings.at(-1).memory;

test('plan / genuine first gear is Amber after one real hold', () => {
  const opening = genuineOpening('amber');
  assert.equal(opening.readings.length, 1);
  const first = opening.readings[0];
  assert.deepEqual([first.travel, first.jump, first.memory, first.load], [1, 6, 7 / 16, 75 / 16]);
  assert.equal(DEFAULT_PLAN.start.memory, 7 / 16);
});

test('plan / default limits yield exactly the four Pareto tickets', () => {
  const ids = DEFAULT_PLAN.frontier.map(t => t.id);
  assert.deepEqual(ids, ['advance+shim', 'advance+hold+shim', 'advance+hold+hold+shim', 'shim+shim+hold+hold+shim']);
  const [short, low, t3, t4] = DEFAULT_PLAN.frontier;
  assert.equal(short.length, 2);
  assert.ok(Math.abs(short.wholePeak - 4947 / 256) < 1e-12);
  assert.ok(Math.abs(short.end.memory - 10759 / 4096) < 1e-12);
  assert.equal(low.length, 3);
  assert.ok(Math.abs(low.wholePeak - 71403 / 4096) < 1e-12);
  assert.ok(Math.abs(low.end.memory - 195391 / 65536) < 1e-12);
  assert.equal(t3.length, 4);
  assert.ok(Math.abs(t3.wholePeak - 267 / 16) < 1e-12);
  assert.equal(t4.length, 5);
  assert.ok(t4.wholePeak < 16.01);
  // every frontier ticket satisfies the hard goal
  for (const t of DEFAULT_PLAN.frontier) {
    assert.equal(t.end.travel, 4);
    assert.ok(t.end.memory >= 2.5 - 1e-9);
    assert.ok(t.steps.every(r => r.travel >= 1 && r.travel <= 5));
    assert.ok(t.steps.every(r => r.jump <= 21 + 1e-9));
  }
});

test('plan / prescribed short and relax-before-final low-peak tickets', () => {
  const { short, lowPeak } = prescribedTickets(DEFAULT_PLAN);
  assert.equal(short.id, 'advance+shim');
  assert.equal(lowPeak.id, 'advance+hold+shim');
  assert.ok(lowPeak.wholePeak < short.wholePeak);
});

test('plan / tightening to 2 beats and 18 N has no legal route and locks', () => {
  const tight = planTickets({ maxBeats: 2, peakLimit: 18 });
  assert.equal(tight.feasible, false);
  assert.equal(tight.locked, true);
  assert.deepEqual(tight.frontier, []);
  // the only 2-beat e=4 route is advance+shim and its peak is 19.324 > 18
  const loose2 = planTickets({ maxBeats: 2, peakLimit: 1e9 });
  const goal2 = loose2.tickets.filter(t => t.length === 2 && t.end.travel === 4);
  assert.deepEqual(goal2.map(t => t.id), ['advance+shim']);
  assert.ok(goal2[0].wholePeak > 18);
});

test('plan / u>=2.5 rule rejects the faster-but-weak ordering shim+advance', () => {
  const p = planTickets({ maxBeats: 2, peakLimit: 21 });
  assert.ok(!p.tickets.some(t => t.id === 'shim+advance'));
  // shim+advance reaches e=4 but only u=9751/4096 = 2.3806 < 2.50
  const weak = replay('amber', ['hold', 'shim', 'advance']);
  assert.equal(weak.readings.at(-1).travel, 4);
  assert.ok(weak.readings.at(-1).memory < 2.5);
});

test('seat / exact force-control beats for the short seal on three seats', () => {
  const free = runSeat('free', uShort);
  assert.ok(Math.abs(free[0].eInstant - 10759 / 8192) < 1e-12);
  assert.ok(Math.abs(free[0].uAfter - 32277 / 16384) < 1e-12);
  assert.ok(Math.abs(free[0].eReal - 32277 / 32768) < 1e-12);
  assert.ok(Math.abs(free[1].eReal - 96831 / 131072) < 1e-12);
  assert.equal(free[0].reading, free[0].eReal);
  assert.equal(free[1].reading, free[1].eReal);

  const weight = runSeat('weight', uShort);
  assert.ok(Math.abs(weight[0].eReal - 52757 / 32768) < 1e-12);
  assert.ok(Math.abs(weight[1].eReal - 191039 / 131072) < 1e-12);
  assert.equal(SEATS.weight.S, 3);

  const covered = runSeat('covered', uShort);
  assert.equal(covered[0].reading, covered[0].eReal);
  assert.equal(covered[1].reading, null);
  assert.equal(covered[1].covered, true);
  // physics underneath the cover is still really computed
  assert.ok(Math.abs(covered[1].eReal - 96831 / 131072) < 1e-12);
});

test('seat / signing rule: Free signs, Weight rejected over 1.10, Covered pending', () => {
  const free = seatConclusion('free', runSeat('free', uShort));
  assert.equal(free.decision, 'SIGNED'); assert.equal(free.signable, true);
  const weight = seatConclusion('weight', runSeat('weight', uShort));
  assert.equal(weight.decision, 'REJECTED_OVER_SHORT_RULER'); assert.equal(weight.signable, false);
  const covered = seatConclusion('covered', runSeat('covered', uShort));
  assert.equal(covered.decision, 'PENDING_COVERED'); assert.equal(covered.signable, false);
});

test('seat / low-peak long seal on Free first beat fails the short ruler', () => {
  const cmp = freeFirstBeatComparison(uShort, uLong);
  assert.equal(cmp.short.passes, true);
  assert.ok(Math.abs(cmp.short.beat.eReal - 32277 / 32768) < 1e-12);
  assert.equal(cmp.lowPeakLong.passes, false);
  assert.ok(Math.abs(cmp.lowPeakLong.beat.eReal - 586173 / 524288) < 1e-12);
  assert.ok(cmp.lowPeakLong.beat.eReal > 1.1);
});

test('seat / first-beat archive round trips on a narrow page readback', () => {
  const beats = [seatBeat('free', uShort, 1)];
  const archive = buildSeatArchive({ seatId: 'free', uStart: uShort, beats, source: { material: 'amber', commands: ['hold', 'advance', 'shim'] } });
  const restored = restoreSeatArchive(JSON.parse(JSON.stringify(archive)));
  assert.equal(restored.seatId, 'free');
  assert.equal(restored.beats.length, 1);
  assert.equal(restored.conclusion.decision, 'MISSING_READ');
});

test('seat / complete Free archive round trips and signs', () => {
  const beats = runSeat('free', uShort);
  const archive = buildSeatArchive({ seatId: 'free', uStart: uShort, beats });
  const restored = restoreSeatArchive(archive);
  assert.equal(restored.conclusion.decision, 'SIGNED');
  assert.deepEqual(restored.beats.map(b => b.reading), beats.map(b => b.reading));
});

test('seat / renaming the seat identity (even with rehashed checksum) is rejected', () => {
  const archive = buildSeatArchive({ seatId: 'free', uStart: uShort, beats: runSeat('free', uShort) });
  const { checksum: oldCheck, ...payload } = archive;
  payload.seatId = 'weight'; // swap Free -> Weight while keeping S=0 and Free readings
  payload.checksum = checksum(payload);
  assert.throws(() => restoreSeatArchive(payload), /force does not match|disagrees/);

  // A renamed/extra name field, even with a freshly recomputed checksum, is rejected.
  const named = { ...archive, seatName: 'Renamed-Free' };
  const namedPayload = { ...named }; delete namedPayload.checksum;
  namedPayload.checksum = checksum(namedPayload);
  assert.throws(() => restoreSeatArchive(namedPayload), /unknown field|renaming/i);

  // A legitimate archive still restores its canonical identity.
  const restored = restoreSeatArchive(archive);
  assert.equal(restored.seatId, 'free');
});

test('seat / falsifying a local ruler with recomputed checksum is rejected', () => {
  const archive = buildSeatArchive({ seatId: 'free', uStart: uShort, beats: runSeat('free', uShort) });
  const { checksum: _old, ...payload } = archive;
  payload.beats[0].reading = 0.99;
  payload.beats[0].eReal = 0.99;
  const rehashed = { ...payload, checksum: checksum(payload) };
  assert.throws(() => restoreSeatArchive(rehashed), /disagrees/);
});

test('seat / filling the Covered second blank with the true recomputed number is rejected', () => {
  const archive = buildSeatArchive({ seatId: 'covered', uStart: uShort, beats: runSeat('covered', uShort) });
  const { checksum: _old, ...payload } = archive;
  // Attacker fills the hidden read with the physically recomputed e and rehashes.
  payload.beats[1].reading = payload.beats[1].eReal;
  const rehashed = { ...payload, checksum: checksum(payload) };
  assert.throws(() => restoreSeatArchive(rehashed), /Covered|blank|hidden/i);
});

test('seat / unknown seat and third beat fail closed', () => {
  assert.throws(() => seatBeat('rose', 1, 1), /Unknown/);
  assert.throws(() => seatBeat('free', 1, 3), /two/);
});

test('seat / bundle carries two rulers or missing reads, local S, actions and conclusions', () => {
  const states = {
    free: { uStart: uShort, beats: runSeat('free', uShort), actions: [{ action: 'hold' }] },
    weight: { uStart: uShort, beats: runSeat('weight', uShort), actions: [] },
    covered: { uStart: uShort, beats: runSeat('covered', uShort), actions: [] },
  };
  const bundle = buildSeatBundle(states, freeFirstBeatComparison(uShort, uLong));
  assert.equal(bundle.seats.length, 3);
  const byId = Object.fromEntries(bundle.seats.map(s => [s.seatId, s]));
  assert.deepEqual(byId.free.rulers.map(x => Number(x.toFixed(4))), [0.985, 0.7388]);
  assert.equal(byId.weight.localForceN, 3);
  assert.deepEqual(byId.covered.rulers[0] == null ? null : Number(byId.covered.rulers[0].toFixed(4)), 0.985);
  assert.equal(byId.covered.rulers[1], null);
  assert.equal(byId.covered.conclusion.decision, 'PENDING_COVERED');
  assert.equal(bundle.comparison.lowPeakLong.passes, false);
  assert.deepEqual(SEAT_IDS, ['free', 'weight', 'covered']);
});

test('ticket case / page-one handoff reopens and continues to the short goal', () => {
  let journal = replay('amber', ['hold']);
  journal = writeStep(journal, 'advance');
  const page1 = buildTicketCase({
    journal, plan: DEFAULT_PLAN.tickets.find(t => t.id === 'advance+shim'),
    sequence: SHORT_SEQ, executedPrefix: ['advance'], sealed: false,
  });
  const reopened = restoreTicketCase(JSON.parse(JSON.stringify(page1)));
  assert.equal(reopened.complete, false);
  assert.equal(reopened.sealed, false);
  assert.equal(reopened.nextMove, 'shim');
  journal = reopened.journal;
  journal = writeStep(journal, reopened.nextMove);
  const sealedCase = buildTicketCase({
    journal, plan: DEFAULT_PLAN.tickets.find(t => t.id === 'advance+shim'),
    sequence: SHORT_SEQ, executedPrefix: SHORT_SEQ, sealed: true,
  });
  const sealed = restoreTicketCase(sealedCase);
  assert.equal(sealed.complete, true);
  assert.equal(sealed.goalMet, true);
  assert.equal(sealed.sealed, true);
  assert.equal(sealed.journal.readings.length, 3);
});

test('ticket case / low-peak handoff across pages executes hold then shim', () => {
  let journal = replay('amber', ['hold']);
  journal = writeStep(journal, 'advance'); // page one only executes one appended step
  const page1 = buildTicketCase({
    journal, plan: DEFAULT_PLAN.tickets.find(t => t.id === 'advance+hold+shim'),
    sequence: LOWPEAK_SEQ, executedPrefix: ['advance'],
  });
  let reopened = restoreTicketCase(page1);
  assert.equal(reopened.nextMove, 'hold');
  journal = writeStep(reopened.journal, 'hold');
  reopened = restoreTicketCase(buildTicketCase({
    journal, plan: DEFAULT_PLAN.tickets.find(t => t.id === 'advance+hold+shim'),
    sequence: LOWPEAK_SEQ, executedPrefix: ['advance', 'hold'],
  }));
  assert.equal(reopened.nextMove, 'shim');
  journal = writeStep(reopened.journal, 'shim');
  const finalCase = buildTicketCase({
    journal, plan: DEFAULT_PLAN.tickets.find(t => t.id === 'advance+hold+shim'),
    sequence: LOWPEAK_SEQ, executedPrefix: LOWPEAK_SEQ, sealed: true,
  });
  const sealed = restoreTicketCase(finalCase);
  assert.ok(sealed.sealed);
  assert.ok(Math.abs(sealed.journal.readings.at(-1).memory - uLong) < 1e-12);
});

test('ticket case / tampered plan prefix and forged readings are rejected', () => {
  const journal = replay('amber', ['hold', 'advance', 'shim']);
  const wire = buildTicketCase({ journal, sequence: SHORT_SEQ, executedPrefix: SHORT_SEQ, sealed: true });
  const { checksum: _c, ...payload } = wire;
  payload.executedPrefix = ['advance', 'hold']; // does not match plan / ledger
  payload.checksum = checksum(payload);
  assert.throws(() => restoreTicketCase(payload), /do not match|prefix|ledger|history/i);

  const wire2 = buildTicketCase({ journal, sequence: SHORT_SEQ, executedPrefix: SHORT_SEQ, sealed: true });
  const p2 = { ...wire2 }; delete p2.checksum;
  p2.readings[2].jump = 18;
  p2.checksum = checksum(p2);
  assert.throws(() => restoreTicketCase(p2), /history|disagree/);
});

// local helper mirroring the journal write API
function writeStep(journal, move) { return writeJournal(journal, move); }
