import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';
import { createSettlementSnapshot, settlementsAt } from '../src/ui/settlement-snapshot.js';

test('settlement selection captures a fixed snapshot and actual controlled cell edges', () => {
  const world = new World(29, { width: 44, height: 32 });
  const place = world.village;
  const snapshot = createSettlementSnapshot(world, place);
  assert.ok(settlementsAt(world, place.x, place.y).some(item => item.id === place.id));
  assert.ok(snapshot.territoryTiles > 0);
  assert.ok(snapshot.boundary.length > 0);
  const captured = structuredClone(snapshot);
  world.step();
  assert.deepEqual(snapshot, captured);
});

test('runtime indexes and profiler stay out of versioned saves', () => {
  const world = new World(29, { width: 44, height: 32 });
  world.enablePerformanceDebug(true);
  world.nearby(world.people, world.people[0], 5);
  world.pathStep(world.people[0], world.village);
  world.updateLandTenure();
  const saved = saveWorld(world);
  for (const key of ['_spatialIndex', '_pathState', '_pathTopology', '_exposureCache', '_performanceDebug']) assert.equal(Object.hasOwn(saved.state, key), false);
  const restored = loadWorld(saved);
  assert.equal(restored.people.length, world.people.length);
  assert.ok(createSettlementSnapshot(restored, restored.village).boundary.length > 0);
});

test('large version 7 history migrates to bounded details without losing major events', () => {
  const saved = saveWorld(new World(5, { width: 44, height: 32 }));
  saved.version = 7;
  saved.state.month = 300;
  saved.state.logs = Array.from({ length: 5100 }, (_, index) => ({ month: index % 250, day: 1, type: 'normal', action: 'routine', message: 'ordinary' }));
  saved.state.logs.push({ month: 1, day: 1, type: 'disaster', action: 'meteor', message: 'meteor' });
  const loaded = loadWorld(saved);
  assert.ok(loaded.logs.length <= 5000);
  assert.ok(loaded.majorEvents.some(event => event.action === 'meteor'));
  assert.equal(Object.values(loaded.eventSummaries).reduce((sum, count) => sum + count, 0), 5100);
});
