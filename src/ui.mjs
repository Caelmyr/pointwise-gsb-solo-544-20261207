import { csv, restore, snapshot } from './archive.mjs';
import { create, current, write } from './journal.mjs';
import { forecast } from './orders.mjs';
import { image } from './plate.mjs';
import { release } from './weigh.mjs';
import {
  TICKET, moveLabel, planTickets, prescribedTickets, ticketId, genuineOpening,
} from './plan.mjs';
import {
  SEAT_IDS, SEATS, buildSeatArchive, buildSeatBundle, freeFirstBeatComparison,
  restoreSeatArchive, seatBeat, seatConclusion,
} from './seat.mjs';
import { buildTicketCase, restoreTicketCase } from './case.mjs';

const el = id => document.getElementById(id);
const value = number => (Number.isFinite(number) ? number.toFixed(4) : '—');
const stamp = () => new Date().toLocaleTimeString('zh-CN', { hour12: false });

let journal = create('amber');
let legacySeatReads = 0;

// ---- work log (real actions across the new desks) ----
const workLog = [];
function logWork(text) {
  workLog.push({ time: stamp(), text });
  const list = el('work-log');
  if (!list) return;
  list.querySelector('.muted')?.remove();
  const li = document.createElement('li');
  li.textContent = `[${workLog.at(-1).time}] ${text}`;
  list.append(li);
  while (list.children.length > 120) list.firstChild.remove();
}

function status(node, message, kind = '') {
  if (!node) return;
  node.textContent = message;
  node.classList.toggle('ok', kind === 'ok');
  node.classList.toggle('bad', kind === 'bad');
}

