import { World } from './World.js';
import { validateWorld } from './validate.js';
import { KNOWLEDGE } from '../../rules/index.js';

export const SAVE_FORMAT = 'island-chronicle-world';
export const SAVE_VERSION = 2;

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

export function saveWorld(world) {
  validateWorld(world);
  const state = Object.fromEntries(Object.keys(world).map(key => [key, key === 'extinct' ? [...world.extinct] : structuredClone(world[key])]));
  return { format: SAVE_FORMAT, version: SAVE_VERSION, state };
}

export function loadWorld(snapshot) {
  if (!snapshot || snapshot.format !== SAVE_FORMAT || ![1, SAVE_VERSION].includes(snapshot.version) || !snapshot.state || typeof snapshot.state !== 'object') throw new Error('Unsupported or invalid world save');
  const state = snapshot.version === 1 ? upgradeV1(snapshot.state) : snapshot.state;
  const world = new World(state.seed);
  for (const key of Object.keys(world)) {
    if (!Object.hasOwn(state, key)) throw new Error(`World save is missing ${key}`);
    world[key] = key === 'extinct' ? new Set(state.extinct) : structuredClone(state[key]);
  }
  validateWorld(world);
  return world;
}
