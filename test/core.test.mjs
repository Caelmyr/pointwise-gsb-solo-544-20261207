import test from 'node:test';
import assert from 'node:assert/strict';
import { stock, stockPlate, stocks } from '../src/stock.mjs';
import { force, initial, stroke } from '../src/press.mjs';
import { create, current, replay, write } from '../src/journal.mjs';
import { fixture, release, shift } from '../src/weigh.mjs';
import { forecast } from '../src/orders.mjs';
import { checksum, csv, restore, snapshot } from '../src/archive.mjs';
const fresh = initial('amber');
const primed = stroke('amber', fresh, 'hold');
const journal = replay('amber', ['hold', 'advance', 'shim']);

test('stock / identical old side plate at the same travel', () => {
  assert.deepEqual(stocks.map(kind => ({ ...stockPlate(kind), load: initial(kind).load })), [stockPlate(), stockPlate()]);
});
test('stock / different material constants for after load', () => {
  assert.deepEqual([stock('amber').memory, stock('slate').memory], [9/16, 3/4]);
});
test('stock / changes to a returned material do not persist', () => {
  stock('amber').spring = 46; assert.equal(stock('amber').spring, 3);
});
test('stock / unknown names fail', () => assert.throws(() => stock('rose'), /Unknown/));
test('stock / total instantaneous stiffness is common', () => {
  assert.deepEqual(stocks.map(kind => stock(kind).spring + stock(kind).branch), [6, 6]);
});

test('press / true jump precedes decay', () => {
  assert.deepEqual(stroke('amber', primed, 'advance'),
    {travel:3,jump:267/16,memory:399/256,load:3411/256,move:'advance'});
});
test('press / real hold breaks the shared first observation', () => {
  assert.deepEqual(stocks.map(kind => stroke(kind, initial(kind), 'hold').load), [75/16, 19/4]);
});
test('press / a second hold preserves travel and lowers load', () => {
  const after = stroke('amber', primed, 'hold');
  assert.equal(after.travel, primed.travel); assert.ok(after.load < after.jump);
});
test('press / branch force can be negative on real unloading', () => {
  assert.equal(force('amber', 0, 1), -3);
});
test('press / returns outside travel and unknown actions fail', () => {
  const zero = stroke('amber', fresh, 'lift');
  assert.throws(() => stroke('amber', zero, 'lift'), /outside/);
  assert.throws(() => stroke('amber', fresh, 'down'), /Unknown/);
});

test('journal / real replay preserves same intermediate serial readings', () => {
  assert.deepEqual(journal, write(write(write(create('amber'), 'hold'), 'advance'), 'shim'));
});
test('journal / a proposed command never mutates the first reading', () => {
  const first = write(create('amber'), 'hold'); const next = write(first, 'advance');
  assert.equal(first.readings.length, 1); assert.equal(current(first), next.readings[0]);
});
test('journal / received zero commands retains the mounted plate', () => {
  assert.deepEqual(current(replay('slate', [])), initial('slate'));
});
test('journal / captures physical memory and same travel on both histories', () => {
  const soft = replay('amber', ['hold','advance','hold','hold','shim']);
  assert.equal(current(journal).travel, current(soft).travel);
  assert.ok(current(journal).memory < current(soft).memory);
});
test('journal / rejects unrelated or too many actions', () => {
  assert.throws(() => replay('amber','advance'), /history/);
  assert.throws(() => replay('amber',Array(201).fill('hold')), /history/);
});

test('weigh / actual local load changes sight length for identical seed', () => {
  assert.deepEqual(['free','weight'].map(pan => release('amber', 2, pan, 1).reading), [1, 1.5]);
});
test('weigh / force mode solves travel across material constants', () => {
  assert.deepEqual([shift('amber',2,3),shift('slate',2,3)], [1.5,13/6]);
});
test('weigh / hidden second has a real counter and no measured value', () => {
  assert.deepEqual(release('amber',2,'covered',2),{pan:'covered',count:2,load:0,reading:null});
});
test('weigh / raw positions do not replace independent seat force', () => {
  assert.deepEqual(fixture('weight'),{pan:'weight',targetLoad:3,hidden:false});
});
test('weigh / invalid instrument and extra samples are rejected', () => {
  assert.throws(() => release('amber',2,'weight',3),/two readings/);
  assert.throws(() => release('amber',2,'unknown',2),/Unknown/);
});

test('orders / forecast evaluates actual peak from current state', () => {
  const choices = forecast(replay('amber',['hold']));
  assert.equal(choices.find(chart => chart.move==='advance').jump,267/16);
});
test('orders / every fresh command is feasible', () => {
  assert.deepEqual(forecast(create('slate')).map(chart => chart.travel), [3,2,1,0]);
});
test('orders / only actual legal commands remain at hard travel', () => {
  assert.deepEqual(forecast(replay('amber',['advance','advance','shim'])).map(shot => shot.move),['hold','lift']);
});
test('orders / preview never commits a physical operation', () => {
  const before=create('slate');forecast(before);assert.deepEqual(before.readings,[]);
});
test('orders / material difference persists into next peak estimates', () => {
  const next=kind=>forecast(replay(kind,['hold']))[0].jump;
  assert.notEqual(next('amber'),next('slate'));
});

test('archive / a true mid stroke reopens and recomputes exactly', () => {
  const partial = replay('amber',['hold','advance']);
  assert.deepEqual(write(restore(snapshot(partial)), 'shim'), journal);
});
test('archive / rehashed forged physical reading is rejected', () => {
  const { checksum: old, ...payload } = structuredClone(snapshot(journal));
  payload.readings[1].jump = 1;
  assert.throws(() => restore({ ...payload, checksum: checksum(payload) }), /history/);
});
test('archive / rehashed material swap cannot import other readings', () => {
  const { checksum: old, ...payload } = snapshot(journal);
  payload.material = 'slate';
  assert.throws(() => restore({ ...payload, checksum: checksum(payload) }), /history/);
});
test('archive / tables have only realized movements', () => {
  assert.deepEqual(csv(replay('amber',['hold'])).split('\n'), ['move,travel,jump,memory,load','hold,1,6,0.4375,4.6875','']);
});
test('archive / invalid format and checksum fail closed', () => assert.throws(() => restore({marker:'other'}), /not a press/));