function share(url, name) {
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function send(contents, name, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  share(url, name);
}
function downloadJson(obj, name) {
  send(JSON.stringify(obj, null, 2), name, 'application/json');
}
function readFile(file) {
  return file.text().then(text => JSON.parse(text));
}

// ============ original press rendering ============
function render() {
  const record = current(journal);
  el('travel').value = value(record.travel);
  el('jump').value = value(record.jump ?? record.load);
  el('load').value = value(record.load);
  el('internal').value = value(record.memory);
  image(el('plate'), record.travel);
  el('forecast').replaceChildren(...forecast(journal).map(shot => {
    const row = document.createElement('li');
    row.textContent = `${shot.move} → ${value(shot.travel)} mm, jump ${value(shot.jump)} N`;
    return row;
  }));
  el('rows').replaceChildren(...journal.readings.map(r => {
    const tr = document.createElement('tr');
    for (const cell of [r.move, value(r.travel), value(r.jump), value(r.load), value(r.memory)]) {
      const td = document.createElement('td'); td.textContent = cell; tr.append(td);
    }
    return tr;
  }));
}

function resetLegacySeat() {
  legacySeatReads = 0;
  el('receiver').value = '';
  el('measure').disabled = false;
}

el('mount').onclick = () => {
  journal = create(el('stock').value);
  status(el('press-status'), 'Fresh cushion seated / 新垫就位。', 'ok');
  resetLegacySeat(); render();
  logWork(`压机新垫就位：${el('stock').value}`);
};
for (const button of el('commands').querySelectorAll('button')) {
  button.onclick = () => {
    try {
      journal = write(journal, button.dataset.move);
      const r = current(journal);
      status(el('press-status'), `Recorded stroke ${journal.readings.length}: ${button.dataset.move} e=${value(r.travel)} jump=${value(r.jump)}N 末力=${value(r.load)}N u=${value(r.memory)}`, 'ok');
      resetLegacySeat(); render();
      logWork(`压机真实动作 ${button.dataset.move}（第 ${journal.readings.length} 行台账）`);
    } catch (error) {
      status(el('press-status'), error.message, 'bad');
    }
  };
}
el('pan').onchange = resetLegacySeat;
el('measure').onclick = () => {
  const reading = release(journal.material, current(journal).memory, el('pan').value, ++legacySeatReads);
  el('receiver').value = reading.reading === null ? 'Covered' : `${value(reading.reading)} mm`;
  el('measure').disabled = legacySeatReads === 2;
};
el('legacy').onclick = () => {
  const old = document.createElement('canvas'); old.width = 306; old.height = 150;
  share(image(old).toDataURL('image/png'), 'cushion-old.png');
  logWork('导出原页旧侧照 PNG：cushion-old.png');
};
el('frame').onclick = () => {
  share(el('plate').toDataURL('image/png'), 'cushion-current.png');
  logWork('导出当前实拍板图 PNG：cushion-current.png');
};
el('table').onclick = () => send(csv(journal), 'press-log.csv', 'text/csv');
el('save').onclick = () => {
  downloadJson(snapshot(journal), 'press-record.json');
  logWork(`保存压机原档 press-record.json（${journal.readings.length} 行，checksum 保护）`);
};

// ============ first-hold duel ============
function runDuel(material) {
  const run = write(create(material), 'hold'); // exactly one real hold beat from the shared seed
  const rec = current(run);
  return { material, record: rec };
}
function renderDuel(results) {
  const tbody = el('duel-rows');
  if (!results.length) return;
  tbody.replaceChildren(...results.map(({ material, record: r }) => {
    const tr = document.createElement('tr');
    const cells = [
      SEATS ? material === 'amber' ? 'Amber（K0=3,K1=3,α=9/16）' : 'Slate（K0=1,K1=5,α=3/4）' : material,
      'hold 真实持一拍',
      value(r.travel), value('0.0000'), value(r.jump), value(r.memory), value(r.load),
    ];
    cells.forEach((text, i) => {
      const td = document.createElement('td'); td.textContent = text;
      if (i === 4) td.title = `exact jump ${r.jump}`;
      if (i === 5) td.title = `exact u ${r.memory}`;
      if (i === 6) td.title = `exact end load ${r.load}`;
      tr.append(td);
    });
    return tr;
  }));
}
el('duel-amber').onclick = () => {
  const r = runDuel('amber'); renderDuel([r]);
  status(el('duel-status'), `Amber 真持一拍：瞬时力 ${value(r.record.jump)} N（旧 u=0），拍后内尺 u=${value(r.record.memory)} mm，真后力 ${value(r.record.load)} N。`, 'ok');
  logWork(`Amber 真实持一拍：末力 ${value(r.record.load)} N，u=${value(r.record.memory)}`);
};
el('duel-slate').onclick = () => {
  const r = runDuel('slate'); renderDuel([r]);
  status(el('duel-status'), `Slate 真持一拍：瞬时力 ${value(r.record.jump)} N（旧 u=0），拍后内尺 u=${value(r.record.memory)} mm，真后力 ${value(r.record.load)} N。`, 'ok');
  logWork(`Slate 真实持一拍：末力 ${value(r.record.load)} N，u=${value(r.record.memory)}`);
};
el('duel-all').onclick = () => {
  const results = [runDuel('amber'), runDuel('slate')];
  renderDuel(results);
  const [a, s] = results.map(x => x.record);
  status(el('duel-status'),
    `共同起点 e=1、u=0、瞬时总力均为 6.0000 N。真持一拍后：Amber 真后力 ${value(a.load)} N、内尺 ${value(a.memory)} mm；Slate 真后力 ${value(s.load)} N、内尺 ${value(s.memory)} mm。读数来自各自真实动作，不以垫名代替。`, 'ok');
  logWork('两料分别真实持一拍并完成比较');
};

// ============ compression ticket desk ============
let plan = planTickets({ maxBeats: TICKET.defaultMaxBeats, peakLimit: TICKET.defaultPeakLimit });
let selectedId = null;
let ticket = { planTicket: null, sequence: [], prefix: [], phase: 'idle', sealedPayload: null };

function limitsFromInputs() {
  const maxBeats = Number(el('plan-max-beats').value);
  const peakLimit = Number(el('plan-peak').value);
  if (!Number.isInteger(maxBeats) || maxBeats < 1 || maxBeats > 8) throw new Error('拍数上限需为 1–8 的整数');
  if (!Number.isFinite(peakLimit) || peakLimit <= 0 || peakLimit > 100) throw new Error('峰值上限需为 0–100 N 的正数');
  return { maxBeats, peakLimit };
}

function renderPlanList() {
  const box = el('plan-list');
  box.replaceChildren();
  el('ticket-lock').hidden = plan.feasible;
  if (!plan.feasible) {
    const p = document.createElement('p');
    p.className = 'bad status-line';
    p.textContent = `当前限额（最多 ${plan.limits.maxBeats} 拍、峰值 ≤ ${plan.limits.peakLimit} N）下没有合法路线：保 Amber 真首档（e=1, u=${value(plan.start.memory)}），禁止开工与签封。`;
    box.append(p);
  }
  const prescribed = prescribedTickets(plan);
  for (const t of plan.frontier) {
    const label = document.createElement('label');
    label.className = 'plan-card' + (selectedId === t.id ? ' selected' : '');
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'ticket-choice'; radio.value = t.id;
    radio.checked = selectedId === t.id;
    radio.setAttribute('aria-label', `工单 ${t.id}，${t.length} 工步，峰值 ${t.wholePeak.toFixed(4)} 牛`);
    radio.addEventListener('change', () => { selectedId = t.id; renderPlanList(); renderTicketControls(); });
    const title = document.createElement('div'); title.className = 'pc-title';
    title.append(document.createTextNode(t.sequence.map(moveLabel).join(' → ')));
    if (prescribed.short && t.id === prescribed.short.id) {
      const tag = document.createElement('span'); tag.className = 'tag'; tag.textContent = '最短工票 short'; title.append(tag);
    }
    if (prescribed.lowPeak && t.id === prescribed.lowPeak.id) {
      const tag = document.createElement('span'); tag.className = 'tag low'; tag.textContent = '低峰·先松弛再末步'; title.append(tag);
    }
    const seq = document.createElement('div'); seq.className = 'pc-seq'; seq.textContent = t.id;
    const meta = document.createElement('div'); meta.className = 'pc-meta';
    for (const spanText of [
      `工步数 ${t.length}`,
      `全过程最大瞬时力 ${t.wholePeak.toFixed(4)} N（追加峰 ${t.peak.toFixed(4)}）`,
      `末 e=${value(t.end.travel)} mm`,
      `末 u=${value(t.end.memory)} mm`,
      `各跳 ${t.steps.map(r => r.jump.toFixed(3)).join(' / ')} N`,
    ]) {
      const s = document.createElement('span'); s.textContent = spanText; meta.append(s);
    }
    label.append(radio, title, seq, meta);
    box.append(label);
  }
  renderTicketControls();
}

function renderTicketControls() {
  const hasSelection = !!selectedId && plan.frontier.some(t => t.id === selectedId);
  const running = ticket.phase === 'running';
  // Start is an explicit (re)start from the same genuine first opening; the
  // handler rebuilds the journal, so starting another work order on this page
  // is safe (already-saved archives remain on disk).
  el('ticket-start').disabled = !hasSelection;
  el('ticket-step').disabled = !running || ticket.prefix.length >= ticket.sequence.length;
  el('ticket-seal').disabled = !(ticket.phase === 'complete');
  el('ticket-save').disabled = ticket.phase === 'idle';
  renderProgress();
}

function renderProgress() {
  const ol = el('ticket-progress');
  ol.replaceChildren();
  if (!ticket.sequence.length) {
    const li = document.createElement('li'); li.className = 'muted'; li.textContent = '尚未选单。'; ol.append(li); return;
  }
  const opening = document.createElement('li');
  opening.className = 'done'; opening.textContent = `真首开 hold @e=1（u=7/16=0.4375）`;
  ol.append(opening);
  ticket.sequence.forEach((move, i) => {
    const li = document.createElement('li');
    const done = i < ticket.prefix.length;
    const isNext = i === ticket.prefix.length && ticket.phase === 'running';
    li.className = done ? 'done' : isNext ? 'next' : '';
    const rec = ticket.planTicket?.steps?.[i];
    li.textContent = `${i + 1}. ${moveLabel(move)}（${move}）${done ? ' ✓' : isNext ? ' ← 下一步' : ''}${rec ? ` · jump ${rec.jump.toFixed(3)}` : ''}`;
    ol.append(li);
  });
  if (ticket.phase === 'sealed') {
    const li = document.createElement('li'); li.className = 'done'; li.textContent = '已签封 封件 ✓'; ol.append(li);
  }
}

el('plan-run').onclick = () => {
  try {
    const limits = limitsFromInputs();
    plan = planTickets(limits);
    selectedId = null;
    ticket = { planTicket: null, sequence: [], prefix: [], phase: 'idle', sealedPayload: null };
    renderPlanList(); render();
    status(el('ticket-status'), plan.feasible
      ? `列出 ${plan.frontier.length} 张 Pareto 工单（全部 ${plan.tickets.length} 条合法路线中）。请点选一票。`
      : '当前限额无合法路线，已保首档并锁定开工/签封。', plan.feasible ? 'ok' : 'bad');
    logWork(`重新列单：maxBeats=${limits.maxBeats} peak≤${limits.peakLimit}，Pareto ${plan.frontier.length} 张`);
  } catch (error) {
    status(el('ticket-status'), error.message, 'bad');
  }
};
el('plan-tight').onclick = () => {
  el('plan-max-beats').value = 2; el('plan-peak').value = 18;
  el('plan-run').click();
  logWork('应用收紧限额 2 拍 / 18 N');
};

el('ticket-start').onclick = () => {
  const t = plan.frontier.find(x => x.id === selectedId);
  if (!t) { status(el('ticket-status'), '请先在列表中点选一张合法工单。', 'bad'); return; }
  // Every ticket starts from the SAME genuine first opening: rebuild the real
  // Amber one-hold journal (identical to the saved amber press record).
  journal = genuineOpening('amber');
  ticket = { planTicket: t, sequence: [...t.sequence], prefix: [], phase: 'running', sealedPayload: null };
  render(); renderPlanList();
  status(el('ticket-status'), `已从同一份真首开开工：工单 ${t.id}，计划 ${t.length} 个追加工步。请执行下一工步后保存原档，再到另一窄屏读回续做。`, 'ok');
  logWork(`工单开工 ${t.id}（${t.length} 拍，默认/当前限额 ${plan.limits.maxBeats}拍/${plan.limits.peakLimit}N）`);
};

el('ticket-step').onclick = () => {
  if (ticket.phase !== 'running') return;
  const move = ticket.sequence[ticket.prefix.length];
  if (!move) return;
  try {
    journal = write(journal, move); // the same real press core + ledger
    ticket.prefix.push(move);
    const r = current(journal);
    logWork(`工单 ${ticket.planTicket.id} 执行第 ${ticket.prefix.length}/${ticket.sequence.length} 追加工步 ${move}：e=${value(r.travel)} jump=${value(r.jump)}N u=${value(r.memory)} 末力=${value(r.load)}N`);
    if (ticket.prefix.length === ticket.sequence.length) {
      ticket.phase = 'complete';
      status(el('ticket-status'), `末步完成：e=${value(r.travel)} mm，u=${value(r.memory)} mm（≥2.50）。可签封并保存封件。`, 'ok');
    } else {
      status(el('ticket-status'), `已真实执行 ${ticket.prefix.length}/${ticket.sequence.length} 拍（${move}）。现在可保存原档，交由另一窄屏读回续做。`, 'ok');
    }
    render(); renderTicketControls();
  } catch (error) {
    status(el('ticket-status'), `工步被拒：${error.message}`, 'bad');
  }
};

function currentTicketPayload(sealed) {
  return buildTicketCase({
    journal,
    plan: ticket.planTicket,
    sequence: ticket.sequence,
    executedPrefix: ticket.prefix,
    sealed,
    sealNote: sealed ? 'Completed goal ticket sealed for independent force seats.' : 'In-progress ticket handoff archive.',
  });
}
el('ticket-seal').onclick = () => {
  if (ticket.phase !== 'complete') return;
  const payload = currentTicketPayload(true);
  try {
    const verified = restoreTicketCase(payload);
    if (!verified.sealed) throw new Error('末态不满足 e=4 且 u≥2.50，不能签封');
    ticket.phase = 'sealed'; ticket.sealedPayload = payload;
    status(el('ticket-status'), `签封完成：封件 ${payload.plan.id}，末 e=${value(verified.journal.readings.at(-1).travel)}，u=${value(verified.journal.readings.at(-1).memory)}。请保存封件并载入定力座。`, 'ok');
    logWork(`工单签封 ${payload.plan.id}，封件内尺 u=${value(verified.journal.readings.at(-1).memory)}`);
    renderTicketControls();
  } catch (error) {
    status(el('ticket-status'), `签封被拒：${error.message}`, 'bad');
  }
};
el('ticket-save').onclick = () => {
  if (ticket.phase === 'idle') return;
  const sealed = ticket.phase === 'sealed';
  const payload = sealed && ticket.sealedPayload ? ticket.sealedPayload : currentTicketPayload(sealed);
  const slug = ticket.sequence.join('-').replace(/[^a-z0-9-]/gi, '');
  const name = sealed ? `ticket-${slug}-sealed.json` : `ticket-${slug}-step${ticket.prefix.length}.json`;
  downloadJson(payload, name);
  logWork(`保存工单原档 ${name}（marker=${payload.marker}，checksum 保护，可在另一窄屏读回）`);
  status(el('ticket-status'), `已保存 ${name}。`, 'ok');
};
el('ticket-open').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    await openArchiveFile(await readFile(file), file.name);
  } catch (error) {
    status(el('ticket-status'), `读回被拒：${error.message}`, 'bad');
    logWork(`工单读回拒绝 ${file.name}: ${error.message}`);
  }
};

