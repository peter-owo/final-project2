import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';

test('activity builds a path and land claims require sustained control', () => {
  const world = new World(23, { width: 44, height: 32 });
  const cell = world.randomLand(item => !item.settlement && !item.tree && !world.village.houses.some(house => house.x === item.x && house.y === item.y));
  world.recordLandActivity(cell.x, cell.y, world.village.id, 12);
  world.territory[`${cell.x},${cell.y}`][world.village.id] = 80;
  world.updateLandTenure();
  assert.equal(cell.landUse, 'path');
  assert.equal(cell.ownerSettlementId, null);
  world.updateLandTenure();
  world.updateLandTenure();
  assert.equal(cell.ownerSettlementId, world.village.id);
  const loaded = loadWorld(saveWorld(world));
  assert.equal(loaded.getCell(cell.x, cell.y).ownerSettlementId, world.village.id);
});

test('pen gains capacity only after paid expansion and actual work', () => {
  const world = new World(91, { width: 44, height: 32 });
  const site = world.findPenSite();
  assert.ok(site);
  const pen = { id: ++world.id, x: site.x, y: site.y, cells: world.penFootprint(site).map(cell => ({ x: cell.x, y: cell.y })), health: 100, managerId: world.people[0].id };
  world.village.enclosures.push(pen);
  const oldWood = world.village.wood, oldThatch = world.village.thatch;
  assert.ok(world.startPenExpansion(world.people[0], pen));
  assert.equal(world.penCapacity(pen), 3);
  assert.equal(world.village.wood, oldWood - 2);
  assert.equal(world.village.thatch, oldThatch - 1);
  const project = world.village.penConstruction[0];
  project.progress = project.work;
  world.finishPenConstruction();
  assert.equal(pen.cells.length, 10);
  assert.equal(world.penCapacity(pen), 3);
});
