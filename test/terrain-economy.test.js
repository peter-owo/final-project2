import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { perlin } from '../src/simulation/noise.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';

test('seeded gradient noise creates smooth, varied island terrain', () => {
  assert.equal(perlin(2.45, 5.12, 7), perlin(2.45, 5.12, 7));
  assert.ok(Math.abs(perlin(2.45, 5.12, 7) - perlin(2.46, 5.12, 7)) < 0.03);
  const island = new World(91);
  const terrain = island.cells.map(row => row.map(cell => cell.terrain));
  assert.notDeepEqual(terrain, new World(92).cells.map(row => row.map(cell => cell.terrain)));
  for (const kind of ['water', 'sand', 'grass', 'forest', 'hill', 'mountain', 'valley']) assert.ok(island.cells.flat().some(cell => cell.terrain === kind), kind);
  assert.ok(island.cells.flat().some(cell => cell.waterKind === 'river'));
  assert.ok(island.cells.flat().some(cell => cell.waterKind === 'lake'));
  assert.ok(island.people.every(person => person.x === island.village.x && person.y === island.village.y || island.pathStep(person, island.village)));
});

test('food production and captivity emerge without a preset unlock date', () => {
  const world = new World(29);
  for (let month = 0; month < 120; month++) world.step();
  assert.ok(world.people.length >= 12);
  assert.ok(world.village.fields.length >= 10);
  assert.ok(world.logs.some(event => event.action === 'harvest'));
  assert.ok(world.logs.some(event => event.action === 'pen-complete'));
  assert.ok(world.logs.some(event => event.action === 'captive-birth'));
  assert.ok(world.totalFood() > 0);
});

test('an older version 6 save loads with the new development and transport state', () => {
  const original = saveWorld(new World(5, { width: 44, height: 32 }));
  delete original.state.timberWorkersThisMonth;
  delete original.state.supportConvoys;
  for (const place of original.state.settlements) { delete place.development; delete place.economyHistory; delete place.stage; delete place.parentId; }
  original.state.village = structuredClone(original.state.settlements[0]);
  for (const person of original.state.people) delete person.supportId;
  const restored = loadWorld(original);
  assert.equal(restored.timberWorkersThisMonth, 0);
  assert.deepEqual(restored.supportConvoys, []);
  assert.deepEqual(restored.village.development.projects, []);
});