// ============ unified archive router (original Open + new inputs) ============
async function openArchiveFile(wire, name) {
  if (wire?.marker === 'creep-cushion/seat/1') {
    const restored = restoreSeatArchive(wire);
    mergeSeatArchive(restored, name);
    return;
  }
  if (wire?.marker === 'creep-cushion/ticket-case/1') {
    adoptTicketCase(restoreTicketCase(wire), name);
    return;
  }
  // Original press record (creep-cushion/press/1) and anything else.
  const restoredJournal = restore(wire);
  journal = restoredJournal;
  el('stock').value = journal.material;
  resetLegacySeat(); render();
  status(el('press-status'), `Reopened ${name}: ${journal.readings.length} recorded strokes（原档读回并逐行重算一致）。`, 'ok');
  logWork(`读回压机原档 ${name}（${journal.readings.length} 行，校验通过）`);
}
el('open').onchange = async event => {
  const file = event.target.files[0]; event.target.value = '';
  if (!file) return;
  try { await openArchiveFile(await readFile(file), file.name); }
  catch (error) { status(el('press-status'), `读回被拒：${error.message}`, 'bad'); }
};

function adoptTicketCase(restored, name) {
  journal = restored.journal;
  el('stock').value = journal.material;
  const limits = restored.plan?.maxBeats != null && restored.plan?.peakLimit != null
    ? { maxBeats: restored.plan.maxBeats, peakLimit: restored.plan.peakLimit }
    : plan.limits;
  el('plan-max-beats').value = limits.maxBeats; el('plan-peak').value = limits.peakLimit;
  plan = planTickets(limits);
  selectedId = restored.plan.id && plan.frontier.some(t => t.id === restored.plan.id) ? restored.plan.id
    : (plan.tickets.find(t => t.id === restored.plan.id)?.id ?? selectedId);
  const planTicket = plan.tickets.find(t => t.id === restored.plan.id) ?? {
    id: restored.plan.id, sequence: restored.sequence, steps: [],
  };
  ticket = {
    planTicket, sequence: [...restored.sequence], prefix: [...restored.executedPrefix],
    phase: restored.sealed ? 'sealed' : restored.complete ? 'complete' : 'running',
    sealedPayload: restored.sealed ? null : null,
  };
  renderPlanList(); render();
  status(el('ticket-status'),
    `窄屏原样读回 ${name}：工单 ${restored.plan.id}，已执行 ${restored.executedPrefix.length}/${restored.sequence.length} 拍` +
    (restored.sealed ? '，封件有效（已签封）。' : restored.complete ? '，已到末步，可签封。' : `，下一步 ${restored.nextMove}（${moveLabel(restored.nextMove)}）。`), 'ok');
  logWork(`另一页面读回工单原档 ${name}：前缀 [${restored.executedPrefix.join(',')}]，重算校验通过`);
}

