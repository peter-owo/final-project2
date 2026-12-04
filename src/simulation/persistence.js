import { World } from './World.js';
import { validateWorld } from './validate.js';
import { KNOWLEDGE, PERFORMANCE, ANIMAL } from '../../rules/index.js';

export const SAVE_FORMAT = 'island-chronicle-world';
export const SAVE_VERSION = 10;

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

function upgradeV5(oldState) {
  const state = structuredClone(oldState);
  state.width = state.cells[0].length;
  state.height = state.cells.length;
  state.technology.defense = false;
  state.village.id = ++state.id;
  state.village.name = '初始聚落';
  state.village.color = '#f2c77f';
  state.village.camp = null;
  state.village.knowledgeSummary = {};
  state.village.defenseProjects = [];
  state.settlements = [state.village];
  state.expeditions = [];
  state.territory = {};
  for (const person of state.people) Object.assign(person, { settlementId: state.village.id, expeditionId: null, exploration: {}, cargo: [], riskTolerance: ((person.id * 37 + state.seed * 11) % 100) / 100, threatMemory: [], husbandryFailures: [] });
  for (const field of state.village.fields) { field.damage = 0; field.lastDamageMonth = null; }
  for (const cell of state.cells.flat()) { cell.barrier = null; cell.waterKind = cell.terrain === 'water' ? 'sea' : null; }
  return state;
}

export function saveWorld(world) {
  validateWorld(world);
  const state = Object.fromEntries(Object.keys(world).map(key => [key, key === 'extinct' ? [...world.extinct] : structuredClone(world[key])]));
  return { format: SAVE_FORMAT, version: SAVE_VERSION, state };
}

