// Independent fixed-force (load-controlled) recovery seats.
//
// The same completed Amber ticket seal is placed on each seat. Once the seat
// takes over, the external force S is fixed by the actual weights and the
// displacement is solved from the Amber branch model
//   F = K0 e + K1 (e - u) = 3 e + 3 (e - u) = 6 e - 3 u
// so that immediately:  e = (S + 3 u) / 6.
// After one real beat the internal ruler is advanced with the mandated
// creep recurrence (alpha = 3/4 towards the force equilibrium S/3):
//   u_next = S/3 + (3/4) (u - S/3)
// and the real post-beat ruler is solved again with the new u.
//
// The Covered seat physically hides the second ruler: that beat is still
// really executed, but its exported/archived reading stays null ("待补").
import { checksum } from './archive.mjs';
import { replay } from './journal.mjs';
import { TICKET } from './plan.mjs';

export const SEAT_MARKER = 'creep-cushion/seat/1';
export const SEAT_RULER_LIMIT = TICKET.shortRulerLimit; // 1.10 mm
const EPS = 1e-12;

export const SEATS = Object.freeze({
  free: {
    id: 'free',
    label: 'Free seat',
    zh: 'Free 定力座',
    S: 0,
    fixture: '无砝码 / 自由座',
    weights: 'S = 0 N（实际无载荷）',
    covered: false,
  },
  weight: {
    id: 'weight',
    label: 'Weight seat',
    zh: 'Weight 3 N 砝码座',
    S: 3,
    fixture: '3 N 实际砝码',
    weights: 'S = 3 N（固定砝码，约 0.306 kg @ g=9.81）',
    covered: false,
  },
  covered: {
    id: 'covered',
    label: 'Covered seat',
    zh: 'Covered 罩盖座',
    S: 0,
    fixture: '罩盖 + 0 N',
    weights: 'S = 0 N（尺面被罩盖）',
    covered: true,
  },
});
export const SEAT_IDS = Object.freeze(Object.keys(SEATS));
export const SEAT_ALPHA = 3 / 4;

export function seat(id) {
  const definition = SEATS[id];
  if (!definition) throw new RangeError(`Unknown force seat: ${id}`);
  return { ...definition };
}

// One real force-controlled beat. Pure: every displayed/exported number comes
// from this function so the UI can never substitute a name-based reading.
export function seatBeat(seatId, uBefore, count) {
  const definition = seat(seatId);
  if (!Number.isFinite(uBefore)) throw new RangeError('Seat needs a real internal ruler');
  if (!Number.isInteger(count) || count < 1 || count > 2) throw new RangeError('Each seat has exactly two one-beat readings');

  const S = definition.S;
  const eInstant = (S + 3 * uBefore) / 6;                 // immediate displacement on force takeover
  const uAfter = S / 3 + SEAT_ALPHA * (uBefore - S / 3); // one beat of real creep
  const eReal = (S + 3 * uAfter) / 6;                     // actual ruler after the beat

  const isCoveredSecond = definition.covered && count === 2;
  return {
    seatId: definition.id,
    count,
    S,
    uBefore,
    eInstant,
    uAfter,
    eReal,
    covered: isCoveredSecond,
    reading: isCoveredSecond ? null : eReal, // the locally read ruler; null while covered
  };
}

export function runSeat(seatId, uStart) {
  const first = seatBeat(seatId, uStart, 1);
  const second = seatBeat(seatId, first.uAfter, 2);
  return [first, second];
}

