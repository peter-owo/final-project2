import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../sim.js';
import { saveWorld, loadWorld } from '../src/simulation/persistence.js';
import { validateWorld } from '../src/simulation/validate.js';

test('population ledger conserves residents through deaths and reports capacity separately', () => {
  const world = new World(810, { width: 44, height: 32 });
  const initial = world.people.length;
  world.people[0].health = 0;
  world.updatePeople();
  world.recordPopulation();
  const record = world.village.populationSummary.current;
  assert.equal(record.population, initial - 1);
  assert.equal(record.deaths, 1);
  assert.equal(record.population, initial + record.births - record.deaths + record.arrivals - record.departures);
  assert.equal(world.village.populationSummary.carryingCapacity.housing >= 0, true);
  assert.equal(validateWorld(world), true);
});

test('version 8 save migrates into one polity without adding people or assets', () => {
  const world = new World(811, { width: 44, height: 32 });
  const save = saveWorld(world);
  save.version = 8;
  delete save.state.polities;
  delete save.state.conflicts;
  delete save.state.populationEvents;
  for (const place of save.state.settlements) {
    delete place.polityId; delete place.populationHistory; delete place.lastResidentIds; delete place.tools;
  }
  for (const person of save.state.people) { delete person.nutritionHistory; delete person.skills; }
  save.state.village = structuredClone(save.state.settlements[0]);
  const loaded = loadWorld(save);
  assert.equal(loaded.people.length, world.people.length);
  assert.equal(loaded.village.houses.length, world.village.houses.length);
  assert.equal(loaded.polities.length, 1);
  assert.equal(saveWorld(loaded).version, 10);
});

test('small and unstable settlements cannot launch a normal colony', () => {
  const world = new World(812, { width: 44, height: 32 });
  const readiness = world.colonyReadiness(world.village);
  assert.equal(readiness.ready, false);
  assert.ok(readiness.blockers.includes('母聚落人口不足'));
});

test('food stored during daily simulation remains in the monthly production ledger', () => {
  const world = new World(813, { width: 44, height: 32 });
  world.village.storage = [];
  world.storeFood('meat', 1);
  const contribution = world.village.foodInThisMonth;
  world.step();
  assert.ok(world.village.economyHistory.at(-1).foodIn >= contribution);
});

test('a disputed border creates contact without instantly starting a war or annexation', () => {
  const world = new World(814, { width: 44, height: 32 });
  const origin = world.village;
  const site = world.nearbyCells(origin, 7, cell => Math.abs(cell.x - origin.x) + Math.abs(cell.y - origin.y) >= 4)[0];
  const rival = { ...structuredClone(origin), id: ++world.id, name: 'Rival', x: site.x, y: site.y, parentId: null,
    houses: [], storage: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [],
    farmPlots: 0, economyHistory: [], populationHistory: [], lastResidentIds: [], status: 'active', stage: 'independent' };
  world.settlements.push(rival);
  const polity = world.makePolity(rival);
  rival.polityId = polity.id;
  world.polities.push(polity);
  for (const person of world.people.slice(0, 3)) { person.settlementId = rival.id; person.homeId = null; rival.lastResidentIds.push(person.id); }
  for (const cell of world.nearbyCells(origin, 9).slice(0, 30)) world.territory[`${cell.x},${cell.y}`] = { [origin.id]: 60, [rival.id]: 60 };
  for (let month = 1; month <= 3; month++) { world.month = month; world.updateBorderRelations(); }
  assert.ok(world.polities[0].relations[polity.id]);
  assert.equal(world.conflicts.length, 0);
  const dispute = { id: ++world.id, a: world.polities[0].id, b: polity.id, aggressorId: world.polities[0].id, defenderId: polity.id, status: 'proposed', proposedMonth: world.month, border: { x: site.x, y: site.y } };
  world.conflicts.push(dispute);
  world.updateConflicts();
  assert.equal(dispute.status, 'negotiating');
  world.month++;
  world.updateConflicts();
  assert.equal(dispute.status, 'resolved');
  assert.equal(rival.polityId, polity.id);
  assert.equal(rival.stage, 'independent');
});

