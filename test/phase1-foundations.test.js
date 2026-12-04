import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';
import { projectIso, unprojectIso } from '../src/ui/isometric.js';

const small = (preset, seed = 42) => new World(seed, { width: 44, height: 32, preset });

test('world presets retain a deterministic, shaped map with downhill river segments', () => {
  for (const preset of ['island', 'archipelago', 'continent', 'forest', 'grassland', 'dry', 'cold', 'rich', 'scarce', 'random']) for (const seed of [7, 29, 42, 91]) {
    const first = small(preset, seed), second = small(preset, seed);
    assert.deepEqual(first.cells, second.cells, preset);
    assert.ok(first.cells.flat().some(cell => cell.waterKind === 'lake'), preset);
    if (preset === 'continent') {
      assert.ok(first.cells.flat().some(cell => cell.waterKind === 'sea'), 'continent needs a coast');
      assert.ok(first.cells.flat().some(cell => cell.terrain === 'grass'), 'continent needs interior land');
    }
    for (const cell of first.cells.flat().filter(cell => cell.waterKind === 'river')) {
      assert.ok(cell.elevation >= 0 && cell.elevation <= 1);
      assert.ok(cell.flowTo, `river at ${cell.x},${cell.y} should drain`);
      assert.ok(first.getCell(...cell.flowTo).elevation <= cell.elevation, `river at ${cell.x},${cell.y} flows uphill`);
    }
  }
  assert.notDeepEqual(small('island', 7).cells, small('island', 29).cells);
});

test('daily water budget includes floods, rainfall, losses and animal drinking', () => {
  const world = small('island');
  const initial = world.waterQuantity();
  world.trigger('flood', world.village);
  for (let day = 0; day < 30; day++) { world.stepDay(); world.stepDay(); }
  const ledger = world.waterLedger;
  const expected = ledger.initial + ledger.input - ledger.evaporation - ledger.uptake - ledger.ocean;
  assert.equal(ledger.days, 30);
  assert.ok(Math.abs(initial - ledger.initial) < 1e-7);
  assert.ok(Math.abs(expected - world.waterQuantity()) < 1e-6);
  assert.ok(Math.abs(ledger.current - world.waterQuantity()) < 1e-6);
  assert.ok(Math.abs(ledger.error) < 1e-6);
});

test('thirsty deer seeks finite fresh water and prolonged dehydration causes death', () => {
  const world = small('dry');
  const source = world.landCells().find(cell => cell.x < world.width - 3 && world.getCell(cell.x + 1, cell.y).terrain !== 'water' && world.getCell(cell.x + 2, cell.y).terrain !== 'water' && !world.nearestDrinkSite(cell, 2));
  assert.ok(source);
  const water = world.getCell(source.x + 2, source.y);
  water.surfaceWater = 5;
  const deer = world.makeAnimal('deer', source.x, source.y, 24, 'f');
  deer.thirst = 90;
  world.animals = [deer];
  world.advanceDay();
  assert.equal(deer.task, '尋找水源');
  assert.ok(Math.abs(deer.x - water.x) + Math.abs(deer.y - water.y) < 2);
  world.updateBiologyDay();
  assert.ok(deer.thirst < 90);
  assert.ok(water.surfaceWater < 5);
  for (const cell of world.cells.flat()) { cell.surfaceWater = 0; cell.soilWater = 0; cell.plants = 0; }
  for (let day = 0; day < 240 && deer.health > 0; day++) world.updateBiologyDay();
  assert.ok(deer.health <= 0);
  assert.equal(deer.deathCause, 'dehydration');
});

test('animal death causes account for every removed animal', () => {
  const world = small('island');
  world.people = [];
  const initial = world.animals.length;
  let births = 0, deaths = 0;
  for (let month = 0; month < 12; month++) {
    world.step();
    const record = world.monthlyRecords.at(-1);
    births += Object.values(record.animalBirths).reduce((sum, count) => sum + count, 0);
    deaths += Object.values(record.animalDeaths).reduce((sum, count) => sum + count, 0);
  }
  assert.equal(initial + births - deaths, world.animals.length);
  assert.equal(Object.values(world.animalDeathCauses).reduce((sum, count) => sum + count, 0), deaths);
});

test('a predator must kill reachable prey before hunger falls', () => {
  const world = small('island');
  const site = world.randomLand();
  const wolf = world.makeAnimal('wolf', site.x, site.y, 30, 'm');
  const deer = world.makeAnimal('deer', site.x, site.y, 24, 'f');
  wolf.hunger = 80; deer.health = 50;
  world.people = []; world.animals = [wolf, deer];
  world.rand = () => 0;
  world.advanceDay();
  assert.ok(deer.health <= 0);
  assert.equal(deer.deathCause, 'predation');
  assert.ok(wolf.hunger < 80);
});

test('drought draws down soil water and sustained rain replenishes it', () => {
  const world = small('island');
  const cell = world.landCells().find(tile => tile.terrain === 'grass' && tile.soilWater > 30);
  assert.ok(cell);
  const initial = cell.soilWater;
  world.weather = 'drought';
  for (let day = 0; day < 45; day++) world.updateHydrologyDay();
  const dry = cell.soilWater;
  assert.ok(dry < initial);
  world.weather = 'rain';
  for (let day = 0; day < 45; day++) world.updateHydrologyDay();
  assert.ok(cell.soilWater > dry);
  assert.ok(Math.abs(world.waterLedger.current - world.waterQuantity()) < 1e-6);
});

test('rain and fuel depletion extinguish an active wildfire', () => {
  const world = small('grassland');
  const cell = world.landCells().find(tile => tile.plants > 10 && tile.terrain === 'grass');
  assert.ok(cell);
  world.trigger('fire', cell);
  assert.equal(cell.hazard, 'fire');
  const afterIgnition = cell.plants;
  world.weather = 'rain';
  for (let day = 0; day < 30; day++) { world.updateHydrologyDay(); world.updateFireDay(); }
  assert.ok(cell.plants <= afterIgnition);
  assert.equal(cell.hazard, null);
  assert.equal(cell.fireIntensity, 0);
});

test('cold preset lowers local temperature and flood water recedes', () => {
  const normal = small('island'), cold = small('cold');
  normal.updateHydrologyDay(); cold.updateHydrologyDay();
  const point = normal.village;
  assert.ok(cold.getCell(point.x, point.y).temperature < normal.getCell(point.x, point.y).temperature);
  const flooded = normal.getCell(point.x, point.y);
  normal.trigger('flood', flooded);
  const peak = flooded.surfaceWater;
  for (let day = 0; day < 60; day++) normal.updateHydrologyDay();
  assert.ok(flooded.surfaceWater < peak);
});

test('save and resume preserve the same daily ecology and random stream', () => {
  const first = small('dry');
  for (let tick = 0; tick < 19; tick++) first.stepDay();
  const restored = loadWorld(saveWorld(first));
  for (let tick = 0; tick < 41; tick++) { first.stepDay(); restored.stepDay(); }
  assert.deepEqual(saveWorld(first), saveWorld(restored));
});

test('height-aware isometric projection selects each tile center', () => {
  const world = small('forest');
  for (const row of world.cells) for (const cell of row) {
    const point = projectIso(world, cell.x, cell.y, cell.elevation);
    assert.deepEqual(unprojectIso(world, point.x, point.y), { x: cell.x, y: cell.y });
  }
});
