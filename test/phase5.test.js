import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { FRONTIER, TREE } from '../rules/index.js';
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
  const tile = world.randomLand(cell => cell.tree && cell.tree.size >= TREE.minimumChopSize && Math.abs(cell.x - world.village.x) + Math.abs(cell.y - world.village.y) > 4);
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

test('a small scouting party returns without founding a settlement', () => {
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
    assert.notEqual(team.type, 'colonize');
    assert.ok(team.memberIds.length <= FRONTIER.resourceTeam.max);
    const target = world.nearbyCells(world.village, 27, cell => {
      const distance = Math.abs(cell.x - world.village.x) + Math.abs(cell.y - world.village.y);
      const resources = world.nearbyCells(cell, 4);
      return distance >= 18 && cell.fertility >= 0.38 && resources.some(item => item.berries > 0) && resources.some(item => item.tree || item.thatch > 2) && world.pathStep(world.people[0], cell);
    })[0];
    assert.ok(target);
    team.target = { x: target.x, y: target.y };
    for (let day = 0; day < 100 && !['returned', 'failed'].includes(team.status); day++) {
      world.advanceExpeditionsDay();
      world.day = (world.day + 1) % 30;
      if (world.day === 0) world.month++;
    }
    assert.equal(world.settlements.length, 1);
    assert.equal(team.status, 'returned');
    const restored = loadWorld(saveWorld(world));
    assert.equal(restored.settlements.length, 1);
    assert.equal(restored.expeditions[0].status, 'returned');
  } finally { FRONTIER.planningChancePerMonth = oldChance; }
});

test('a supplied colony of twelve starts dependent on its parent without free buildings', () => {
  const world = new World(29);
  const parent = world.village;
  for (let i = 0; i < 8; i++) { const person = world.makePerson(parent.x, parent.y, 300); person.settlementId = parent.id; world.people.push(person); }
  const site = world.nearbyCells(parent, 22, cell => cell.terrain === 'grass' && Math.abs(cell.x - parent.x) + Math.abs(cell.y - parent.y) >= 18)[0];
  assert.ok(site);
  const parentWood = parent.wood, parentFood = world.totalFood();
  const team = { id: ++world.id, type: 'colonize', originId: parent.id, memberIds: world.people.slice(0, 12).map(person => person.id), camp: { id: ++world.id, type: 'camp', x: site.x, y: site.y, progress: 3, health: 40 }, provisions: world.takeExpeditionFood(parent, 8), wood: 8, thatch: 8, seeds: 2, status: 'camping' };
  parent.wood -= team.wood; parent.thatch -= team.thatch; parent.seeds -= team.seeds;
  world.expeditions.push(team);
  for (const person of world.people.slice(0, 12)) person.expeditionId = team.id;
  world.foundSettlement(team, world.people.slice(0, 12));
  assert.equal(world.settlements.length, 2);
  const child = world.settlements[1];
  assert.equal(child.stage, 'dependent');
  assert.equal(child.parentId, parent.id);
  assert.equal(world.residents(child).length, 12);
  assert.equal(child.houses.length, 0);
  assert.equal(parent.wood + child.wood, parentWood);
  assert.equal(parent.storage.reduce((sum, batch) => sum + batch.amount, 0) + child.storage.reduce((sum, batch) => sum + batch.amount, 0), parentFood);
  const restored = loadWorld(saveWorld(world));
  assert.equal(restored.residents(restored.settlements[1]).length, 12);
  child.storage = []; // The colony has eaten its initial provisions.
  for (const person of world.residents(parent)) { person.hunger = 5; person.x = parent.x; person.y = parent.y; }
  world.planSupportConvoys();
  assert.equal(world.supportConvoys.length, 1);
  const convoy = world.supportConvoys[0];
  for (let day = 0; day < 30 && convoy.status === 'outbound'; day++) {
    world.advanceSupportDay(); world.day = (world.day + 1) % 30;
    if (world.day === 0) world.month++;
  }
  assert.equal(convoy.status, 'returning');
  assert.ok(child.storage.reduce((sum, batch) => sum + batch.amount, 0) > 0);
});