// ============ force-seat desk ============
const seatStates = Object.fromEntries(SEAT_IDS.map(id => [id, {
  uStart: null, source: null, beats: [], actions: [], signed: false,
}]));
let comparisonData = null;

function fmtRuler(b) {
  if (!b) return '—';
  return b.reading === null ? '留空 · 待补' : value(b.reading);
}
function renderSeatCard(id) {
  const card = document.querySelector(`.seat-card[data-seat="${id}"]`);
  const state = seatStates[id];
  const q = role => card.querySelector(`[data-role="${role}"]`);
  const setOut = (role, text) => { const node = q(role); if (node) node.textContent = text; };
  setOut('u0', state.uStart == null ? '—' : value(state.uStart));
  for (let i = 0; i < 2; i += 1) {
    const b = state.beats[i];
    setOut(`b${i + 1}-instant`, b ? value(b.eInstant) : '—');
    setOut(`b${i + 1}-u`, b ? value(b.uAfter) : '—');
    const ruler = q(`b${i + 1}-ruler`);
    if (ruler) {
      ruler.textContent = b ? fmtRuler(b) : (id === 'covered' && i === 1 ? '留空 · 待补' : '—');
      ruler.classList.toggle('missing', !!b && b.reading === null);
    }
  }
  const statusNode = q('seat-status');
  const conclusion = seatConclusion(id, state.beats);
  card.classList.toggle('signed', state.signed);
  card.classList.toggle('rejected', !state.signed && state.beats.length === 2 &&
    conclusion.decision === 'REJECTED_OVER_SHORT_RULER');
  card.classList.toggle('pending', !state.signed && state.beats.length >= 1 &&
    (conclusion.decision === 'PENDING_COVERED' || conclusion.decision === 'MISSING_READ'));
  if (!state.beats.length) {
    status(statusNode, state.uStart == null ? '等待载入已签封工单封件。' : `封件已就位 u₀=${value(state.uStart)}，请真实执行第一拍。`);
  } else {
    if (state.signed) status(statusNode, `已签座：${conclusion.reasons.join(' ')}`, 'ok');
    else if (state.beats.length === 1) {
      const b = state.beats[0];
      status(statusNode, `第一拍已真实读取：r₁=${fmtRuler(b)} mm（实 e=${value(b.eReal)}；瞬时 e₀=${value(b.eInstant)}，u₁=${value(b.uAfter)}）。请保存首拍档并到另一窄屏读回做第二拍。`, 'ok');
    } else {
      status(statusNode, `两拍完成 → 接台结论：${conclusion.decisionZh}（${conclusion.decision}）。${conclusion.reasons.join(' ')}`,
        conclusion.decision === 'SIGNED' ? 'ok' : 'bad');
    }
  }
  el('seat-export-all').disabled = !SEAT_IDS.some(s => seatStates[s].beats.length);
  el('seat-export-csv').disabled = el('seat-export-all').disabled;
}
function renderAllSeats() { SEAT_IDS.forEach(renderSeatCard); }

