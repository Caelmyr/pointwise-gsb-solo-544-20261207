// Ticket case archive: carries the real press journal (the action ledger)
// together with the planned ticket, its executed prefix and the seal state.
// Integrity uses the same rule as the press archive: a checksum over the
// payload PLUS a full replay of every recorded movement, so a forged reading
// or a renamed/relabelled ticket is rejected even if the checksum is recomputed.
import { checksum } from './archive.mjs';
import { replay } from './journal.mjs';
import { MOVE_IDS, TICKET, ticketId } from './plan.mjs';

export const CASE_MARKER = 'creep-cushion/ticket-case/1';
const FIELDS = ['move', 'travel', 'jump', 'memory', 'load'];

export function buildTicketCase({ journal, plan, sequence, executedPrefix, sealed = false, sealNote = '', extra = {} }) {
  const commands = journal.readings.map(r => r.move);
  const payload = {
    marker: CASE_MARKER,
    kind: 'compression-ticket',
    material: journal.material,
    // The genuine first opening is always the Amber real hold.
    openingCommands: [...TICKET.firstCommands],
    commands,
    readings: journal.readings,
    plan: plan ? {
      id: plan.id ?? ticketId(sequence),
      sequence: [...(plan.sequence ?? sequence)],
      maxBeats: plan.limits?.maxBeats ?? null,
      peakLimit: plan.limits?.peakLimit ?? null,
    } : { id: ticketId(sequence), sequence: [...sequence] },
    executedPrefix: [...(executedPrefix ?? commands.slice(TICKET.firstCommands.length))],
    sealed: sealed === true,
    sealNote,
    ...extra,
  };
  return { ...payload, checksum: checksum(payload) };
}

export function restoreTicketCase(wire) {
  if (!wire || typeof wire !== 'object') throw new Error('Ticket case is not a record');
  const { checksum: check, ...payload } = wire;
  if (payload.marker !== CASE_MARKER) throw new Error('Archive is not a ticket case');
  if (check !== checksum(payload)) throw new Error('Ticket case checksum mismatch');
  if (!Array.isArray(payload.readings) || !Array.isArray(payload.commands)) throw new Error('Ticket case has no action ledger');

  // Full physical replay: every stored reading must equal the recomputed one.
  const rebuilt = replay(payload.material, payload.commands);
  if (rebuilt.readings.length !== payload.readings.length) throw new Error('Ticket ledger length disagrees with history');
  for (let i = 0; i < rebuilt.readings.length; i += 1) {
    for (const field of FIELDS) {
      if (rebuilt.readings[i][field] !== payload.readings[i][field]) {
        throw new Error('Ticket readings disagree with the real press history');
      }
    }
  }

  // The opening must be the shared genuine Amber first hold.
  const openingLen = (payload.openingCommands ?? TICKET.firstCommands).length;
  const opening = payload.commands.slice(0, openingLen);
  if (opening.join(',') !== [...TICKET.firstCommands].join(',')) {
    throw new Error('Ticket must start from the genuine Amber first hold');
  }

  const planned = payload.plan?.sequence ?? [];
  for (const move of planned) {
    if (!MOVE_IDS.includes(move)) throw new Error('Ticket plan contains an illegal action');
  }
  const prefix = payload.executedPrefix ?? payload.commands.slice(openingLen);
  if (prefix.length > planned.length) throw new Error('Executed prefix exceeds the ticket plan');
  prefix.forEach((move, i) => {
    if (move !== planned[i]) throw new Error('Executed actions do not match the planned ticket sequence');
  });
  // The executed prefix must equal the post-opening commands actually replayed.
  const realPrefix = payload.commands.slice(openingLen);
  if (realPrefix.join(',') !== prefix.join(',')) {
    throw new Error('Executed prefix disagrees with the action ledger');
  }

  const currentState = rebuilt.readings.at(-1) ?? rebuilt.origin;
  const complete = prefix.length === planned.length && planned.length > 0;
  const goal = complete &&
    Math.abs(currentState.travel - TICKET.goalTravel) < 1e-9 &&
    currentState.memory >= TICKET.minInternal - 1e-9;

  return {
    journal: rebuilt,
    material: payload.material,
    checksum: check,
    marker: payload.marker,
    plan: payload.plan,
    sequence: planned,
    executedPrefix: prefix,
    nextMove: prefix.length < planned.length ? planned[prefix.length] : null,
    complete,
    goalMet: goal,
    sealed: payload.sealed === true && goal, // a seal is only valid on a completed goal ticket
    sealNote: payload.sealNote ?? '',
    raw: wire,
  };
}

// A sealed ticket piece is the input to the three force seats.
export function sealPiece(caseRecord) {
  if (!caseRecord.sealed) throw new Error('Only a completed goal ticket can be sealed');
  const tail = caseRecord.journal.readings.at(-1);
  return {
    material: caseRecord.material,
    commands: caseRecord.commands,
    uStart: tail.memory,
    eEnd: tail.travel,
    checksum: caseRecord.checksum,
    ticketId: caseRecord.plan.id,
  };
}
