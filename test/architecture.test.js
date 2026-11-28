import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';
import { validateWorld } from '../src/simulation/validate.js';

test('versioned save restores random state and continues the same history', () => {
  const original = new World(2026);
  for (let month = 0; month < 24; month++) original.step();
  original.stepDay();
  const restored = loadWorld(JSON.parse(JSON.stringify(saveWorld(original))));
  assert.deepEqual(restored.summary(), original.summary());
  assert.equal(restored.randomState, original.randomState);
  for (let day = 0; day < 120; day++) { original.stepDay(); restored.stepDay(); }
  assert.deepEqual(restored.summary(), original.summary());
  assert.deepEqual(restored.exportChronicle(), original.exportChronicle());
});

test('invalid saves are rejected before entering the game', () => {
  const world = new World(8);
  const snapshot = saveWorld(world);
  assert.throws(() => loadWorld({ ...snapshot, version: 999 }), /Unsupported/);
  snapshot.state.village.storage[0].amount = -1;
  assert.throws(() => loadWorld(snapshot), /validation failed/);
});

test('multiple seeds preserve resource, land, and housing invariants', () => {
  for (const seed of [1, 7, 42, 99, 2026]) {
    const world = new World(seed);
    for (let month = 0; month < 120; month++) world.step();
    assert.equal(validateWorld(world), true);
  }
});