function loadSealIntoSeats(restored, name) {
  if (!restored.sealed) throw new Error('该工单尚未签封，不能作为完成封件放上定力座');
  const piece = {
    marker: restored.raw.marker, material: restored.material,
    commands: restored.commands, checksum: restored.raw.checksum, ticketId: restored.plan.id,
  };
  const uStart = restored.journal.readings.at(-1).memory;
  for (const id of SEAT_IDS) {
    seatStates[id] = { uStart, source: piece, beats: [], actions: [], signed: false };
    renderSeatCard(id);
  }
  el('seat-source-info').textContent =
    `已从 ${name} 载入同一签封短工票封件（${piece.ticketId}，checksum ${piece.checksum.slice(0, 8)}…）：三座各自独立，起点内尺 u₀=${value(uStart)} mm（精确 ${uStart}）。`;
  logWork(`封件 ${piece.ticketId} 载入 Free/Weight/Covered 三座，u0=${value(uStart)}`);
}
el('seat-source').onchange = async event => {
  const file = event.target.files[0]; event.target.value = '';
  if (!file) return;
  try { loadSealIntoSeats(restoreTicketCase(await readFile(file)), file.name); }
  catch (error) { el('seat-source-info').textContent = `封件载入被拒：${error.message}`; console.error(error); }
};

