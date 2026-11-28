import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { FRONTIER } from '../rules/index.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';

test('animals damage a field only after entering it, and defenses change passage', () => {
  const world = new World(29, { width: 44, height: 32 });
  const tile = world.nearbyCells(world.village, 3, cell => cell.terrain === 'grass' && world.nearbyCells(cell, 1).length >= 3)[0];
  const start = world.nearbyCells(tile, 1).find(cell => cell.x !== tile.x || cell.y !== tile.y);
  const field = { id: ++world.id, x: tile.x, y: tile.y, phase: 'growing', age: 1, growth: 1, viability: 1, soil: 70, damage: 0 };
  world.village.fields.push(field); world.village.farmPlots++;
  const deer = world.makeAnimal('deer', start.x, start.y, 20, 'f'); deer.hunger = 40;
  world.animals.push(deer);
  world.moveToward(deer, tile, 1);
  assert.equal(deer.x, tile.x);
  assert.ok(field.damage > 0 && field.viability < 1);
  tile.barrier = { id: ++world.id, kind: 'cropFence', health: 50, settlementId: world.village.id };
  assert.equal(world.canEnter(deer, tile.x, tile.y), false);
  assert.equal(world.canEnter(world.people[0], tile.x, tile.y), false);
  tile.barrier.kind = 'gate';
  assert.equal(world.canEnter(world.people[0], tile.x, tile.y), true);
  assert.equal(world.canEnter(deer, tile.x, tile.y), false);
});

test('gathered wood stays with its carrier until delivery', () => {
  const world = new World(14, { width: 44, height: 32 });
  const person = world.people[0];
  const tile = world.randomLand(cell => cell.tree && cell.tree.size >= 25 && Math.abs(cell.x - world.village.x) + Math.abs(cell.y - world.village.y) > 4);
  person.x = tile.x; person.y = tile.y; person.hunger = 10;
  const wood = world.village.wood;
  assert.equal(world.chopTree(person, tile), true);
  assert.equal(world.village.wood, wood);
  assert.ok(person.cargo.some(item => item.type === 'wood'));
  assert.equal(world.deliverCargo(person), false);
  person.x = world.village.x; person.y = world.village.y;
  assert.equal(world.deliverCargo(person), true);
  assert.ok(world.village.wood > wood);
});

test('a physically supplied expedition can found a separate settlement and survive save/load', () => {
  const world = new World(29);
  const oldChance = FRONTIER.planningChancePerMonth;
  try {
    FRONTIER.planningChancePerMonth = 1;
    world.village.wood = 50; world.village.thatch = 50;
    for (const person of world.people) {
      person.health = 100; person.hunger = 5; person.longTask = null; person.plan = null;
      person.riskTolerance = 1; person.traits.curiosity = 1;
      person.x = world.village.x; person.y = world.village.y;
    }
    world.planExpeditions();
    assert.equal(world.expeditions.length, 1);
    const team = world.expeditions[0];
    const target = world.nearbyCells(world.village, 27, cell => {
      const distance = Math.abs(cell.x - world.village.x) + Math.abs(cell.y - world.village.y);
      const resources = world.nearbyCells(cell, 4);
      return distance >= 18 && cell.fertility >= 0.38 && resources.some(item => item.berries > 0) && resources.some(item => item.tree || item.thatch > 2) && world.pathStep(world.people[0], cell);
    })[0];
    assert.ok(target);
    team.target = { x: target.x, y: target.y };
    for (let day = 0; day < 100 && world.settlements.length === 1; day++) {
      world.advanceExpeditionsDay();
      world.day = (world.day + 1) % 30;
      if (world.day === 0) world.month++;
    }
    assert.equal(world.settlements.length, 2);
    const newPlace = world.settlements[1];
    assert.ok(world.residents(newPlace).length >= 2);
    assert.equal(newPlace.houses.length, 0);
    const restored = loadWorld(saveWorld(world));
    assert.equal(restored.settlements.length, 2);
    assert.equal(restored.residents(restored.settlements[1]).length, world.residents(newPlace).length);
  } finally { FRONTIER.planningChancePerMonth = oldChance; }
});