// Signing rule: both beats really read (Covered beat 2 may not be invented)
// and every real post-beat e is <= 1.10 mm.
export function seatConclusion(seatId, beats) {
  const definition = seat(seatId);
  const realized = Array.isArray(beats) ? beats : [];
  const coveredPending = definition.covered &&
    realized.some(b => b.count === 2 && b.covered === true && b.reading === null);
  const missing = realized.length < 2 || realized.some(b => b.reading === null || !Number.isFinite(b.eReal));
  const exceeded = realized
    .filter(b => Number.isFinite(b.eReal) && b.eReal > SEAT_RULER_LIMIT + EPS)
    .map(b => ({ count: b.count, eReal: b.eReal }));

  if (coveredPending) {
    return {
      decision: 'PENDING_COVERED',
      decisionZh: '罩读缺测·待补（Covered 第二拍已做，末读留空）',
      signable: false,
      signed: false,
      reasons: ['Covered 第二拍已真实执行，但实尺被罩盖，末读留空待补；补读必须来自真实开盖测量，不得补数。'],
      exceeded,
    };
  }
  if (missing) {
    return { decision: 'MISSING_READ', decisionZh: '读数不全·不能签座', signable: false, signed: false, reasons: ['两拍未全部真实读到。'], exceeded };
  }
  if (exceeded.length) {
    return {
      decision: 'REJECTED_OVER_SHORT_RULER',
      decisionZh: '短尺超限·拒签（实 e > 1.10 mm）',
      signable: false,
      signed: false,
      reasons: [`实尺 ${exceeded.map(x => x.eReal.toFixed(4)).join('、')} mm 超过短尺上限 ${SEAT_RULER_LIMIT.toFixed(2)} mm。`],
      exceeded,
    };
  }
  return {
    decision: 'SIGNED',
    decisionZh: '两尺合格·签座通过',
    signable: true,
    signed: true,
    reasons: [`两拍实尺 ${realized.map(b => b.eReal.toFixed(4)).join(' / ')} mm，均 ≤ ${SEAT_RULER_LIMIT.toFixed(2)} mm，准予签座。`],
    exceeded: [],
  };
}

// Comparison used by the final paragraph: the low-peak long ticket's completed
// seal, on the Free seat, first beat, against the short ticket's seal.
export function freeFirstBeatComparison(uShortSeal, uLowPeakSeal) {
  const shortBeat = seatBeat('free', uShortSeal, 1);
  const longBeat = seatBeat('free', uLowPeakSeal, 1);
  return {
    limit: SEAT_RULER_LIMIT,
    short: { uStart: uShortSeal, beat: shortBeat, passes: shortBeat.eReal <= SEAT_RULER_LIMIT + EPS },
    lowPeakLong: { uStart: uLowPeakSeal, beat: longBeat, passes: longBeat.eReal <= SEAT_RULER_LIMIT + EPS },
  };
}

function canonicalBeat(b) {
  // Strip any non-canonical fields so replayed archives compare exactly.
  return {
    seatId: b.seatId, count: b.count, S: b.S,
    uBefore: b.uBefore, eInstant: b.eInstant, uAfter: b.uAfter, eReal: b.eReal,
    covered: b.covered === true, reading: b.reading === null ? null : b.reading,
  };
}

export function buildSeatArchive({ seatId, uStart, beats, source = null, actions = [] }) {
  const definition = seat(seatId);
  if (!Array.isArray(beats) || beats.length < 1 || beats.length > 2) throw new RangeError('Seat archive needs 1 or 2 realized beats');
  const canonical = beats.map(canonicalBeat);
  const payload = {
    marker: SEAT_MARKER,
    kind: 'force-seat',
    seatId: definition.id,
    S: definition.S, // canonical local fixed force, bound to the seat identity
    uStart,
    source, // { material, commands, digest? } of the sealed ticket piece
    beats: canonical,
    actions,
    status: canonical.length === 2 ? 'complete' : 'beat1-saved',
  };
  return { ...payload, checksum: checksum(payload) };
}

