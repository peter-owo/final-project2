import { WORLD, BUILDINGS, FOOD, DAY, KNOWLEDGE, HUSBANDRY } from '../../rules/index.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const nonnegative = value => finite(value) && value >= 0;

export function validateWorld(world) {
  const errors = [];
  if (!Number.isInteger(world.seed) || world.seed < 0 || world.seed > 0xffffffff) errors.push('invalid world seed');
  if (!Number.isInteger(world.month) || world.month < 0 || !Number.isInteger(world.day) || world.day < 0 || world.day >= DAY.daysPerMonth || !['day', 'night'].includes(world.phase)) errors.push('invalid simulation clock');
  if (!Number.isInteger(world.randomState) || world.randomState < 0 || world.randomState > 0xffffffff) errors.push('invalid random state');
  if (!['island', 'archipelago', 'continent', 'forest', 'grassland', 'dry', 'cold', 'rich', 'scarce', 'random'].includes(world.preset)) errors.push('invalid world preset');
  if (!world.waterLedger || ![world.waterLedger.input, world.waterLedger.evaporation, world.waterLedger.uptake, world.waterLedger.ocean, world.waterLedger.current].every(nonnegative) || !finite(world.waterLedger.error) || Math.abs(world.waterLedger.error) > 0.01) errors.push('invalid water ledger');
  else if (Math.abs(world.waterLedger.current - world.waterQuantity()) > 0.01 || Math.abs(world.waterLedger.initial + world.waterLedger.input - world.waterLedger.evaporation - world.waterLedger.uptake - world.waterLedger.ocean - world.waterLedger.current) > 0.01) errors.push('unbalanced water ledger');
  if (!world.animalDeathCauses || typeof world.animalDeathCauses !== 'object' || Object.values(world.animalDeathCauses).some(value => !Number.isInteger(value) || value < 0)) errors.push('invalid animal death causes');
  const validMap = Number.isInteger(world.width) && Number.isInteger(world.height) && world.width >= 32 && world.height >= 24 && Array.isArray(world.cells) && world.cells.length === world.height && world.cells.every(row => Array.isArray(row) && row.length === world.width);
  if (!validMap) errors.push('invalid map dimensions');
  else for (const row of world.cells) for (const cell of row) {
    if (![cell.fertility, cell.moisture, cell.plants, cell.berries, cell.thatch, cell.stoneDeposit].every(nonnegative)) { errors.push(`invalid resources at ${cell.x},${cell.y}`); break; }
    if (![cell.elevation, cell.slope, cell.soilWater, cell.soilCapacity, cell.groundwater, cell.surfaceWater, cell.rainfall, cell.evaporation].every(nonnegative) || cell.elevation > 1 || cell.flowTo && !world.getCell(cell.flowTo[0], cell.flowTo[1])) { errors.push(`invalid hydrology at ${cell.x},${cell.y}`); break; }
    if (![cell.soilNutrients, cell.organicMatter, cell.litter, cell.erosion].every(nonnegative) || !cell.flora || Object.values(cell.flora).some(plant => ![plant.biomass, plant.seeds, plant.reserve, plant.stress].every(nonnegative))) { errors.push(`invalid vegetation at ${cell.x},${cell.y}`); break; }
    if (![cell.fireIntensity, cell.smoke].every(nonnegative)) { errors.push(`invalid fire state at ${cell.x},${cell.y}`); break; }
    if (cell.barrier && (!['cropFence', 'houseBarrier', 'wall', 'gate'].includes(cell.barrier.kind) || !finite(cell.barrier.health) || cell.barrier.health <= 0)) errors.push(`invalid barrier at ${cell.x},${cell.y}`);
  }
  const ids = new Set();
  if (!Array.isArray(world.people) || !Array.isArray(world.animals)) errors.push('invalid agents');
  else for (const agent of [...world.people, ...world.animals]) {
    if (!Number.isInteger(agent.id) || ids.has(agent.id) || !finite(agent.health) || !finite(agent.hunger) || (validMap && !world.isLand(agent.x, agent.y))) { errors.push(`invalid agent ${agent.id}`); break; }
    if (![agent.thirst, agent.energy, agent.fatigue, agent.temperatureStress, agent.immunity].every(nonnegative) || agent.thirst > 100 || agent.energy > 100 || agent.fatigue > 100 || agent.temperatureStress > 100 || !finite(agent.bodyTemperature)) errors.push(`invalid biology for ${agent.id}`);
    ids.add(agent.id);
  }
  if (Array.isArray(world.people)) for (const person of world.people) {
    if (!person.knowledge || typeof person.knowledge !== 'object' || !person.traits || !finite(person.traits.curiosity) || !finite(person.traits.patience)) errors.push(`invalid cognition for ${person.id}`);
    else for (const [kind, record] of Object.entries(person.knowledge)) if (!KNOWLEDGE[kind] || !['observed', 'hypothesized', 'experimenting', 'learned'].includes(record.status) || !nonnegative(record.evidence)) errors.push(`invalid knowledge for ${person.id}`);
    if (person.plan && (!KNOWLEDGE[person.plan.kind] || !Number.isInteger(person.plan.progress) || person.plan.progress < 0 || person.plan.progress >= KNOWLEDGE[person.plan.kind].duration || !['active', 'paused'].includes(person.plan.status) || (validMap && !world.isLand(person.plan.x, person.plan.y)))) errors.push(`invalid plan for ${person.id}`);
    if (!nonnegative(person.socialNeed) || person.socialNeed > 100 || !Array.isArray(person.knownPeople) || !nonnegative(person.animalObservations)) errors.push(`invalid social state for ${person.id}`);
    if (person.partnerId != null && (person.partnerId === person.id || !world.people.some(partner => partner.id === person.partnerId && partner.partnerId === person.id))) errors.push(`invalid partner for ${person.id}`);
    if (person.longTask && (!['meet', 'relocate', 'leadAnimal', 'approachAnimal', 'carePen'].includes(person.longTask.type) || !Number.isInteger(person.longTask.id) || !['active', 'paused'].includes(person.longTask.status) || (validMap && !world.isLand(person.longTask.x, person.longTask.y)))) errors.push(`invalid long task for ${person.id}`);
    if (person.longTask?.type === 'carePen' && (!world.allPens().some(pen => pen.id === person.longTask.penId) || !['repair', 'feed', 'slaughter'].includes(person.longTask.kind))) errors.push(`invalid pen care for ${person.id}`);
    if (!world.settlements?.some(place => place.id === person.settlementId) || !Array.isArray(person.threatMemory) || !person.exploration || !finite(person.riskTolerance) || person.riskTolerance < 0 || person.riskTolerance > 1) errors.push(`invalid frontier state for ${person.id}`);
    if (person.expeditionId != null && !world.expeditions.some(team => team.id === person.expeditionId && team.memberIds.includes(person.id))) errors.push(`missing expedition for ${person.id}`);
    if (person.conflictId != null && !world.conflicts?.some(conflict => conflict.id === person.conflictId && conflict.status === 'active' && conflict.participantIds?.[world.settlementOf(person).polityId]?.includes(person.id))) errors.push(`missing conflict assignment for ${person.id}`);
    if (person.motherId === person.id || person.fatherId === person.id) errors.push(`self parent for ${person.id}`);
  }
  if (!Array.isArray(world.settlements) || !world.settlements.length || !world.settlements.includes(world.village) || !nonnegative(world.feedUsedThisMonth)) errors.push('invalid settlement');
  else for (const place of world.settlements) {
    if (!Number.isInteger(place.id) || !Array.isArray(place.houses) || !Array.isArray(place.storage) || !Array.isArray(place.construction) || !Array.isArray(place.fields) || !Array.isArray(place.reservations) || !Array.isArray(place.enclosures) || !Array.isArray(place.penConstruction) || !Array.isArray(place.defenseProjects)) { errors.push(`invalid settlement ${place.id}`); continue; }
    if (!world.polities?.some(polity => polity.id === place.polityId) || !Array.isArray(place.populationHistory) || !Array.isArray(place.lastResidentIds) || !nonnegative(place.tools ?? 0)) errors.push(`invalid civilization state for ${place.id}`);
    world.withSettlement(place, () => {
    for (const house of world.village.houses) {
      if (!BUILDINGS[house.type] || !finite(house.health) || (validMap && !world.isLand(house.x, house.y)) || ids.has(house.id)) errors.push(`invalid house ${house.id}`);
      ids.add(house.id);
    }
    for (const site of world.village.construction) {
      if (!BUILDINGS[site.type] || !nonnegative(site.progress) || ids.has(site.id)) errors.push(`invalid construction ${site.id}`);
      ids.add(site.id);
    }
    for (const site of world.village.penConstruction) {
      if (!Number.isInteger(site.id) || ids.has(site.id) || !nonnegative(site.progress) || (validMap && !world.isLand(site.x, site.y))) errors.push(`invalid pen construction ${site.id}`);
      ids.add(site.id);
    }
    for (const pen of world.village.enclosures) {
      if (!Number.isInteger(pen.id) || ids.has(pen.id) || !finite(pen.health) || pen.health <= 0 || (validMap && !world.isLand(pen.x, pen.y))) errors.push(`invalid enclosure ${pen.id}`);
      if (pen.emptySinceMonth != null && (!Number.isInteger(pen.emptySinceMonth) || pen.emptySinceMonth > world.month || pen.emptySinceMonth < pen.builtMonth)) errors.push(`invalid empty period for enclosure ${pen.id}`);
      ids.add(pen.id);
      const footprint = world.penCells(pen);
      if (!footprint.length || footprint.length !== new Set(footprint.map(cell => `${cell.x},${cell.y}`)).size || footprint.some(cell => cell.terrain === 'water')) errors.push(`invalid enclosure footprint ${pen.id}`);
      if (world.penLoad(pen) > world.penCapacity(pen) + 2) errors.push(`excessive overcrowding in enclosure ${pen.id}`);
    }
    for (const animal of world.animals) {
      if (!nonnegative(animal.stress) || animal.stress > 100 || !Number.isInteger(animal.lastFedMonth)) errors.push(`invalid husbandry state for ${animal.id}`);
      if (!nonnegative(animal.docility) || animal.docility > 1 || !Number.isInteger(animal.generation) || animal.generation < 0 || !animal.familiarity || typeof animal.familiarity !== 'object' || Object.values(animal.familiarity).some(value => !finite(value) || value < -100 || value > 100)) errors.push(`invalid domestication state for ${animal.id}`);
      if (animal.enclosureId != null && (!world.allPens().some(pen => pen.id === animal.enclosureId && world.penCells(pen).some(cell => cell.x === animal.x && cell.y === animal.y)) || animal.ledById != null)) errors.push(`invalid enclosure assignment for ${animal.id}`);
      if (animal.ledById != null && (!world.people.some(person => person.id === animal.ledById && person.longTask?.type === 'leadAnimal' && person.longTask.targetId === animal.id && person.longTask.penId === animal.ledToPenId) || !world.allPens().some(pen => pen.id === animal.ledToPenId))) errors.push(`invalid leading for ${animal.id}`);
    }
    for (const field of world.village.fields) {
      if (!Number.isInteger(field.id) || ids.has(field.id) || !['fallow', 'growing', 'ripe'].includes(field.phase) || !nonnegative(field.soil) || field.soil > 100 || !nonnegative(field.growth) || !nonnegative(field.age) || !nonnegative(field.viability) || field.viability > 1 || !nonnegative(field.damage || 0) || (validMap && !world.isLand(field.x, field.y))) errors.push(`invalid field ${field.id}`);
      ids.add(field.id);
    }
    if (world.village.farmPlots !== world.village.fields.length) errors.push('farm plot count mismatch');
    for (const batch of world.village.storage) {
      if (!FOOD[batch.type] || !nonnegative(batch.amount) || !finite(batch.quality)) errors.push('invalid food batch');
      if (batch.source && (batch.type !== 'meat' || !Number.isInteger(batch.source.animalId) || !Number.isInteger(batch.source.penId))) errors.push('invalid food provenance');
    }
    for (const resource of ['wood', 'stone', 'thatch', 'seeds']) if (!nonnegative(world.village[resource])) errors.push(`invalid ${resource}`);
    if (world.totalFood() > world.storageCapacity() + 0.00001) errors.push('food exceeds storage capacity');
    const homeIds = new Set(world.settlements.flatMap(place => place.houses).map(house => house.id));
    for (const person of world.residents(place)) if (person.homeId != null && !homeIds.has(person.homeId)) errors.push(`missing home for ${person.id}`);
    for (const house of world.settlements.flatMap(place => place.houses)) if (world.people.filter(person => person.homeId === house.id).length + world.settlements.flatMap(place => place.reservations).filter(item => item.houseId === house.id).length > BUILDINGS[house.type].residents) errors.push(`overfull or overreserved house ${house.id}`);
    const reservedPeople = new Set();
    for (const reservation of world.village.reservations) {
      const person = world.people.find(item => item.id === reservation.personId);
      if (!person || !homeIds.has(reservation.houseId) || reservedPeople.has(reservation.personId) || person.longTask?.type !== 'relocate' || person.longTask.targetId !== reservation.houseId) errors.push('invalid bed reservation');
      reservedPeople.add(reservation.personId);
    }
    });
  }
  if (!Array.isArray(world.polities) || !Array.isArray(world.conflicts) || !Array.isArray(world.populationEvents)) errors.push('invalid polity registry');
  else for (const polity of world.polities) if (!Number.isInteger(polity.id) || !Array.isArray(polity.settlementIds) || polity.settlementIds.some(id => !world.settlements.some(place => place.id === id && place.polityId === polity.id))) errors.push(`invalid polity ${polity.id}`);
  if (!Array.isArray(world.expeditions) || !world.territory || typeof world.territory !== 'object') errors.push('invalid frontier registry');
  else for (const team of world.expeditions) if (!Number.isInteger(team.id) || !Array.isArray(team.memberIds) || !Array.isArray(team.provisions) || !world.settlements.some(place => place.id === team.originId) || !['outbound', 'camping', 'returning', 'returned', 'settled', 'failed'].includes(team.status) || !nonnegative(team.wood) || !nonnegative(team.thatch) || !nonnegative(team.seeds) || team.provisions.some(batch => !FOOD[batch.type] || !nonnegative(batch.amount))) errors.push(`invalid expedition ${team.id}`);
  if (!world.relationships || typeof world.relationships !== 'object' || !Array.isArray(world.households) || !Array.isArray(world.peopleArchive)) errors.push('invalid social registry');
  else {
    const live = new Map(world.people.map(person => [person.id, person]));
    const membership = new Set();
    for (const household of world.households) {
      if (!Number.isInteger(household.id) || !Array.isArray(household.memberIds) || ids.has(household.id)) errors.push(`invalid household ${household.id}`);
      ids.add(household.id);
      for (const memberId of household.memberIds) {
        if (!live.has(memberId) || membership.has(memberId) || live.get(memberId).householdId !== household.id) errors.push(`invalid household member ${memberId}`);
        membership.add(memberId);
      }
    }
    for (const person of world.people) if (person.householdId != null && !membership.has(person.id)) errors.push(`missing household for ${person.id}`);
    for (const person of world.people) if (person.longTask) {
      if (ids.has(person.longTask.id)) errors.push(`duplicate task ${person.longTask.id}`);
      ids.add(person.longTask.id);
    }
    const peopleById = new Map([...world.people, ...world.peopleArchive].map(person => [person.id, person]));
    for (const person of world.people) {
      const visited = new Set();
      const stack = [person.motherId, person.fatherId].filter(id => id != null);
      while (stack.length) {
        const parentId = stack.pop();
        if (parentId === person.id) { errors.push(`parent cycle for ${person.id}`); break; }
        if (visited.has(parentId)) continue;
        visited.add(parentId);
        const parent = peopleById.get(parentId);
        if (parent) stack.push(...[parent.motherId, parent.fatherId].filter(id => id != null));
      }
    }
  }
  if (errors.length) throw new Error(`World validation failed: ${errors.slice(0, 5).join('; ')}`);
  return true;
}
