import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/simulation/World.js';
import { saveWorld } from '../src/simulation/persistence.js';

test('fast rendering can show every simulated movement without changing saved state', () => {
  const world = new World(71, { width: 44, height: 32 });
  world.enableVisualSteps();
  const start = world.randomLand(cell => [0, 1, 2, 3].every(dx => world.canEnter(world.people[0], cell.x + dx, cell.y)));
  assert.ok(start);
  const person = world.people[0];
  person.x = start.x; person.y = start.y;
  for (let i = 0; i < 4; i++) world.moveToward(person, { x: start.x + 3, y: start.y }, 1);
  const trace = world.consumeVisualSteps().find(item => !item.species);
  assert.ok(trace?.points.length >= 2);
  const points = trace.points.filter(Boolean);
  for (let i = 1; i < points.length; i++) assert.equal(Math.abs(points[i][0] - points[i - 1][0]) + Math.abs(points[i][1] - points[i - 1][1]), 1);
  assert.equal(world.consumeVisualSteps().length, 0);
  assert.equal(Object.hasOwn(saveWorld(world).state, '_visualSteps'), false);
  assert.equal(Object.hasOwn(saveWorld(world).state, '_captureVisualSteps'), false);
});
