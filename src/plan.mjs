// Compression-ticket planner for the Creep Cushion press.
//
// A ticket starts from the SAME genuine first gear: the Amber cushion after
// one real hold beat from the shared seed (e = 1 mm, u = 0, F = 6 N).
// Every appended action is exactly one beat and is one of:
//   advance (+2 mm), shim (+1 mm), hold (0 mm), lift (-1 mm).
// Per beat the press core records the instantaneous jump force with the OLD
// internal ruler and then the post-hold state with u <- alpha*u + (1-alpha)*e.
import { current, replay } from './journal.mjs';
import { stroke } from './press.mjs';

export const TICKET = Object.freeze({
  material: 'amber',
  firstCommands: Object.freeze(['hold']), // the real Amber first hold = common first gear
  minTravel: 1,
  maxTravel: 5,
  goalTravel: 4,
  minInternal: 2.5,
  defaultMaxBeats: 5,
  defaultPeakLimit: 21,
  shortRulerLimit: 1.1, // mm, load-seat signing ruler
});

// Canonical command order used by the ticket desk and by exports.
export const TICKET_MOVES = Object.freeze([
  { id: 'advance', zh: '增 2 mm', delta: 2 },
  { id: 'shim', zh: '增 1 mm', delta: 1 },
  { id: 'hold', zh: '持住一拍', delta: 0 },
  { id: 'lift', zh: '减 1 mm', delta: -1 },
]);
export const MOVE_IDS = Object.freeze(TICKET_MOVES.map(m => m.id));

const EPS = 1e-9;

export function ticketId(sequence) {
  return sequence.join('+');
}

// The one genuine first opening every ticket is built from.
export function genuineOpening(material = TICKET.material) {
  return replay(material, [...TICKET.firstCommands]);
}

function withinTravel(travel) {
  return travel >= TICKET.minTravel - EPS && travel <= TICKET.maxTravel + EPS;
}

/**
 * Enumerate every legal ticket under the requested limits.
 *
 * @param {object} opts
 * @param {number} opts.maxBeats   maximum number of APPENDED beats (default 5)
 * @param {number} opts.peakLimit  maximum allowed instantaneous jump force (N)
 * @param {string} [opts.material]
 * @param {object} [opts.opening]  a journal whose current state is the first gear
 */
export function planTickets(opts = {}) {
  const maxBeats = Number.isFinite(opts.maxBeats) ? opts.maxBeats : TICKET.defaultMaxBeats;
  const peakLimit = Number.isFinite(opts.peakLimit) ? opts.peakLimit : TICKET.defaultPeakLimit;
  const material = opts.material ?? TICKET.material;
  const opening = opts.opening ?? genuineOpening(material);
  const first = current(opening);
  const start = { travel: first.travel, memory: first.memory, load: first.load, jump: first.jump ?? first.load };

  // BFS nodes carry the live press state and the realized step records.
  let layer = [{ state: { travel: start.travel, memory: start.memory }, sequence: [], steps: [] }];
  const tickets = [];

  for (let n = 1; n <= maxBeats; n += 1) {
    const nextLayer = [];
    for (const node of layer) {
      for (const move of MOVE_IDS) {
        let reading;
        try {
          reading = stroke(material, node.state, move);
        } catch {
          continue; // command outside the press span
        }
        if (!withinTravel(reading.travel)) continue;
        if (reading.jump > peakLimit + EPS) continue; // peak limit on instantaneous force

        const sequence = [...node.sequence, move];
        const steps = [...node.steps, reading];
        const peak = Math.max(...steps.map(r => r.jump));
        const wholePeak = Math.max(start.jump, ...steps.map(r => r.jump));
        const atGoal =
          Math.abs(reading.travel - TICKET.goalTravel) < EPS &&
          reading.memory >= TICKET.minInternal - EPS;

        const ticket = {
          id: ticketId(sequence),
          sequence,
          length: sequence.length,
          steps,
          end: { travel: reading.travel, memory: reading.memory, load: reading.load },
          peak, // max instantaneous force over the APPENDED beats
          wholePeak, // includes the genuine first-gear observation
          atGoal,
          legal: true,
        };
        if (atGoal) tickets.push(ticket);
        nextLayer.push({ state: { travel: reading.travel, memory: reading.memory }, sequence, steps });
      }
    }
    layer = nextLayer;
  }

  const frontier = paretoFrontier(tickets);
  return {
    material,
    limits: { maxBeats, peakLimit },
    start,
    tickets,
    frontier,
    feasible: tickets.length > 0,
    locked: tickets.length === 0,
  };
}

/**
 * Keep tickets whose (step count, whole-process max instantaneous force) pair is
 * not simultaneously dominated by another ticket. Minimise both coordinates;
 * dominance needs a strict improvement in at least one coordinate.
 */
export function paretoFrontier(tickets) {
  return tickets
    .filter(w => !tickets.some(o => o !== w &&
      o.length <= w.length + EPS &&
      o.wholePeak <= w.wholePeak + EPS &&
      (o.length < w.length - EPS || o.wholePeak < w.wholePeak - EPS)))
    .sort((a, b) => a.length - b.length || a.wholePeak - b.wholePeak || a.id.localeCompare(b.id));
}

// The two prescribed real runs, selected from the frontier by shape rather
// than by pad name.
export function prescribedTickets(plan) {
  const short = plan.frontier.find(t => t.length === Math.min(...plan.frontier.map(t => t.length))) ?? null;
  // Low-peak long ticket: a Pareto ticket whose penultimate action is a real
  // hold (relaxation) and whose final action lands on e = 4. Among those pick
  // the one with the smallest length, then the lowest peak.
  const relaxFinal = plan.frontier
    .filter(t => t.sequence.length >= 2 && t.sequence.at(-2) === 'hold' && t.sequence.at(-1) !== 'hold')
    .sort((a, b) => a.length - b.length || a.wholePeak - b.wholePeak);
  const lowPeak = relaxFinal[0] ?? null;
  return { short, lowPeak };
}

// Human readable Chinese/English action label.
export function moveLabel(id) {
  return TICKET_MOVES.find(m => m.id === id)?.zh ?? id;
}
