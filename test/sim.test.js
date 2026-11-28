import test from 'node:test';
import assert from 'node:assert/strict';
import { World, WIDTH, HEIGHT } from '../sim.js';

test('same seed produces the same evolving world', () => {
  const a = new World(1234);
  const b = new World(1234);
  for (let month = 0; month < 60; month++) { a.step(); b.step(); }
  assert.deepEqual(a.summary(), b.summary());
  assert.deepEqual(a.history, b.history);
});

test('all living agents stay on land through decades of simulation', () => {
  const world = new World(42);
  for (let month = 0; month < 360; month++) {
    world.step();
    for (const agent of [...world.people, ...world.animals]) {
      assert.ok(agent.x >= 0 && agent.x < WIDTH && agent.y >= 0 && agent.y < HEIGHT);
      assert.ok(world.isLand(agent.x, agent.y));
    }
  }
  assert.ok(world.births > 0, 'people should reproduce when supported');
  for (const kind of ['fire', 'tools', 'farming']) assert.equal(world.technology[kind], world.people.some(person => world.knows(person, kind)));
});

test('famine and missing shelter stop human pregnancy', () => {
  const world = new World(7);
  for (let month = 0; month < 24; month++) {
    world.village.storage = [];
    world.village.houses = [];
    world.step();
  }
  assert.equal(world.people.filter(person => person.pregnant > 0).length, 0);
});

test('disasters change the ecosystem and can cause extinction', () => {
  const world = new World(55);
  const target = world.randomLand();
  const before = world.landCells().filter(cell => Math.abs(cell.x - target.x) + Math.abs(cell.y - target.y) <= 3).reduce((sum, cell) => sum + cell.plants, 0);
  world.trigger('fire', target);
  const after = world.landCells().filter(cell => Math.abs(cell.x - target.x) + Math.abs(cell.y - target.y) <= 3).reduce((sum, cell) => sum + cell.plants, 0);
  assert.ok(after < before);
  world.trigger('drought');
  assert.equal(world.weather, 'drought');
  world.animals = world.animals.filter(animal => animal.species !== 'wolf');
  world.step();
  assert.ok(world.extinct.has('wolf'));
  assert.ok(world.logs.some(entry => entry.message.includes('絕種')));
});

test('meteor damages nearby organisms and dinosaur event creates a breeding pair', () => {
  const world = new World(9);
  const person = world.people[0];
  const health = person.health;
  world.trigger('meteor', { x: person.x, y: person.y });
  assert.ok(person.health < health);
  world.trigger('dinosaur', { x: person.x, y: person.y });
  assert.equal(world.population('dinosaur'), 2);
  assert.deepEqual(new Set(world.animals.filter(a => a.species === 'dinosaur').map(a => a.sex)), new Set(['m', 'f']));
});

test('people flee from a nearby dinosaur', () => {
  const world = new World(19);
  const person = world.people[0];
  world.animals = [world.makeAnimal('dinosaur', person.x, person.y, 40, 'm')];
  const start = { x: person.x, y: person.y };
  world.updatePeople();
  assert.equal(person.task, '逃離恐龍');
  assert.ok(Math.abs(person.x - start.x) + Math.abs(person.y - start.y) > 0);
});
