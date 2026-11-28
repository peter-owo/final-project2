import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim.js';
import { ACTIONS, LIFE, TREE } from '../rules/index.js';

test('work increases hunger while eating stored food reduces it', () => {
  const world = new World(14);
  const person = world.people[0];
  const treeCell = world.randomLand(cell => cell.tree && cell.tree.size >= TREE.minimumChopSize);
  person.hunger = 20;
  const woodBefore = world.village.wood;
  const treeHealthBefore = treeCell.tree.health;
  assert.equal(world.chopTree(person, treeCell), true);
  assert.equal(person.hunger, 20 + ACTIONS.chopTree.hungerCost);
  assert.ok(world.village.wood > woodBefore);
  assert.equal(treeCell.tree.health, treeHealthBefore - ACTIONS.chopTree.treeDamage);

  person.x = world.village.x;
  person.y = world.village.y;
  person.hunger = 80;
  world.people = [person];
  world.animals = [];
  world.village.food = 100;
  world.updatePeople();
  assert.ok(person.hunger < 80);
  assert.ok(world.village.food < 100);
});

test('planting consumes seeds and the new tree grows with water', () => {
  const world = new World(25);
  const person = world.people[0];
  const cell = world.randomLand(c => c.terrain === 'grass' && !c.tree);
  person.hunger = 20;
  cell.moisture = 70;
  world.village.seeds = 5;
  assert.equal(world.plantTree(person, cell), true);
  assert.equal(world.village.seeds, 4);
  assert.equal(person.hunger, 20 + ACTIONS.plantTree.hungerCost);
  assert.equal(cell.tree.age, 0);
  const size = cell.tree.size;
  world.weather = 'rain';
  world.updateLand();
  assert.equal(cell.tree.age, 1);
  assert.ok(cell.tree.size > size);
  cell.tree.health = 5;
  cell.moisture = 0;
  world.weather = 'drought';
  world.updateLand();
  assert.equal(cell.tree, null);
});

test('disease and injury damage human health', () => {
  const world = new World(33);
  const person = world.people[0];
  world.people = [person];
  world.animals = [];
  person.health = LIFE.maximumHealth;
  person.hunger = 50;
  person.disease = 4;
  person.injury = 12;
  world.updatePeople();
  assert.ok(person.health < LIFE.maximumHealth);
  assert.equal(person.disease, 3);
  assert.ok(person.injury < 12);
});

test('predators use the same hunger and health system as humans', () => {
  const world = new World(40);
  const spot = world.randomLand();
  const dinosaur = world.makeAnimal('dinosaur', spot.x, spot.y, 40, 'm');
  dinosaur.hunger = 95;
  world.animals = [dinosaur];
  world.people = [];
  world.weather = 'cold';
  world.updateAnimals();
  assert.equal(dinosaur.hunger, LIFE.maximumHunger);
  assert.ok(dinosaur.health < LIFE.maximumHealth);
});

test('farm work costs hunger and rain yields more food than drought', () => {
  const world = new World(44);
  const person = world.people[0];
  person.x = world.village.x;
  person.y = world.village.y;
  person.hunger = 10;
  world.technology.farming = true;
  world.village.farmPlots = 1;
  world.getCell(person.x, person.y).moisture = 70;
  world.village.food = 0;
  world.weather = 'rain';
  assert.equal(world.farm(person), true);
  const rainyHarvest = world.village.food;
  assert.equal(person.hunger, 10 + ACTIONS.farm.hungerCost);
  assert.equal(world.farm(person), false, 'a plot supports one worker per month');
  world.farmWorkersThisMonth = 0;
  world.village.food = 0;
  world.weather = 'drought';
  assert.equal(world.farm(person), true);
  assert.ok(world.village.food < rainyHarvest);
});

test('building and expanding farms consume labor and materials', () => {
  const world = new World(67);
  const person = world.people[0];
  person.x = world.village.x;
  person.y = world.village.y;
  person.hunger = 10;
  world.village.wood = 80;
  world.village.shelter = 1;
  const woodBefore = world.village.wood;
  assert.equal(world.buildShelter(person), true);
  assert.equal(world.village.shelter, 2);
  assert.ok(world.village.wood < woodBefore);
  assert.equal(person.hunger, 10 + ACTIONS.buildShelter.hungerCost);

  world.technology.farming = true;
  world.village.farmPlots = 0;
  world.village.seeds = 5;
  const materials = { wood: world.village.wood, seeds: world.village.seeds };
  assert.equal(world.openFarmPlot(person), true);
  assert.equal(world.village.farmPlots, 1);
  assert.ok(world.village.wood < materials.wood);
  assert.ok(world.village.seeds < materials.seeds);
  assert.equal(person.hunger, 10 + ACTIONS.buildShelter.hungerCost + ACTIONS.openFarmPlot.hungerCost);
});