export function loadWorld(snapshot) {
  if (!snapshot || snapshot.format !== SAVE_FORMAT || ![1, 2, 3, 4, 5, 6, 7, 8, 9, SAVE_VERSION].includes(snapshot.version) || !snapshot.state || typeof snapshot.state !== 'object') throw new Error('Unsupported or invalid world save');
  const socialState = snapshot.version === 1 ? upgradeV2(upgradeV1(snapshot.state)) : snapshot.version === 2 ? upgradeV2(snapshot.state) : snapshot.state;
  const husbandryState = snapshot.version < 4 ? upgradeV3(socialState) : socialState;
  const phaseFiveState = snapshot.version < 5 ? upgradeV4(husbandryState) : husbandryState;
  const state = snapshot.version < 6 ? upgradeV5(phaseFiveState) : phaseFiveState;
  if (snapshot.version >= 8 && JSON.stringify(state.village) !== JSON.stringify(state.settlements?.[0])) throw new Error('World validation failed: inconsistent primary settlement');
  state.timberWorkersThisMonth ??= 0;
  state.supportConvoys ??= [];
  state.majorEvents ??= [];
  state.legacyLogs ??= [];
  state.eventSummaries ??= {};
  state.annualRecords ??= [];
  state.decadeRecords ??= [];
  state.polities ??= [];
  state.conflicts ??= [];
  state.populationEvents ??= [];
  state.animalDeathCauses ??= {};
  for (const animal of state.animals || []) animal.lastHuntDay ??= -ANIMAL.predatorDailyAttackIntervalDays;
  if (snapshot.version < 9) { state.polities = []; state.conflicts = []; state.populationEvents = []; }
  if (snapshot.version < 8 && state.logs?.length > PERFORMANCE.history.detailedEventLimit) {
    const recent = state.logs.filter(event => event.month >= state.month - PERFORMANCE.history.detailedEventMonths).slice(0, PERFORMANCE.history.detailedEventLimit);
    const retained = new Set(recent);
    for (const event of state.logs) if (!retained.has(event)) {
      const major = ['origin', 'disaster', 'collapse', 'settlement'].includes(event.type) || ['settlement-founded', 'settlement-annexed', 'settlement-abandoned', 'expedition-start', 'defense-complete'].includes(event.action) || event.type === 'discovery' && event.outcome === 'success';
      if (major) state.majorEvents.push(event);
      else {
        const year = Math.floor(event.month / 12) + 1;
        const key = `${year}:${event.type}:${event.action || 'other'}`;
        state.eventSummaries[key] = (state.eventSummaries[key] || 0) + 1;
      }
    }
    state.logs = recent;
  }
  for (const place of state.settlements || []) {
    place.economyHistory ??= [];
    place.development ??= { projects: [], goal: '維持生存', needs: {}, jobs: {}, farm: {} };
    place.parentId ??= null;
    place.stage ??= place.parentId ? 'dependent' : 'independent';
    place.populationHistory ??= [];
    place.lastResidentIds ??= state.people.filter(person => person.settlementId === place.id).map(person => person.id);
    place.tools ??= 0;
    place.toolWear ??= 0;
  }
  if (snapshot.version < 9) {
    for (const place of state.settlements) {
      let root = place;
      const seen = new Set();
      while (root.parentId && !seen.has(root.id)) { seen.add(root.id); root = state.settlements.find(parent => parent.id === root.parentId) || root; if (!root.parentId) break; }
      let polity = state.polities.find(item => item.capitalId === root.id);
      if (!polity) {
        polity = { id: ++state.id, name: `${root.name}共同體`, capitalId: root.id, settlementIds: [], parentPolityId: null, foundedMonth: root.foundedMonth || 0, traits: { cooperation: 50, caution: 50, ambition: 50 }, relations: {}, history: [] };
        state.polities.push(polity);
      }
      place.polityId = polity.id;
      polity.settlementIds.push(place.id);
    }
  }
  for (const polity of state.polities) {
    polity.governanceType ??= 'council';
    polity.centralization ??= 50;
    polity.cohesion ??= 50;
    polity.status ??= 'active';
    polity.knownPolities ??= [];
    polity.activeConflicts ??= [];
    polity.developmentGoals ??= [];
    polity.traits ??= { cooperation: 50, caution: 50, ambition: 50 };
    for (const key of ['expansionism', 'aggressiveness', 'cooperativeness', 'riskTolerance', 'territoriality', 'conservatism', 'innovation', 'centralization', 'culturalCohesion']) polity.traits[key] ??= 50;
    for (const relation of Object.values(polity.relations || {})) {
      relation.familiarity ??= 0; relation.trust ??= 50; relation.hostility ??= 10; relation.pressure ??= 0;
      relation.grievance ??= 0; relation.cooperation ??= 0; relation.resourceCompetition ??= 0;
      relation.territorialLoss ??= 0; relation.economicDependency ??= 0; relation.perceivedThreat ??= 0; relation.tradeValue ??= 0;
    }
  }
  if (snapshot.version < 10) for (const person of state.people || []) { person.supportId ??= null; person.conflictId ??= null; person.conflictRations ??= []; person.nutritionHistory ??= []; person.skills ??= {}; person.lastSkillWorkMonth ??= {}; }
  for (const cell of state.cells.flat()) {
    cell.naturalTerrain ??= cell.terrain;
    cell.landPreparation ??= 0;
    cell.development ??= 0;
    cell.activityIntensity ??= 0;
    cell.security ??= 0;
    cell.landValue ??= 0;
    cell.landUse ??= 'wild';
    cell.ownerSettlementId ??= null;
    cell.claimStrength ??= 0;
    cell.contestation ??= 0;
    cell.claimMonths ??= 0;
    cell.lastUsedTime ??= null;
    cell.protectedAreaId ??= null;
  }
  if (snapshot.version < 10) {
    state.preset = 'island';
    const migrated = new World(state.seed, { width: state.width, height: state.height, preset: state.preset });
    for (const row of state.cells) for (const cell of row) {
      const generated = migrated.getCell(cell.x, cell.y);
      cell.elevation = generated.elevation;
      cell.slope = generated.slope;
      cell.fireIntensity = cell.hazard === 'fire' ? 1 : 0;
      cell.smoke = 0;
    }
    migrated.cells = state.cells;
    migrated.initializeHydrology();
    migrated.initializeVegetation();
    for (const agent of [...state.people, ...state.animals]) migrated.initializeBiologyAgent(agent);
    state.waterLedger = migrated.waterLedger;
    state.dailyClimate = migrated.dailyClimate;
  }
  state.village = structuredClone(state.settlements[0]);
  const world = new World(state.seed, { width: state.width, height: state.height, preset: state.preset });
  for (const key of Object.keys(world)) {
    if (!Object.hasOwn(state, key)) throw new Error(`World save is missing ${key}`);
    world[key] = key === 'extinct' ? new Set(state.extinct) : structuredClone(state[key]);
  }
  world.village = world.settlements[0];
  world.downsampleHistory();
  validateWorld(world);
  return world;
}
