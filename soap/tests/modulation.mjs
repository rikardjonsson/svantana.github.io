import test from 'node:test';
import assert from 'node:assert/strict';
import { shapes, stepShape, periods, labels, sample, modRange, modValue, actual, norm } from '../engine/mod.js';

test('selector cycles through every shape in both directions', () => {
  for (const direction of [-1, 1]) {
    const seen = new Set();
    let id = 0;
    for (const _ of shapes) {
      seen.add(id);
      id = stepShape(id, direction);
    }
    assert.equal(id, 0);
    assert.equal(seen.size, shapes.length);
  }
  assert.equal(periods.length, labels.length);
  assert.equal(periods[labels.indexOf('1/4')], 1);
});

test('signals are bounded and inverted pairs cancel', () => {
  for (let i = -500; i < 500; i++) {
    const at = id => sample(id, i / 100, 1);
    shapes.forEach((_, id) => assert.ok(Math.abs(at(id)) <= 1));
    assert.equal(at(0) + at(8), 0);
    assert.equal(at(3) + at(7), 0);
  }
  assert.equal(sample(5, 0, 1), sample(5, 0.999, 1));
});

test('depth first raises the ceiling, then raises the floor', () => {
  assert.deepEqual(modRange(.5), { low: 0, high: .5 });
  assert.deepEqual(modRange(1), { low: 0, high: 1 });
  assert.deepEqual(modRange(1.5), { low: .5, high: 1 });
  assert.equal(modValue(modRange(1), 0, 6), 0);
  assert.equal(modValue(modRange(1), 0, 0), .5);
  for (const name of ['cutoff', 'pitch']) {
    const c = {name, range: [20, 20000]};
    assert.ok(Math.abs(norm(c, actual(c, .4)) - .4) < 1e-8);
  }
});
