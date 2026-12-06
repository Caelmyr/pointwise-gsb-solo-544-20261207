import { csv, restore, snapshot } from './archive.mjs';
import { create, current, write } from './journal.mjs';
import { forecast } from './orders.mjs';
import { image } from './plate.mjs';
import { release } from './weigh.mjs';
const el = id => document.getElementById(id);
const value = number => number.toFixed(4);
let journal = create('amber');
let seatReads = 0;
function render() {
  const record = current(journal);
  el('travel').value = value(record.travel);
  el('jump').value = value(record.jump ?? record.load);
  el('load').value = value(record.load);
  el('internal').value = value(record.memory);
  image(el('plate'), record.travel);
  el('forecast').replaceChildren(...forecast(journal).map(shot => {
    const row = document.createElement('li');
    row.textContent = `${shot.move} to ${value(shot.travel)} mm, jump ${value(shot.jump)} N`;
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
function resetSeat() {
  seatReads = 0;
  el('receiver').value = '';
  el('measure').disabled = false;
}
function share(url, name) {
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
}
function send(contents, name, type) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  share(url, name); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
el('mount').onclick = () => {
  journal = create(el('stock').value);
  el('press-status').textContent = 'Fresh cushion seated.';
  resetSeat(); render();
};
for (const button of el('commands').querySelectorAll('button')) button.onclick = () => {
  try {
    journal = write(journal, button.dataset.move);
    el('press-status').textContent = `Recorded stroke ${journal.readings.length}.`;
    resetSeat(); render();
  } catch (error) { el('press-status').textContent = error.message; }
};
el('pan').onchange = resetSeat;
el('measure').onclick = () => {
  const reading = release(journal.material, current(journal).memory, el('pan').value, ++seatReads);
  el('receiver').value = reading.reading === null ? 'Covered' : `${value(reading.reading)} mm`;
  el('measure').disabled = seatReads === 2;
};
el('legacy').onclick = () => {
  const old = document.createElement('canvas'); old.width = 306; old.height = 150;
  share(image(old).toDataURL('image/png'), 'cushion-old.png');
};
el('frame').onclick = () => share(el('plate').toDataURL('image/png'), 'cushion-current.png');
el('table').onclick = () => send(csv(journal), 'press-log.csv', 'text/csv');
el('save').onclick = () => send(JSON.stringify(snapshot(journal), null, 2), 'press-record.json', 'application/json');
el('open').onchange = async event => {
  try {
    journal = restore(JSON.parse(await event.target.files[0].text()));
    el('stock').value = journal.material;
    el('press-status').textContent = `Reopened ${journal.readings.length} recorded strokes.`;
    resetSeat(); render();
  } catch (error) { el('press-status').textContent = error.message; }
  event.target.value = '';
};
render();
