import { World } from './World.js';
import { validateWorld } from './validate.js';
import { KNOWLEDGE } from '../../rules/index.js';

export const SAVE_FORMAT = 'island-chronicle-world';
export const SAVE_VERSION = 5;

function upgradeV1(oldState) {
  const state = structuredClone(oldState);
  if (!state.village || !Array.isArray(state.people) || !Array.isArray(state.cells)) throw new Error('Invalid legacy world save');
  for (const person of state.people) {
    person.traits = { curiosity: 0.5, patience: 0.5 };
    person.knowledge = Object.fromEntries(Object.entries(KNOWLEDGE).filter(([kind]) => state.technology?.[kind]).map(([kind, rule]) => [kind, { status: 'learned', evidence: rule.evidence, confidence: 1, attempts: 0, learnedMonth: state.month, origin: 'legacy' }]));
    person.plan = null;
    person.decision = null;
  }
  state.village.fields = [];
  const previousPlots = state.village.farmPlots || 0;
  const sites = state.cells.flat().filter(cell => cell.terrain === 'grass' && !cell.tree && !cell.settlement && !state.village.houses.some(house => house.x === cell.x && house.y === cell.y) && !state.village.construction.some(site => site.x === cell.x && site.y === cell.y) && Math.abs(cell.x - state.village.x) + Math.abs(cell.y - state.village.y) <= 5);
  for (const site of sites.slice(0, previousPlots)) state.village.fields.push({ id: ++state.id, x: site.x, y: site.y, phase: 'fallow', age: 0, growth: 0, viability: 1, care: 0, soil: Math.round(site.fertility * 100), managerId: null });
  state.village.farmPlots = state.village.fields.length;
  return state;
}

function upgradeV2(oldState) {
  const state = structuredClone(oldState);
  if (!state.village || !Array.isArray(state.people)) throw new Error('Invalid version 2 world save');
  state.relationships = {};
  state.households = [];
  state.peopleArchive = [];
  state.village.reservations = [];
  for (const person of state.people) Object.assign(person, {
    temporaryShelterId: null, householdId: null, motherId: null, fatherId: null, caregiverId: null,
    partnerId: null, pregnancyFatherId: null, lastConceptionContactDay: -1,
    socialNeed: 12, knownPeople: [], longTask: null, relocationCooldownUntil: 0, lastSocialContactDay: -1
  });
  return state;
}

function upgradeV3(oldState) {
  const state = structuredClone(oldState);
  state.village.enclosures = [];
  state.village.penConstruction = [];
  state.feedUsedThisMonth = 0;
  for (const person of state.people) person.animalObservations = 0;
  for (const animal of state.animals) Object.assign(animal, { enclosureId: null, ledById: null, ledToPenId: null, stress: 0, lastFedMonth: -1, motherId: null, fatherId: null, pregnancyFatherId: null });
  return state;
}

function upgradeV4(oldState) {
  const state = structuredClone(oldState);
  state.technology.husbandry = false;
  for (const pen of state.village.enclosures) if (!Object.hasOwn(pen, 'emptySinceMonth')) pen.emptySinceMonth = state.animals.some(animal => animal.enclosureId === pen.id && animal.health > 0) ? null : state.month;
  for (const animal of state.animals) {
    animal.familiarity = {};
    animal.docility = 0.35 + ((animal.id * 73 + state.seed * 19) % 31) / 100;
    animal.generation = 0;
  }
  return state;
}

export function saveWorld(world) {
  validateWorld(world);
  const state = Object.fromEntries(Object.keys(world).map(key => [key, key === 'extinct' ? [...world.extinct] : structuredClone(world[key])]));
  return { format: SAVE_FORMAT, version: SAVE_VERSION, state };
}

export function loadWorld(snapshot) {
  if (!snapshot || snapshot.format !== SAVE_FORMAT || ![1, 2, 3, 4, SAVE_VERSION].includes(snapshot.version) || !snapshot.state || typeof snapshot.state !== 'object') throw new Error('Unsupported or invalid world save');
  const socialState = snapshot.version === 1 ? upgradeV2(upgradeV1(snapshot.state)) : snapshot.version === 2 ? upgradeV2(snapshot.state) : snapshot.state;
  const husbandryState = snapshot.version < 4 ? upgradeV3(socialState) : socialState;
  const state = snapshot.version < 5 ? upgradeV4(husbandryState) : husbandryState;
  const world = new World(state.seed);
  for (const key of Object.keys(world)) {
    if (!Object.hasOwn(state, key)) throw new Error(`World save is missing ${key}`);
    world[key] = key === 'extinct' ? new Set(state.extinct) : structuredClone(state[key]);
  }
  validateWorld(world);
  return world;
}
