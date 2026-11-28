import { WORLD, BUILDINGS, FOOD, DAY, KNOWLEDGE } from '../../rules/index.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const nonnegative = value => finite(value) && value >= 0;

export function validateWorld(world) {
  const errors = [];
  if (!Number.isInteger(world.seed) || world.seed < 0 || world.seed > 0xffffffff) errors.push('invalid world seed');
  if (!Number.isInteger(world.month) || world.month < 0 || !Number.isInteger(world.day) || world.day < 0 || world.day >= DAY.daysPerMonth || !['day', 'night'].includes(world.phase)) errors.push('invalid simulation clock');
  if (!Number.isInteger(world.randomState) || world.randomState < 0 || world.randomState > 0xffffffff) errors.push('invalid random state');
  const validMap = Array.isArray(world.cells) && world.cells.length === WORLD.height && world.cells.every(row => Array.isArray(row) && row.length === WORLD.width);
  if (!validMap) errors.push('invalid map dimensions');
  else for (const row of world.cells) for (const cell of row) {
    if (![cell.fertility, cell.moisture, cell.plants, cell.berries, cell.thatch, cell.stoneDeposit].every(nonnegative)) { errors.push(`invalid resources at ${cell.x},${cell.y}`); break; }
  }
  const ids = new Set();
  if (!Array.isArray(world.people) || !Array.isArray(world.animals)) errors.push('invalid agents');
  else for (const agent of [...world.people, ...world.animals]) {
    if (!Number.isInteger(agent.id) || ids.has(agent.id) || !finite(agent.health) || !finite(agent.hunger) || (validMap && !world.isLand(agent.x, agent.y))) { errors.push(`invalid agent ${agent.id}`); break; }
    ids.add(agent.id);
  }
  if (Array.isArray(world.people)) for (const person of world.people) {
    if (!person.knowledge || typeof person.knowledge !== 'object' || !person.traits || !finite(person.traits.curiosity) || !finite(person.traits.patience)) errors.push(`invalid cognition for ${person.id}`);
    else for (const [kind, record] of Object.entries(person.knowledge)) if (!KNOWLEDGE[kind] || !['observed', 'hypothesized', 'experimenting', 'learned'].includes(record.status) || !nonnegative(record.evidence)) errors.push(`invalid knowledge for ${person.id}`);
    if (person.plan && (!KNOWLEDGE[person.plan.kind] || !Number.isInteger(person.plan.progress) || person.plan.progress < 0 || person.plan.progress >= KNOWLEDGE[person.plan.kind].duration || !['active', 'paused'].includes(person.plan.status) || (validMap && !world.isLand(person.plan.x, person.plan.y)))) errors.push(`invalid plan for ${person.id}`);
  }
  if (!world.village || !Array.isArray(world.village.houses) || !Array.isArray(world.village.storage) || !Array.isArray(world.village.construction) || !Array.isArray(world.village.fields)) errors.push('invalid settlement');
  else {
    for (const house of world.village.houses) {
      if (!BUILDINGS[house.type] || !finite(house.health) || (validMap && !world.isLand(house.x, house.y)) || ids.has(house.id)) errors.push(`invalid house ${house.id}`);
      ids.add(house.id);
    }
    for (const site of world.village.construction) {
      if (!BUILDINGS[site.type] || !nonnegative(site.progress) || ids.has(site.id)) errors.push(`invalid construction ${site.id}`);
      ids.add(site.id);
    }
    for (const field of world.village.fields) {
      if (!Number.isInteger(field.id) || ids.has(field.id) || !['fallow', 'growing', 'ripe'].includes(field.phase) || !nonnegative(field.soil) || field.soil > 100 || !nonnegative(field.growth) || !nonnegative(field.age) || !nonnegative(field.viability) || field.viability > 1 || (validMap && !world.isLand(field.x, field.y))) errors.push(`invalid field ${field.id}`);
      ids.add(field.id);
    }
    if (world.village.farmPlots !== world.village.fields.length) errors.push('farm plot count mismatch');
    for (const batch of world.village.storage) if (!FOOD[batch.type] || !nonnegative(batch.amount) || !finite(batch.quality)) errors.push('invalid food batch');
    for (const resource of ['wood', 'stone', 'thatch', 'seeds']) if (!nonnegative(world.village[resource])) errors.push(`invalid ${resource}`);
    if (world.totalFood() > world.storageCapacity() + 0.00001) errors.push('food exceeds storage capacity');
    const homeIds = new Set(world.village.houses.map(house => house.id));
    for (const person of world.people) if (person.homeId != null && !homeIds.has(person.homeId)) errors.push(`missing home for ${person.id}`);
    for (const house of world.village.houses) if (world.people.filter(person => person.homeId === house.id).length > BUILDINGS[house.type].residents) errors.push(`overfull house ${house.id}`);
  }
  if (errors.length) throw new Error(`World validation failed: ${errors.slice(0, 5).join('; ')}`);
  return true;
}
