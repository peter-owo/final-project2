import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim.js';
import { HUSBANDRY, SPECIES } from '../rules/index.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';
import { validateWorld } from '../src/simulation/validate.js';

function preparedWorld(seed = 700) {
  const world = new World(seed);
  world.people = [world.people[0]];
  world.animals = [];
  world.village.storage = [];
  world.storeFood('grain', world.storageCapacity());
  world.village.wood = 40; world.village.thatch = 30;
  const person = world.people[0];
  person.age = 300; person.hunger = 10; person.health = 100; person.x = world.village.x; person.y = world.village.y;
  const site = world.findPenSite();
  assert.ok(site);
  return { world, person, site };
}

function builtPen(world, site) {
  const pen = { id: ++world.id, x: site.x, y: site.y, entranceX: site.x, entranceY: site.y, health: HUSBANDRY.pen.health, managerId: world.people[0].id, builtMonth: world.month };
  world.village.enclosures.push(pen);
  return pen;
}

test('pen consumes materials and worker days before capacity exists', () => {
  const { world, person } = preparedWorld();
  const wood = world.village.wood, thatch = world.village.thatch;
  assert.equal(world.startPenConstruction(person), false); // No observed animals.
  const deer = world.makeAnimal('deer', person.x, person.y, 24, 'f');
  world.animals = [deer, world.makeAnimal('deer', person.x, person.y, 24, 'm'), world.makeAnimal('deer', person.x, person.y, 24, 'f')];
  assert.equal(world.startPenConstruction(person), true);
  assert.equal(world.village.wood, wood - HUSBANDRY.pen.materials.wood);
  assert.equal(world.village.thatch, thatch - HUSBANDRY.pen.materials.thatch);
  assert.equal(world.village.enclosures.length, 0);
  world.finishPenConstruction();
  assert.equal(world.village.enclosures.length, 0);
  const site = world.village.penConstruction[0];
  for (let day = 0; day < HUSBANDRY.pen.work; day++) world.advanceDay();
  assert.ok(site.progress >= HUSBANDRY.pen.work);
  world.finishPenConstruction();
  assert.equal(world.village.enclosures.length, 1);
  assert.equal(validateWorld(world), true);
});

test('capture uses bait and labor, then the animal physically reaches the pen', () => {
  const { world, person, site } = preparedWorld(701);
  const pen = builtPen(world, site);
  const neighbor = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => world.getCell(site.x + dx, site.y + dy)).find(cell => cell?.terrain !== 'water');
  assert.ok(neighbor);
  const deer = world.makeAnimal('deer', neighbor.x, neighbor.y, 25, 'f');
  world.animals = [deer]; person.x = deer.x; person.y = deer.y;
  const grain = world.foodByType().grain;
  world.rand = () => 0;
  assert.equal(world.startCapture(person, deer, pen), true);
  assert.equal(world.foodByType().grain, grain - HUSBANDRY.feedGrain);
  assert.equal(deer.enclosureId, null);
  assert.equal(deer.ledById, person.id);
  assert.equal(validateWorld(world), true);
  for (let day = 0; day < 10 && !deer.enclosureId; day++) world.advanceLeading(person);
  assert.equal(deer.enclosureId, pen.id);
  assert.deepEqual({ x: deer.x, y: deer.y }, { x: pen.x, y: pen.y });
  assert.equal(validateWorld(world), true);
});

test('failed capture spends bait but never assigns enclosure', () => {
  const { world, person, site } = preparedWorld(702);
  const pen = builtPen(world, site);
  const boar = world.makeAnimal('boar', person.x, person.y, 30, 'm');
  world.animals = [boar];
  const grain = world.foodByType().grain;
  world.rand = () => 0.99;
  assert.equal(world.startCapture(person, boar, pen), false);
  assert.equal(world.foodByType().grain, grain - HUSBANDRY.feedGrain);
  assert.equal(boar.enclosureId, null);
  assert.equal(person.longTask, null);
  assert.equal(validateWorld(world), true);
});

