import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim.js';
import { ACTIONS, LIFE, TREE, BUILDINGS, DAY } from '../rules/index.js';

test('work increases hunger while eating stored food reduces it', () => {
  const world = new World(14);
  const person = world.people[0];
  const treeCell = world.randomLand(cell => cell.tree && cell.tree.size >= TREE.minimumChopSize);
  person.hunger = 20;
  const woodBefore = world.village.wood;
  const treeHealthBefore = treeCell.tree.health;
  assert.equal(world.chopTree(person, treeCell), true);
  assert.equal(person.hunger, 20 + ACTIONS.chopTree.hungerCost);
  assert.ok(person.cargo.some(item => item.type === 'wood'));
  person.x = world.village.x; person.y = world.village.y;
  world.deliverCargo(person);
  assert.ok(world.village.wood > woodBefore);
  assert.equal(treeCell.tree.health, treeHealthBefore - ACTIONS.chopTree.treeDamage);

  const house = world.homeOf(person);
  person.x = house.x;
  person.y = house.y;
  person.hunger = 80;
  world.people = [person];
  world.animals = [];
  world.village.storage = [];
  world.storeFood('meat', 5);
  const storedBefore = world.totalFood();
  world.updatePeople();
  assert.ok(person.hunger < 80);
  assert.ok(world.totalFood() < storedBefore);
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

test('farm work costs hunger and harvest waits for growth; drought lowers yield', () => {
  function harvest(weather) {
    const world = new World(44);
    const person = world.people[0];
    person.x = world.village.x; person.y = world.village.y; person.hunger = 10;
    person.knowledge.farming = { status: 'learned', evidence: 3, confidence: 1 }; world.village.wood = 100; world.village.seeds = 10;
    world.village.storage = [];
    assert.equal(world.openFarmPlot(person), true);
    const field = world.village.fields[0];
    world.getCell(field.x, field.y).moisture = 70;
    world.weather = weather;
    assert.equal(world.farm(person), true);
    assert.equal(world.foodByType().grain, 0, 'sowing does not create food');
    assert.equal(world.farm(person), false, 'a field supports one worker per month');
    for (let month = 0; month < 4; month++) { world.month++; world.updateCrops(); }
    if (field.phase === 'ripe') { world.farmWorkersThisMonth = 0; world.farm(person); }
    return world.foodByType().grain;
  }
  assert.ok(harvest('rain') > harvest('drought'));
});

test('building and expanding farms consume labor and materials', () => {
  const world = new World(67);
  const person = world.people[0];
  person.x = world.village.x;
  person.y = world.village.y;
  person.hunger = 10;
  world.village.wood = 80;
  world.village.houses = world.village.houses.slice(0, 1);
  for (const worker of world.people) { worker.x = world.village.x; worker.y = world.village.y; }
  const woodBefore = world.village.wood;
  assert.equal(world.buildShelter(person), true);
  assert.equal(world.village.houses.length, 1);
  assert.equal(world.village.construction.length, 1);
  assert.ok(world.village.wood < woodBefore);
  assert.equal(person.hunger, 10 + ACTIONS.buildShelter.hungerCost);
  for (let day = 0; day < DAY.daysPerMonth * 2; day++) world.stepDay();
  assert.ok(world.village.houses.length >= 2);

  person.knowledge.farming = { status: 'learned', evidence: 3, confidence: 1 };
  world.village.farmPlots = 0;
  world.village.seeds = 5;
  const materials = { wood: world.village.wood, seeds: world.village.seeds };
  assert.equal(world.openFarmPlot(person), true);
  assert.equal(world.village.farmPlots, 1);
  assert.ok(world.village.wood < materials.wood);
  assert.ok(world.village.seeds < materials.seeds);
  assert.ok(person.hunger >= ACTIONS.openFarmPlot.hungerCost);
});

test('house count controls warehouse capacity and overflow is discarded', () => {
  const world = new World(12);
  const originalCapacity = world.storageCapacity();
  world.village.storage = [];
  assert.equal(world.storeFood('grain', originalCapacity + 20), originalCapacity);
  assert.equal(world.totalFood(), originalCapacity);
  world.village.houses.pop();
  world.enforceStorageCapacity();
  assert.equal(world.totalFood(), world.storageCapacity());
  assert.ok(world.storageCapacity() < originalCapacity);
});

test('meteor can destroy a house and reduce available food storage', () => {
  const world = new World(24);
  const house = world.village.houses[0];
  const capacity = world.storageCapacity();
  world.people = [];
  world.trigger('meteor', { x: house.x, y: house.y });
  world.updateHouses();
  assert.ok(world.storageCapacity() < capacity);
  assert.ok(world.totalFood() <= world.storageCapacity());
  assert.ok(world.logs.some(entry => entry.message.includes('房子倒塌')));
});

test('meat nourishes far more than gathered food and eating requires a house', () => {
  const world = new World(17);
  const person = world.people[0];
  world.village.storage = [];
  world.storeFood('berries', 1);
  const remote = world.randomLand(cell => world.village.houses.every(house => Math.abs(house.x - cell.x) + Math.abs(house.y - cell.y) > 2));
  person.x = remote.x; person.y = remote.y; person.hunger = 80;
  assert.equal(world.eatStoredFood(person), 0);
  const house = world.homeOf(person);
  person.x = house.x; person.y = house.y;
  const berries = world.eatStoredFood(person);
  world.village.storage = [];
  world.storeFood('meat', 1);
  person.hunger = 80;
  const meat = world.eatStoredFood(person);
  assert.ok(meat > berries * 5);
});

test('freshness declines and gathered food spoils before grain', () => {
  const world = new World(18);
  world.village.storage = [];
  world.storeFood('berries', 2);
  world.storeFood('grain', 2);
  for (let i = 0; i < 3; i++) world.updateStorage();
  assert.equal(world.foodByType().berries, 0);
  assert.equal(world.foodByType().grain, 2);
  assert.ok(world.foodWasteThisMonth > 0);
});

test('foraging alone cannot maintain a tribe without prey or farming', () => {
  const world = new World(7);
  world.animals = [];
  world.village.storage = [];
  const initialPopulation = world.people.length;
  for (let month = 0; month < 16; month++) { world.village.seeds = 0; world.step(); }
  assert.ok(world.people.length < initialPopulation);
  assert.equal(world.foodByType().meat, 0);
  assert.ok(world.monthlyRecords.length >= 17);
});

test('a mature society without animals or crops cannot live on gathering alone', () => {
  const world = new World(29);
  for (let month = 0; month < 60; month++) world.step();
  const before = world.people.length;
  assert.ok(before >= 12);
  assert.ok(world.village.fields.length >= 10);
  assert.ok(world.village.enclosures.length > 0);
  world.animals = [];
  world.village.fields = []; world.village.farmPlots = 0; world.village.seeds = 0;
  for (const person of world.people) delete person.knowledge.farming;
  for (let month = 0; month < 100; month++) {
    for (const place of world.settlements) { place.fields = []; place.farmPlots = 0; place.seeds = 0; }
    for (const person of world.people) delete person.knowledge.farming;
    world.step();
  }
  assert.ok(world.people.length < before);
  assert.equal(world.foodByType().meat, 0);
  assert.ok(world.totalFood() <= world.storageCapacity());
});

test('chronicle retains every event and every monthly snapshot', () => {
  const world = new World(30);
  for (let i = 0; i < 120; i++) world.log(`事件 ${i}`, 'test');
  for (let i = 0; i < 24; i++) world.step();
  const chronicle = world.exportChronicle();
  assert.equal(chronicle.events.length, world.logs.length);
  assert.ok(chronicle.events.length > 80);
  assert.equal(chronicle.months.length, 25);
  assert.equal(chronicle.months.at(-1).month, 24);
  assert.ok(chronicle.months.every(month => month.food <= month.foodCapacity));
  assert.ok('animalBirths' in chronicle.months.at(-1));
  assert.ok('lostFood' in chronicle.months.at(-1));
});

test('each resident keeps one home and returns there at night', () => {
  const world = new World(91);
  assert.ok(world.people.every(person => world.homeOf(person)));
  for (const house of world.village.houses) assert.ok(world.people.filter(person => person.homeId === house.id).length <= BUILDINGS[house.type].residents);
  const person = world.people[0];
  const home = world.homeOf(person);
  const work = world.landCells().find(cell => Math.abs(cell.x - home.x) + Math.abs(cell.y - home.y) === 2);
  person.x = home.x; person.y = home.y; person.workX = work.x; person.workY = work.y;
  world.stepDay();
  assert.equal(world.phase, 'night');
  world.stepDay();
  assert.equal(world.phase, 'day');
  assert.ok(person.sheltered);
  assert.ok(Math.abs(person.x - home.x) + Math.abs(person.y - home.y) <= 1);
});

test('homeless residents sleep outside and an expedition may miss home', () => {
  const world = new World(92);
  const person = world.people[0];
  world.people = [person];
  world.village.houses = [];
  world.assignHomes();
  world.advanceNight();
  assert.equal(person.homeId, null);
  assert.equal(person.sheltered, false);
  assert.equal(person.outsideNights, 1);

  const house = world.makeHouse('wood', world.getCell(person.x, person.y));
  world.village.houses.push(house);
  world.assignHomes();
  const far = world.randomLand(cell => Math.abs(cell.x - house.x) + Math.abs(cell.y - house.y) > DAY.nightTravel + 2);
  person.x = far.x; person.y = far.y; person.onExpedition = true;
  world.advanceNight();
  assert.equal(person.sheltered, false);
  assert.equal(person.outsideNights, 2);
});

test('stone houses need finite materials and construction work before occupancy', () => {
  const world = new World(93);
  for (const worker of world.people) { worker.x = world.village.x; worker.y = world.village.y; }
  world.village.houses = world.village.houses.slice(0, 1);
  world.village.wood = 100; world.village.stone = 100; world.village.thatch = 100;
  const before = { wood: world.village.wood, stone: world.village.stone, thatch: world.village.thatch };
  assert.equal(world.buildShelter(world.people[0]), true);
  const site = world.village.construction[0];
  assert.equal(site.type, 'stone');
  assert.equal(world.village.houses.length, 1);
  for (const [resource, amount] of Object.entries(BUILDINGS.stone.materials)) assert.equal(world.village[resource], before[resource] - amount);
  for (let day = 0; day < DAY.daysPerMonth * 2; day++) world.stepDay();
  assert.ok(world.village.houses.some(house => house.type === 'stone' && house.x === site.x && house.y === site.y));
});

test('foraging takes only berries present on the tile and boars compete for them', () => {
  const world = new World(94);
  const person = world.people[0];
  const cell = world.getCell(person.x, person.y);
  cell.berries = 0.4; cell.thatch = 0;
  world.village.storage = [];
  assert.equal(world.forage(person, cell), true);
  assert.equal(cell.berries, 0);
  assert.ok(world.foodByType().berries <= 0.4);
  assert.equal(world.forage(person, cell), false);
  cell.berries = 0.35; cell.plants = 60;
  const boar = world.makeAnimal('boar', cell.x, cell.y, 20);
  world.animals = [boar];
  world.updateAnimals();
  assert.equal(cell.berries, 0);
});

test('predators gain food only after killing prey and meteor depletes fertility', () => {
  const world = new World(95);
  const cell = world.randomLand(c => c.terrain === 'grass');
  const wolf = world.makeAnimal('wolf', cell.x, cell.y, 20);
  const deer = world.makeAnimal('deer', cell.x, cell.y, 20);
  wolf.hunger = 70; deer.health = 100;
  world.animals = [wolf, deer];
  world.rand = () => 0;
  world.updateAnimals();
  assert.ok(deer.health > 0);
  assert.ok(wolf.hunger >= 70);
  deer.health = 1;
  world.updateAnimals();
  assert.ok(wolf.hunger < 70);
  const fertility = cell.fertility;
  world.trigger('meteor', cell);
  assert.ok(cell.fertility < fertility);
  assert.equal(cell.terrain, 'hill');
});