function mergeSeatArchive(restored, name) {
  const id = restored.seatId;
  seatStates[id] = {
    uStart: restored.uStart,
    source: restored.source ?? seatStates[id].source,
    beats: restored.beats,
    actions: restored.actions ?? [],
    signed: false,
  };
  renderSeatCard(id);
  status(document.querySelector(`.seat-card[data-seat="${id}"] [data-role="seat-status"]`),
    `窄屏原样读回 ${name}：seat=${id}，S=${restored.S} N，${restored.beats.length} 拍，checksum 与逐拍重算全部一致。`, 'ok');
  logWork(`窄屏读回座位档 ${name}（${id}, S=${restored.S}, ${restored.beats.length} 拍）`);
}
el('seat-open').onchange = async event => {
  const file = event.target.files[0]; event.target.value = '';
  if (!file) return;
  try { mergeSeatArchive(restoreSeatArchive(await readFile(file)), file.name); }
  catch (error) {
    const info = el('seat-source-info');
    info.textContent = `座位读回被拒：${error.message}`;
    logWork(`座位读回拒绝 ${file.name}: ${error.message}`);
  }
};

document.querySelectorAll('.seat-card').forEach(card => {
  const id = card.dataset.seat;
  card.querySelector('[data-seat-action="beat"]').onclick = () => {
    const state = seatStates[id];
    if (state.uStart == null) { status(card.querySelector('[data-role="seat-status"]'), '请先载入已签封工单封件。', 'bad'); return; }
    const count = state.beats.length + 1;
    if (count > 2) { status(card.querySelector('[data-role="seat-status"]'), '每座只有两次一拍。', 'bad'); return; }
    const uBefore = count === 1 ? state.uStart : state.beats.at(-1).uAfter;
    const beat = seatBeat(id, uBefore, count);
    state.beats.push(beat);
    state.actions.push({ seq: state.actions.length + 1, kind: 'seat-hold-one-beat', count, seat: id, S: beat.S,
      action: 'hold one tick / 持住一拍', uBefore: beat.uBefore, eInstant: beat.eInstant, uAfter: beat.uAfter,
      eReal: beat.eReal, ruler: beat.reading, covered: beat.covered });
    renderSeatCard(id);
    logWork(`座 ${id} 第${count}拍真实执行：S=${beat.S}N eInstant=${value(beat.eInstant)} uAfter=${value(beat.uAfter)} 实e=${value(beat.eReal)} 尺=${beat.reading === null ? '罩盖留空' : value(beat.reading)}`);
  };
  card.querySelector('[data-seat-action="save1"]').onclick = () => {
    const state = seatStates[id];
    if (state.beats.length !== 1) { status(card.querySelector('[data-role="seat-status"]'), '请先真实执行第一拍再保存首拍档。', 'bad'); return; }
    const archive = buildSeatArchive({ seatId: id, uStart: state.uStart, beats: [state.beats[0]], source: state.source, actions: state.actions });
    downloadJson(archive, `seat-${id}-beat1.json`);
    logWork(`保存 ${id} 首拍档 seat-${id}-beat1.json（供另一窄屏原样读回）`);
  };
  card.querySelector('[data-seat-action="save-final"]').onclick = () => {
    const state = seatStates[id];
    if (state.beats.length !== 2) { status(card.querySelector('[data-role="seat-status"]'), '两拍完成后才能保存本座终档。', 'bad'); return; }
    const archive = buildSeatArchive({ seatId: id, uStart: state.uStart, beats: state.beats, source: state.source, actions: state.actions });
    downloadJson(archive, `seat-${id}-final.json`);
    logWork(`保存 ${id} 终档 seat-${id}-final.json（${id === 'covered' ? '罩读保持 null 待补' : '两尺齐全'}）`);
  };
  card.querySelector('[data-seat-action="export"]').onclick = () => {
    const bundle = buildSeatBundle({ [id]: seatStates[id] }, comparisonData);
    downloadJson(bundle.seats[0], `seat-${id}-export.json`);
    logWork(`导出 ${id} 本座记录（两尺/缺读、当地定力、动作、接台结论）`);
  };
  card.querySelector('[data-seat-action="sign"]').onclick = () => {
    const state = seatStates[id];
    if (state.beats.length !== 2) { status(card.querySelector('[data-role="seat-status"]'), '两拍都完成后才可签座。', 'bad'); return; }
    const conclusion = seatConclusion(id, state.beats);
    if (conclusion.signable) {
      state.signed = true;
      logWork(`签座 ${id} 通过：${conclusion.reasons.join(' ')}`);
    } else {
      state.signed = false;
      logWork(`签座 ${id} 未通过（${conclusion.decision}）：${conclusion.reasons.join(' ')}`);
    }
    renderSeatCard(id);
  };
});

