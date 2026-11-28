import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim.js';
import { HUMAN, BUILDINGS } from '../rules/index.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';
import { validateWorld } from '../src/simulation/validate.js';

function distantPair() {
  const world = new World(410);
  const [mother, father] = world.people;
  world.people = [mother, father]; world.animals = [];
  const [houseA, houseB] = world.village.houses;
  const far = world.randomLand(cell => cell.terrain === 'grass' && Math.abs(cell.x - houseA.x) + Math.abs(cell.y - houseA.y) > HUMAN.mateRadius + 6);
  houseB.x = far.x; houseB.y = far.y;
  mother.sex = 'f'; father.sex = 'm';
  for (const person of [mother, father]) { person.age = 300; person.hunger = 10; person.health = 100; person.pregnant = 0; person.cooldown = 0; person.socialNeed = 24; }
  mother.homeId = houseA.id; father.homeId = houseB.id;
  mother.x = houseA.x; mother.y = houseA.y; father.x = houseB.x; father.y = houseB.y;
  world.village.storage = [];
  world.storeFood('grain', world.storageCapacity());
  world.forcedWeather = 'clear'; world.forcedMonths = 12;
  return { world, mother, father, houseA, houseB };
}

test('two adults in distant homes meet, form a relationship, and have a child without a housing shortcut', () => {
  const { world, mother, father, houseA, houseB } = distantPair();
  assert.notEqual(houseA.id, houseB.id);
  world.rand = () => 0; // Deterministic successful decision after real contact.
  for (let month = 0; month < 11; month++) world.step();
  const child = world.people.find(person => person.motherId === mother.id);
  assert.ok(child);
  assert.equal(child.fatherId, father.id);
  assert.equal(mother.partnerId, father.id);
  assert.equal(father.partnerId, mother.id);
  assert.equal(mother.homeId, father.homeId);
  assert.ok(world.logs.some(event => event.action === 'meet-plan'));
  assert.ok(world.logs.some(event => event.action === 'relocate-complete'));
  assert.ok(world.logs.some(event => event.action === 'pregnancy'));
  assert.equal(validateWorld(world), true);
});

test('sharing a house is insufficient without actual contact and a partner', () => {
  const { world, mother, father } = distantPair();
  father.homeId = mother.homeId;
  world.rand = () => 0;
  world.updatePeople();
  assert.equal(mother.partnerId, null);
  assert.equal(mother.pregnant, 0);
});

test('distance with no reachable contact cannot create a pregnancy', () => {
  const { world, mother } = distantPair();
  world.moveToward = () => {};
  world.rand = () => 0;
  for (let month = 0; month < 3; month++) world.step();
  assert.equal(mother.partnerId, null);
  assert.equal(mother.pregnant, 0);
  assert.equal(world.logs.some(event => event.action === 'pregnancy'), false);
});

test('two movers cannot reserve the final bed twice', () => {
  const world = new World(411);
  const house = world.village.houses[0];
  world.village.houses = [house];
  world.enforceStorageCapacity();
  world.people = world.people.slice(0, BUILDINGS[house.type].residents + 1);
  for (const person of world.people) { person.homeId = null; person.age = 300; person.relocationCooldownUntil = 0; }
  for (const person of world.people.slice(0, BUILDINGS[house.type].residents - 1)) person.homeId = house.id;
  const [first, second] = world.people.slice(-2);
  assert.equal(world.startRelocation(first), true);
  assert.equal(world.startRelocation(second), false);
  assert.equal(world.village.reservations.length, 1);
  assert.equal(validateWorld(world), true);
});

test('version 2 save migrates without invented parents or relationships', () => {
  const world = new World(412);
  const old = saveWorld(world);
  old.version = 2;
  delete old.state.relationships; delete old.state.households; delete old.state.peopleArchive;
  delete old.state.village.reservations;
  for (const person of old.state.people) for (const key of ['temporaryShelterId','householdId','motherId','fatherId','caregiverId','partnerId','pregnancyFatherId','lastConceptionContactDay','socialNeed','knownPeople','longTask','relocationCooldownUntil','lastSocialContactDay']) delete person[key];
  const restored = loadWorld(old);
  assert.equal(restored.relationships && Object.keys(restored.relationships).length, 0);
  assert.ok(restored.people.every(person => person.motherId == null && person.partnerId == null));
  assert.equal(saveWorld(restored).version, 6);
});

test('relocation plan and reservation survive a save and resume', () => {
  const world = new World(413);
  const person = world.people[0];
  person.homeId = null; person.age = 300;
  assert.equal(world.startRelocation(person), true);
  const restored = loadWorld(JSON.parse(JSON.stringify(saveWorld(world))));
  const mover = restored.people.find(item => item.id === person.id);
  assert.equal(mover.longTask?.type, 'relocate');
  assert.equal(restored.village.reservations[0].personId, mover.id);
  for (let day = 0; day < 25 && mover.longTask; day++) { restored.advanceSocialDay(); restored.day++; }
  assert.ok(mover.homeId != null);
  assert.equal(restored.village.reservations.length, 0);
  assert.equal(validateWorld(restored), true);
});

test('a hungry worker pauses travel and can return home at night', () => {
  const world = new World(414);
  const person = world.people[0];
  const home = world.homeOf(person);
  const far = world.randomLand(cell => Math.abs(cell.x - home.x) + Math.abs(cell.y - home.y) >= 4);
  person.x = far.x; person.y = far.y; person.hunger = 80;
  person.longTask = { id: ++world.id, type: 'meet', targetId: world.people[1].id, x: world.village.x, y: world.village.y, createdDay: 0, expiresDay: 45, status: 'active', progress: 0 };
  person.onExpedition = true;
  world.rand = () => 0;
  const before = Math.abs(person.x - home.x) + Math.abs(person.y - home.y);
  world.advanceSocialDay();
  assert.equal(person.longTask.status, 'paused');
  assert.equal(person.onExpedition, false);
  world.advanceNight();
  assert.ok(Math.abs(person.x - home.x) + Math.abs(person.y - home.y) < before);
});