// Strict readback: checksum alone is never enough. The whole beat sequence is
// recomputed from the canonical seat force and the sealed u, and every stored
// field must agree; the Covered second reading is canonically null.
export function restoreSeatArchive(wire) {
  if (!wire || typeof wire !== 'object') throw new Error('Seat archive is not a record');
  const { checksum: check, ...payload } = wire;
  if (payload.marker !== SEAT_MARKER) throw new Error('Archive is not a force-seat record');
  if (check !== checksum(payload)) throw new Error('Seat archive checksum mismatch');

  // The seat identity is the canonical seatId bound to a fixed fixture force.
  // Any extra name/label/identity field is a rename attempt and is rejected
  // even when the attacker recomputes the checksum.
  const knownKeys = new Set(['marker', 'kind', 'seatId', 'S', 'uStart', 'source', 'beats', 'actions', 'status']);
  for (const key of Object.keys(payload)) {
    if (!knownKeys.has(key)) {
      throw new Error(`Seat archive carries an unknown field "${key}": changing or renaming the seat is rejected`);
    }
  }

  const definition = SEATS[payload.seatId];
  if (!definition) throw new Error('Unknown seat identity');
  if (payload.S !== definition.S) throw new Error('Seat force does not match the fixed local fixture (seat rename rejected)');
  if (!Number.isFinite(payload.uStart)) throw new Error('Seat archive missing sealed internal ruler');
  if (!Array.isArray(payload.beats) || payload.beats.length < 1 || payload.beats.length > 2) {
    throw new Error('Seat archive must contain one or two real beats');
  }

  // Bind the piece to its genuine press history when a source is supplied.
  if (payload.source && Array.isArray(payload.source.commands)) {
    const rebuilt = replay(payload.source.material ?? 'amber', payload.source.commands);
    const tail = rebuilt.readings.at(-1) ?? rebuilt.origin;
    if (Math.abs(tail.memory - payload.uStart) > 0) {
      throw new Error('Seat source seal internal ruler disagrees with its press history');
    }
  }

  let u = payload.uStart;
  for (let i = 0; i < payload.beats.length; i += 1) {
    const count = i + 1;
    const expected = canonicalBeat(seatBeat(definition.id, u, count));
    const stored = canonicalBeat(payload.beats[i]);
    if (stored.count !== count) throw new Error('Seat beat counter is out of order');
    if (definition.covered && count === 2) {
      if (stored.reading !== null || stored.covered !== true) {
        throw new Error('Covered second ruler is physically hidden: the blank reading must stay empty and pending');
      }
    }
    for (const field of Object.keys(expected)) {
      if (expected[field] !== stored[field]) {
        if (field === 'reading' && expected.reading === null) {
          throw new Error('Covered ruler cannot be filled with a recomputed or forged number');
        }
        throw new Error(`Seat reading disagrees with the real force-control beat (${field})`);
      }
    }
    u = expected.uAfter;
  }

  return { ...payload, beats: payload.beats.map(canonicalBeat), conclusion: seatConclusion(definition.id, payload.beats) };
}

// Portable export of the three independent seats: the two rulers (or the
// missing Covered read), the local fixed force, the actions and the conclusion.
export function buildSeatBundle(seatStates, comparison = null) {
  const seats = SEAT_IDS.map(id => {
    const state = seatStates[id];
    const beats = state?.beats ?? [];
    const conclusion = seatConclusion(id, beats);
    return {
      seatId: id,
      label: SEATS[id].label,
      zh: SEATS[id].zh,
      localForceN: SEATS[id].S,
      fixture: SEATS[id].fixture,
      weights: SEATS[id].weights,
      uStart: state?.uStart ?? null,
      rulers: [0, 1].map(i => beats[i] ? (beats[i].reading === undefined ? null : beats[i].reading) : null),
      beats: beats.map(canonicalBeat),
      actions: state?.actions ?? [],
      conclusion,
    };
  });
  return {
    marker: 'creep-cushion/seat-bundle/1',
    generatedAt: new Date().toISOString(),
    rulerLimitMm: SEAT_RULER_LIMIT,
    recurrence: 'u_next = S/3 + (3/4)(u - S/3); e = (S + 3u)/6',
    seats,
    comparison,
  };
}