el('seat-export-all').onclick = () => {
  const bundle = buildSeatBundle(seatStates, comparisonData);
  downloadJson(bundle, 'seat-bundle.json');
  logWork('导出三座汇总 seat-bundle.json（两个实际尺/缺读、当地定力 S、动作、接台结论）');
};
el('seat-export-csv').onclick = () => {
  const rows = [['seat', 'zh', 'localForceN', 'beat', 'count', 'uBefore', 'eInstant', 'uAfter', 'eReal', 'rulerMm', 'readStatus', 'decision', 'conclusion']];
  for (const id of SEAT_IDS) {
    const state = seatStates[id];
    const conclusion = seatConclusion(id, state.beats);
    state.beats.forEach((b, i) => rows.push([
      id, SEATS[id].zh, b.S, `beat${i + 1}`, b.count,
      b.uBefore.toFixed(10), b.eInstant.toFixed(10), b.uAfter.toFixed(10), b.eReal.toFixed(10),
      b.reading === null ? '' : b.reading.toFixed(6),
      b.reading === null ? 'covered-missing-pending' : 'read',
      `${conclusion.decision} ${conclusion.decisionZh}`, conclusion.reasons.join(' '),
    ]));
    if (state.beats.length < 2) rows.push([id, SEATS[id].zh, SEATS[id].S, 'beat2', 2, '', '', '', '', '', 'not-realized', `${conclusion.decision} ${conclusion.decisionZh}`, conclusion.reasons.join(' ')]);
  }
  const csvText = rows.map(r => r.map(cell => {
    const s = String(cell ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\n') + '\n';
  send(csvText, 'seat-records.csv', 'text/csv');
  logWork('导出三座两拍 CSV seat-records.csv');
};

// ---- low-peak long ticket vs short ticket on Free first beat ----
function renderComparison(cmp, sourceName = null) {
  comparisonData = cmp;
  const out = el('compare-output');
  const row = (name, item, cls) => `
    <tr class="${cls}"><td>${name}</td><td>${value(item.uStart)}</td><td>${value(item.beat.eInstant)}</td>
    <td>${value(item.beat.uAfter)}</td><td class="verdict ${item.passes ? 'pass' : 'fail'}">${value(item.beat.eReal)} ${item.passes ? '≤1.10 通过' : '>1.10 不过短尺'}</td></tr>`;
  out.innerHTML = `
    <p class="hint">同一 Free 定力座（S=0）第一拍，严格按 e=(S+3u)/6 与 u_next=S/3+(3/4)(u−S/3) 实算；短尺上限 ${cmp.limit.toFixed(2)} mm。${sourceName ? ` 封件来源：${sourceName}。` : ''}</p>
    <div class="table-wrap"><table><thead><tr><th>封件（工单）</th><th>封件末内尺 u₀</th><th>力控瞬时 e</th><th>一拍后 u₁</th><th>拍后实尺 e₁</th></tr></thead><tbody>
    ${row('短工票 advance+shim（两拍，峰 19.3242 N）', cmp.short, '')}
    ${row('低峰长票 advance+hold+shim（三拍，峰 17.4324 N）', cmp.lowPeakLong, '')}
    </tbody></table></div>
    <p class="status-line ${cmp.lowPeakLong.passes ? 'ok' : 'bad'}">结论：低峰长票靠在末步前插入一个持住松弛拍把压机峰值从 19.3242 降到 17.4324 N，但该松弛拍让内尺 u 继续向 e=3 蠕变（封件 u 从 2.6267 升到 2.9814 mm）；到 Free 座第一拍后实尺 e₁=0.375·u₀≈${value(cmp.lowPeakLong.beat.eReal)} mm，反而越过 1.10 mm 短尺（短工票同拍仅 ${value(cmp.short.beat.eReal)} mm）。<b>降峰工序可能以更高的残留内尺为代价，因此反而过不了短尺。</b></p>`;
  logWork(`Free 第一拍对照：短票 e=${value(cmp.short.beat.eReal)} 通过；低峰长票 e=${value(cmp.lowPeakLong.beat.eReal)} ${cmp.lowPeakLong.passes ? '通过' : '超限'}`);
}
el('compare-run').onclick = () => {
  // Deterministic core comparison from the actual planned tickets.
  const defaultPlan = planTickets({ maxBeats: TICKET.defaultMaxBeats, peakLimit: TICKET.defaultPeakLimit });
  const shortT = defaultPlan.tickets.find(t => t.id === 'advance+shim');
  const longT = defaultPlan.tickets.find(t => t.id === 'advance+hold+shim');
  if (!shortT || !longT) throw new Error('对照工单不在默认计划中');
  renderComparison(freeFirstBeatComparison(shortT.end.memory, longT.end.memory));
};
el('compare-source').onchange = async event => {
  const file = event.target.files[0]; event.target.value = '';
  if (!file) return;
  try {
    const restored = restoreTicketCase(await readFile(file));
    if (!restored.sealed) throw new Error('低峰长票封件未签封');
    const longU = restored.journal.readings.at(-1).memory;
    const shortU = seatStates.free.uStart ?? planTickets({ maxBeats: 5, peakLimit: 21 }).tickets.find(t => t.id === 'advance+shim').end.memory;
    const cmp = freeFirstBeatComparison(shortU, longU);
    // Cross-check the loaded file against the core plan.
    const expectedLong = planTickets({ maxBeats: 5, peakLimit: 21 }).tickets.find(t => t.id === 'advance+hold+shim').end.memory;
    if (Math.abs(expectedLong - longU) > 1e-12) throw new Error('载入的低峰封件内尺与真实工单历史不一致');
    renderComparison(cmp, file.name);
  } catch (error) {
    el('compare-output').innerHTML = `<p class="status-line bad">对照封件读回被拒：${error.message}</p>`;
  }
};

// ============ boot ============
renderPlanList();
renderAllSeats();
render();
