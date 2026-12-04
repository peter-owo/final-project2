import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim.js';
import { loadWorld, saveWorld } from '../src/simulation/persistence.js';

test('stored materials and elapsed time alone cannot unlock a technology', () => {
  const world = new World(107);
  world.people = [];
  world.village.wood = 100; world.village.stone = 100; world.village.seeds = 100;
  for (let month = 0; month < 120; month++) world.step();
  assert.deepEqual(world.technology, { fire: false, tools: false, farming: false, husbandry: false, defense: false });
});

test('local observation, costly experiment, pause, and teaching preserve individual knowledge', () => {
  const world = new World(108);
  const [researcher, learner] = world.people;
  world.people = [researcher, learner];
  researcher.x = world.village.x; researcher.y = world.village.y;
  learner.x = researcher.x; learner.y = researcher.y;
  const cell = world.getCell(researcher.x, researcher.y);
  for (let month = 1; month <= 3; month++) { world.month = month; cell.lastBerryGrowthMonth = month; world.observe(researcher); }
  assert.equal(researcher.knowledge.farming.evidence, 3);
  assert.equal(learner.knowledge.farming, undefined);
  world.village.seeds = 10; world.village.wood = 10; researcher.hunger = 10;
  const before = world.village.seeds;
  assert.equal(world.startExperiment(researcher, 'farming'), true);
  assert.ok(world.village.seeds < before);
  researcher.hunger = 80;
  assert.equal(world.advanceExperiment(researcher), false);
  assert.equal(researcher.plan.status, 'paused');
  researcher.hunger = 10;
  world.rand = () => 0;
  for (let month = 0; month < 4; month++) { world.month++; world.advanceExperiment(researcher); }
  assert.equal(world.knows(researcher, 'farming'), true);
  assert.equal(world.knows(learner, 'farming'), false);
  world.refreshTechnology();
  assert.equal(world.technology.farming, true);
  for (let month = 0; month < 4; month++) world.shareKnowledge();
  assert.equal(world.knows(learner, 'farming'), true);
  world.people = [];
  world.refreshTechnology();
  assert.equal(world.technology.farming, false);
  assert.ok(world.logs.some(log => log.message.includes('失傳')));
});

test('version 1 saves migrate global technology to individual knowledge and physical fields', () => {
  const world = new World(109);
  world.technology.farming = true;
  const legacy = saveWorld(world); // Create a historical shape without mutating the live world.
  legacy.version = 1;
  legacy.state.village.farmPlots = 2;
  delete legacy.state.village.fields;
  for (const person of legacy.state.people) { delete person.knowledge; delete person.traits; delete person.plan; delete person.decision; }
  const restored = loadWorld(legacy);
  assert.equal(restored.village.fields.length, 2);
  assert.ok(restored.people.every(person => restored.knows(person, 'farming')));
  assert.equal(saveWorld(restored).version, 10);
});