test('feeding draws from finite grain once per month and starving captive loses health', () => {
  const { world, person, site } = preparedWorld(703);
  const pen = builtPen(world, site);
  const deer = world.makeAnimal('deer', pen.x, pen.y, 24, 'f');
  deer.enclosureId = pen.id; deer.hunger = 80;
  world.animals = [deer]; person.x = pen.x; person.y = pen.y;
  const grain = world.foodByType().grain;
  assert.equal(world.feedAnimal(person, deer), true);
  assert.equal(world.feedAnimal(person, deer), false);
  assert.equal(world.foodByType().grain, grain - HUSBANDRY.feedGrain);
  world.village.storage = [];
  world.getCell(pen.x, pen.y).plants = 0;
  deer.hunger = 89;
  const health = deer.health;
  world.updateAnimals();
  assert.ok(deer.health < health);
  assert.equal(validateWorld(world), true);
});

test('captives breed only with real food and room; save restores parents and pen', () => {
  const { world, person, site } = preparedWorld(704);
  const pen = builtPen(world, site);
  const mother = world.makeAnimal('deer', pen.x, pen.y, SPECIES.deer.maturity + 2, 'f');
  const father = world.makeAnimal('deer', pen.x, pen.y, SPECIES.deer.maturity + 2, 'm');
  mother.enclosureId = pen.id; father.enclosureId = pen.id;
  mother.hunger = father.hunger = 10;
  world.animals = [mother, father];
  const cell = world.getCell(pen.x, pen.y);
  cell.plants = 0;
  world.rand = () => 0;
  world.updateAnimals();
  assert.equal(mother.pregnant, 0);
  cell.plants = 500;
  world.updateAnimals();
  assert.equal(mother.pregnant, SPECIES.deer.gestation);
  for (let month = 0; month < SPECIES.deer.gestation; month++) world.updateAnimals();
  const baby = world.animals.find(animal => animal.motherId === mother.id);
  assert.ok(baby);
  assert.equal(baby.fatherId, father.id);
  assert.equal(baby.enclosureId, pen.id);
  delete world.rand;
  const restored = loadWorld(JSON.parse(JSON.stringify(saveWorld(world))));
  assert.equal(restored.animals.find(animal => animal.id === baby.id).enclosureId, pen.id);
});

test('save and resume keeps the animal, worker, and destination linked during transport', () => {
  const { world, person, site } = preparedWorld(705);
  const pen = builtPen(world, site);
  const far = world.randomLand(cell => cell.terrain === 'grass' && Math.abs(cell.x - pen.x) + Math.abs(cell.y - pen.y) > 6);
  const deer = world.makeAnimal('deer', far.x, far.y, 24, 'f');
  world.animals = [deer]; person.x = far.x; person.y = far.y;
  world.rand = () => 0;
  assert.equal(world.startCapture(person, deer, pen), true);
  delete world.rand;
  const restored = loadWorld(JSON.parse(JSON.stringify(saveWorld(world))));
  const worker = restored.people.find(item => item.id === person.id);
  const movedDeer = restored.animals.find(item => item.id === deer.id);
  assert.equal(worker.longTask.targetId, movedDeer.id);
  assert.equal(movedDeer.ledById, worker.id);
  for (let day = 0; day < 40 && !movedDeer.enclosureId; day++) restored.advanceLeading(worker);
  assert.equal(movedDeer.enclosureId, pen.id);
  assert.equal(validateWorld(restored), true);
});

test('an animal being led reserves the last pen place', () => {
  const { world, person, site } = preparedWorld(706);
  const pen = builtPen(world, site);
  const second = world.makePerson(person.x, person.y, 300, 'm');
  second.hunger = 10; second.health = 100;
  world.people.push(second);
  const occupants = [world.makeAnimal('deer', pen.x, pen.y, 24, 'f'), world.makeAnimal('deer', pen.x, pen.y, 24, 'm')];
  for (const animal of occupants) animal.enclosureId = pen.id;
  const wild = [world.makeAnimal('deer', person.x, person.y, 24, 'f'), world.makeAnimal('deer', second.x, second.y, 24, 'm')];
  world.animals = [...occupants, ...wild];
  world.rand = () => 0;
  assert.equal(world.startCapture(person, wild[0], pen), true);
  assert.equal(world.startCapture(second, wild[1], pen), false);
  assert.equal(wild[1].ledById, null);
  assert.equal(validateWorld(world), true);
});