test('connected settlements in one polity merge residents and buildings once', () => {
  const world = new World(815, { width: 44, height: 32 });
  const parent = world.village;
  const site = world.nearbyCells(parent, 6, cell => Math.abs(cell.x - parent.x) + Math.abs(cell.y - parent.y) >= 4)[0];
  const house = parent.houses.pop();
  const child = { ...structuredClone(parent), id: ++world.id, name: 'Near camp', x: site.x, y: site.y, parentId: parent.id,
    houses: [house], storage: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [],
    farmPlots: 0, populationHistory: [], lastResidentIds: [], status: 'active', stage: 'dependent', mergeMonths: 11 };
  parent.storage = [];
  world.settlements.push(child);
  world.polities[0].settlementIds.push(child.id);
  for (const person of world.people.slice(0, 2)) { person.settlementId = child.id; child.lastResidentIds.push(person.id); }
  for (const cell of world.nearbyCells(child, 6).slice(0, 30)) {
    cell.activityIntensity = 10;
    world.territory[`${cell.x},${cell.y}`] = { [parent.id]: 50, [child.id]: 50 };
  }
  const houses = parent.houses.length + child.houses.length;
  world.month = 24;
  world.mergeConnectedSettlements();
  assert.equal(world.settlements.length, 1);
  assert.equal(parent.houses.length, houses);
  assert.equal(world.residents(parent).length, world.people.length);
  assert.equal(validateWorld(world), true);
});

test('a visited abandoned house is reclaimed with labor and wood, keeping its ID', () => {
  const world = new World(816, { width: 44, height: 32 });
  const parent = world.village;
  const site = world.nearbyCells(parent, 6, cell => Math.abs(cell.x - parent.x) + Math.abs(cell.y - parent.y) >= 4)[0];
  const house = world.makeHouse('thatch', site);
  house.claimMonths = 2;
  house.claimantId = parent.id;
  const ruin = { ...structuredClone(parent), id: ++world.id, name: 'Ruin', x: site.x, y: site.y, status: 'abandoned', stage: 'abandoned', abandonedSinceMonth: 0,
    houses: [house], storage: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [], farmPlots: 0, populationHistory: [], lastResidentIds: [] };
  world.settlements.push(ruin);
  world.polities[0].settlementIds.push(ruin.id);
  world.month = 12;
  world.territory[`${site.x},${site.y}`] = { [parent.id]: 80, [ruin.id]: 5 };
  world.people[0].x = site.x; world.people[0].y = site.y;
  const wood = parent.wood;
  world.reclaimAbandonedAssets();
  assert.equal(ruin.houses.length, 0);
  assert.ok(parent.houses.some(item => item.id === house.id));
  assert.equal(parent.wood, wood - 2);
  assert.equal(validateWorld(world), true);
});

test('active border conflict mobilizes real residents with finite carried food', () => {
  const world = new World(817, { width: 44, height: 32 });
  const parent = world.village;
  const site = world.nearbyCells(parent, 6, cell => Math.abs(cell.x - parent.x) + Math.abs(cell.y - parent.y) >= 4)[0];
  const rival = { ...structuredClone(parent), id: ++world.id, name: 'Border village', x: site.x, y: site.y, parentId: null, houses: [world.makeHouse('thatch', site)], storage: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [], farmPlots: 0, economyHistory: [], populationHistory: [], lastResidentIds: [], status: 'active', stage: 'independent' };
  world.settlements.push(rival);
  const polity = world.makePolity(rival); rival.polityId = polity.id; world.polities.push(polity);
  for (const person of world.people.slice(0, 3)) { person.settlementId = rival.id; person.homeId = null; rival.lastResidentIds.push(person.id); }
  world.withSettlement(rival, () => world.storeFood('grain', 3));
  const originFood = parent.storage.reduce((total, batch) => total + batch.amount, 0);
  const rivalFood = rival.storage.reduce((total, batch) => total + batch.amount, 0);
  const conflict = { id: ++world.id, a: world.polities[0].id, b: polity.id, status: 'active', startedMonth: world.month, border: { x: site.x, y: site.y }, participantIds: {}, provisions: { [world.polities[0].id]: 0, [polity.id]: 0 }, losses: { [world.polities[0].id]: 0, [polity.id]: 0 } };
  world.conflicts.push(conflict);
  world.updateConflicts();
  assert.equal(conflict.status, 'active');
  assert.ok(conflict.participantIds[conflict.a].length > 0 && conflict.participantIds[conflict.b].length > 0);
  assert.ok(parent.storage.reduce((total, batch) => total + batch.amount, 0) < originFood);
  assert.ok(rival.storage.reduce((total, batch) => total + batch.amount, 0) < rivalFood);
  world.advanceConflictDay();
  assert.ok(world.people.some(person => person.conflictId === conflict.id && person.task === '邊境防衛'));
  assert.equal(validateWorld(world), true);
});
