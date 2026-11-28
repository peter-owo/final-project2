import { World } from './World.js';
import { validateWorld } from './validate.js';

export const SAVE_FORMAT = 'island-chronicle-world';
export const SAVE_VERSION = 1;

export function saveWorld(world) {
  validateWorld(world);
  const state = Object.fromEntries(Object.keys(world).map(key => [key, key === 'extinct' ? [...world.extinct] : structuredClone(world[key])]));
  return { format: SAVE_FORMAT, version: SAVE_VERSION, state };
}

export function loadWorld(snapshot) {
  if (!snapshot || snapshot.format !== SAVE_FORMAT || snapshot.version !== SAVE_VERSION || !snapshot.state || typeof snapshot.state !== 'object') throw new Error('Unsupported or invalid world save');
  const world = new World(snapshot.state.seed);
  for (const key of Object.keys(world)) {
    if (!Object.hasOwn(snapshot.state, key)) throw new Error(`World save is missing ${key}`);
    world[key] = key === 'extinct' ? new Set(snapshot.state.extinct) : structuredClone(snapshot.state[key]);
  }
  validateWorld(world);
  return world;
}