test('destroying a pen releases its animals without deleting them', () => {
  const { world, site } = preparedWorld(707);
  const pen = builtPen(world, site);
  const deer = world.makeAnimal('deer', pen.x, pen.y, 24, 'f');
  deer.enclosureId = pen.id;
  world.animals = [deer];
  pen.health = 0.1;
  world.updatePens();
  assert.equal(world.village.enclosures.length, 0);
  assert.equal(world.animals.length, 1);
  assert.equal(deer.enclosureId, null);
  assert.equal(validateWorld(world), true);
});

test('a completed pen grazes finite plants from its actual footprint', () => {
  const { world, site } = preparedWorld(708);
  const pen = builtPen(world, site);
  pen.cells = world.penFootprint(site).map(cell => ({ x: cell.x, y: cell.y }));
  const deer = world.makeAnimal('deer', pen.x, pen.y, 24, 'f');
  deer.enclosureId = pen.id; deer.hunger = 50;
  world.animals = [deer];
  for (const cell of world.penCells(pen)) cell.plants = 0;
  const grass = world.penCells(pen).find(cell => Math.abs(cell.x - pen.x) + Math.abs(cell.y - pen.y) === 1);
  grass.plants = 6;
  world.updateAnimals();
  assert.equal(grass.plants, 0);
  assert.ok(deer.hunger < 50);
  assert.equal(validateWorld(world), true);
});

test('daily capture bait survives the month boundary in the resource chronicle', () => {
  const { world, person, site } = preparedWorld(709);
  const pen = builtPen(world, site);
  const deer = world.makeAnimal('deer', person.x, person.y, 24, 'f');
  world.animals = [deer];
  world.rand = () => 0;
  assert.equal(world.startCapture(person, deer, pen), true);
  delete world.rand;
  world.day = 29; world.phase = 'night';
  world.stepDay();
  assert.equal(world.monthlyRecords.at(-1).feedUsed, HUSBANDRY.feedGrain);
  assert.equal(world.feedUsedThisMonth, 0);
});

test('repairing a damaged pen consumes wood and worker hunger', () => {
  const { world, person, site } = preparedWorld(710);
  const pen = builtPen(world, site);
  person.x = pen.x; person.y = pen.y;
  pen.health = 30;
  const wood = world.village.wood, hunger = person.hunger;
  assert.equal(world.manageHusbandry(person), true);
  assert.equal(world.village.wood, wood - HUSBANDRY.repairWood);
  assert.equal(pen.health, 30 + HUSBANDRY.repairHealth);
  assert.ok(person.hunger > hunger);
});

test('a version 3 world upgrades animals without inventing a captive history', () => {
  const world = new World(711);
  const snapshot = saveWorld(world);
  snapshot.version = 3;
  delete snapshot.state.village.enclosures;
  delete snapshot.state.village.penConstruction;
  delete snapshot.state.feedUsedThisMonth;
  for (const person of snapshot.state.people) delete person.animalObservations;
  for (const animal of snapshot.state.animals) for (const key of ['enclosureId', 'ledById', 'ledToPenId', 'stress', 'lastFedMonth', 'motherId', 'fatherId', 'pregnancyFatherId']) delete animal[key];
  const restored = loadWorld(snapshot);
  assert.ok(restored.animals.every(animal => animal.enclosureId == null && animal.motherId == null));
  assert.equal(restored.village.enclosures.length, 0);
  assert.equal(saveWorld(restored).version, 4);
});

test('unmodified seeded simulation can build a pen, capture, and enclose an animal', () => {
  const world = new World(7);
  for (let month = 0; month < 100; month++) world.step();
  assert.ok(world.logs.some(event => event.action === 'pen-complete'));
  assert.ok(world.logs.some(event => event.action === 'capture'));
  assert.ok(world.logs.some(event => event.action === 'enclosed'));
  assert.equal(validateWorld(world), true);
});
