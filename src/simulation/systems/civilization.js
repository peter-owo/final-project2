import { BUILDINGS, CIVILIZATION, DEVELOPMENT, FOOD, HUSBANDRY, SOCIAL } from '../../../rules/index.js';
import { distance } from '../math.js';

const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0);
const mean = (items, key) => items.length ? sum(items, key) / items.length : 0;
const bound = value => Math.max(0, Math.min(100, value));

export const civilizationSystem = {
  actualFoodReserveDays(place) {
    const residents = this.residents(place).length;
    if (!residents) return 0;
    const recent = (place.economyHistory || []).slice(-12);
    const observed = recent.length ? sum(recent, 'eaten') / recent.length / residents : 0;
    const perPerson = recent.length >= 3 ? Math.max(CIVILIZATION.population.minimumMonthlyNutritionPerPerson, observed) : DEVELOPMENT.expectedNutritionPerPerson;
    return this.withSettlement(place, () => this.storedNutrition()) / Math.max(0.01, residents * perPerson / 30);
  },
  makePolity(place, parent = null) {
    const people = this.residents(place);
    const curiosity = people.length ? mean(people.map(person => ({ value: person.traits?.curiosity || 0.5 })), 'value') : 0.5;
    const risk = people.length ? mean(people.map(person => ({ value: person.riskTolerance || 0.5 })), 'value') : 0.5;
    return { id: ++this.id, name: `${place.name}共同體`, capitalId: place.id, settlementIds: [place.id], parentPolityId: parent?.id ?? null,
      foundedMonth: this.month, governanceType: 'council', centralization: 50, cohesion: 50, status: 'active', knownPolities: [], activeConflicts: [], developmentGoals: [],
      traits: { cooperation: 50, caution: 50, ambition: 50, expansionism: bound(35 + curiosity * 30), aggressiveness: bound(35 + risk * 30), cooperativeness: 50, riskTolerance: bound(35 + risk * 30), territoriality: 50, conservatism: 50, innovation: bound(35 + curiosity * 30), centralization: 50, culturalCohesion: 50 }, relations: {}, history: [] };
  },

  workEfficiency(person, skill) {
    const value = person.skills?.[skill] || 0;
    const place = this.settlementOf(person);
    const people = this.residents(place).length;
    const tool = place.tools > 0 && this.knows(person, 'tools') ? Math.min(CIVILIZATION.capital.toolMultiplierMax, 1 + place.tools / Math.max(1, people / 5) * 0.5) : 1;
    const organization = Math.min(CIVILIZATION.capital.organizationMultiplierMax, 1 + place.houses.length / Math.max(1, people) * 0.3);
    return Math.min(CIVILIZATION.capital.combinedMultiplierMax, (0.8 + Math.min(1, value / 100)) * tool * organization);
  },

  recordWorkSkill(person, skill) {
    person.skills ||= {};
    person.skills[skill] = Math.min(100, (person.skills[skill] || 0) + CIVILIZATION.capital.skillWorkGain);
    person.lastSkillWorkMonth ||= {};
    person.lastSkillWorkMonth[skill] = this.month;
    const place = this.settlementOf(person);
    if (place.tools > 0 && this.knows(person, 'tools')) {
      place.toolWear = (place.toolWear || 0) + 1;
      if (place.toolWear >= 90) { place.tools--; place.toolWear = 0; }
    }
  },

  updateCapital() {
    for (const place of this.settlements) {
      place.tools ??= 0;
      place.toolWear ??= 0;
      const residents = this.residents(place);
      const artisan = residents.find(person => this.knows(person, 'tools') && person.age >= SOCIAL.childWorkAgeMonths && person.hunger < 50 && person.health > 60 && !person.plan && !person.longTask && !person.expeditionId && !person.conflictId && distance(person, place) <= 2);
      if (artisan && this.actualFoodReserveDays(place) >= 90 && place.tools < Math.ceil(residents.length / 5) && place.wood >= 2 && place.stone >= 1) {
        place.wood -= 2; place.stone -= 1; place.tools++; artisan.hunger = Math.min(100, artisan.hunger + 2); artisan.task = '製作石製工具';
        this.recordWorkSkill(artisan, 'crafting');
        this.log(`${place.name}的居民投入木材、石材與工日製作工具。`, 'normal', { action: 'tool-made', settlementId: place.id, actorId: artisan.id });
      }
    }
    for (const person of this.people) for (const [skill, value] of Object.entries(person.skills || {})) {
      if (this.month - (person.lastSkillWorkMonth?.[skill] ?? this.month) > CIVILIZATION.capital.skillDecayMonths) person.skills[skill] = Math.max(0, value - 0.05);
    }
  },

  recordPopulation() {
    const activeIds = new Set(this.people.map(person => person.id));
    const livingById = new Map(this.people.map(person => [person.id, person]));
    for (const place of this.settlements) {
      const residents = this.residents(place);
      const current = new Set(residents.map(person => person.id));
      const previous = place.lastResidentIds || [...current];
      const births = this.populationEvents.filter(event => event.kind === 'birth' && (livingById.get(event.personId)?.settlementId ?? event.settlementId) === place.id).length;
      const deaths = this.populationEvents.filter(event => event.kind === 'death' && event.settlementId === place.id);
      const arrivals = residents.filter(person => !previous.includes(person.id) && !this.populationEvents.some(event => event.kind === 'birth' && event.personId === person.id)).length;
      const departures = previous.filter(id => !current.has(id) && activeIds.has(id)).length;
      const children = residents.filter(person => person.age < SOCIAL.childWorkAgeMonths).length;
      const adults = residents.filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.age < 720).length;
      const elderly = residents.length - children - adults;
      const workers = residents.filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.age < 720 && person.health >= 50 && person.hunger < 65).length;
      const fertileWomen = residents.filter(person => person.sex === 'f' && person.age >= CIVILIZATION.population.fertileFrom && person.age < CIVILIZATION.population.fertileUntil);
      const partnered = fertileWomen.filter(person => this.eligibleConceptionPartner(person));
      const nutritionReady = fertileWomen.filter(person => person.nutritionHistory?.length >= CIVILIZATION.population.minimumNutritionMonths && person.nutritionHistory.every(Boolean));
      const reserveDays = this.actualFoodReserveDays(place);
      const housing = place.houses.reduce((total, house) => total + BUILDINGS[house.type].residents, 0);
      const recent = (place.economyHistory || []).slice(-3);
      const produced = sum(recent, 'foodIn'), consumed = sum(recent, 'eaten') + sum(recent, 'waste');
      const annual = (place.economyHistory || []).slice(-12);
      const annualNet = Math.max(0, sum(annual, 'foodIn') - sum(annual, 'waste') - sum(annual, 'farmFoodInput') - sum(annual, 'husbandryFoodInput'));
      const perPersonNeed = Math.max(CIVILIZATION.population.minimumMonthlyNutritionPerPerson, annual.length && residents.length ? sum(annual, 'eaten') / annual.length / residents.length : 0);
      const foodCapacity = annual.length >= 3 ? Math.round(annualNet / annual.length * 0.85 / perPersonNeed) : null;
      const knownFarmland = this.nearbyCells(place, 10, cell => ['grass', 'valley'].includes(cell.terrain) && cell.fertility >= 0.35 && (!cell.ownerSettlementId || cell.ownerSettlementId === place.id)).length;
      const landCapacity = residents.some(person => this.knows(person, 'farming')) ? Math.round(knownFarmland * DEVELOPMENT.expectedFieldNutritionPerMonth / DEVELOPMENT.expectedNutritionPerPerson) : null;
      const blockers = [];
      if (!fertileWomen.length) blockers.push('no-fertile-women');
      else if (partnered.length < fertileWomen.length) blockers.push('partner-or-contact');
      if (nutritionReady.length < fertileWomen.length) blockers.push('nutrition');
      if (reserveDays < 30 && produced < consumed * 1.05) blockers.push('food-reserve');
      if (housing < residents.length) blockers.push('housing');
      if (children > workers * CIVILIZATION.population.careChildrenPerAdult) blockers.push('care');
      const record = { month: this.month, population: residents.length, births, deaths: deaths.length,
        deathCauses: Object.fromEntries([...new Set(deaths.map(event => event.cause))].map(cause => [cause, deaths.filter(event => event.cause === cause).length])),
        arrivals, departures, children, adults, elderly, workers, dependents: children + elderly, fertileWomen: fertileWomen.length,
        partneredWomen: partnered.length, nutritionReady: nutritionReady.length, reserveDays: Math.round(reserveDays), housing,
        foodProduced: Math.round(produced), foodConsumed: Math.round(consumed), blockers };
      place.populationHistory ||= [];
      place.populationHistory.push(record);
      place.populationHistory = place.populationHistory.slice(-CIVILIZATION.population.historyMonths);
      place.lastResidentIds = [...current];
      place.populationSummary = {
        current: record, year: this.populationWindow(place, 12), decade: this.populationWindow(place, 120),
        carryingCapacity: { food: foodCapacity, housing, land: landCapacity, care: workers ? Math.floor(workers * CIVILIZATION.population.careChildrenPerAdult) + workers : null,
          total: Math.min(...[foodCapacity, housing, landCapacity, workers ? Math.floor(workers * CIVILIZATION.population.careChildrenPerAdult) + workers : null].filter(value => value != null)) },
        bottleneck: blockers[0] || null
      };
    }
    this.populationEvents = [];
  },

  populationWindow(place, months) {
    const entries = (place.populationHistory || []).slice(-months);
    return { months: entries.length, births: sum(entries, 'births'), deaths: sum(entries, 'deaths'), arrivals: sum(entries, 'arrivals'), departures: sum(entries, 'departures'),
      start: entries.length ? entries[0].population - entries[0].births + entries[0].deaths - entries[0].arrivals + entries[0].departures : 0,
      end: entries.at(-1)?.population ?? 0 };
  },

  updatePolities() {
    for (const place of this.settlements) {
      if (place.polityId == null) place.polityId = this.settlements.find(parent => parent.id === place.parentId)?.polityId ?? this.polities[0].id;
      place.tier = !this.residents(place).length ? 'abandoned' : place.stage === 'outpost' ? 'resource-outpost' : !place.houses.length ? 'temporary-camp' : place.stage === 'dependent' ? 'dependent-colony' : place.stage === 'semi-independent' || place.stage === 'annexed' ? 'satellite-village' : this.residents(place).length >= 60 && place.fields.length >= 8 ? 'regional-center' : place.houses.length >= 2 && place.fields.length >= 2 ? 'mature' : 'village';
      const parent = this.settlements.find(item => item.id === place.parentId);
      if (parent && place.polityId === parent.polityId && place.stage === 'semi-independent') {
        const stable = this.actualFoodReserveDays(place) >= 60 && place.houses.length >= 2 && place.fields.length >= 3 && this.residents(place).length >= 12;
        place.selfSufficientMonths = stable ? (place.selfSufficientMonths || 0) + 1 : 0;
        if (place.selfSufficientMonths >= CIVILIZATION.colony.independenceReviewMonths && this.actualFoodReserveDays(parent) < 30 && !this.supportConvoys.some(convoy => convoy.destinationId === place.id && convoy.status === 'outbound')) {
          const polity = this.makePolity(place, this.polities.find(item => item.id === parent.polityId));
          this.polities.push(polity);
          place.polityId = polity.id; place.stage = 'independent';
          this.log(`${place.name}長期自給後建立獨立共同體。`, 'settlement', { action: 'polity-independent', settlementId: place.id, polityId: polity.id });
        }
      }
    }
    for (const polity of this.polities) {
      polity.settlementIds = this.settlements.filter(place => place.polityId === polity.id).map(place => place.id);
      if (!polity.settlementIds.includes(polity.capitalId) || this.settlements.find(place => place.id === polity.capitalId)?.status === 'abandoned') polity.capitalId = polity.settlementIds.find(id => this.settlements.find(place => place.id === id)?.status !== 'abandoned') ?? polity.settlementIds[0] ?? null;
      const capital = this.settlements.find(place => place.id === polity.capitalId && place.status !== 'abandoned');
      if (capital && ['mature', 'regional-center'].includes(capital.tier)) capital.tier = 'capital';
      if (this.month > 0 && this.month % 12 === 0) {
        const relations = Object.values(polity.relations);
        const atWar = this.conflicts.some(item => item.status === 'active' && [item.a, item.b].includes(polity.id));
        polity.traits.caution = Math.min(100, Math.max(0, polity.traits.caution + Math.min(CIVILIZATION.politics.yearlyTraitChangeMax, relations.filter(item => item.pressure >= CIVILIZATION.politics.defensePressure).length * CIVILIZATION.politics.traitLearning + (atWar ? 1 : 0))));
        polity.traits.cooperation = Math.min(100, Math.max(0, polity.traits.cooperation + (atWar ? -1 : Math.min(CIVILIZATION.politics.yearlyTraitChangeMax, relations.filter(item => item.pressure < CIVILIZATION.politics.negotiatePressure).length * CIVILIZATION.politics.traitLearning))));
      }
    }
    this.updateBorderRelations();
    this.updateConflicts();
    this.updatePolityHealth();
  },

  updatePolityHealth() {
    for (const polity of this.polities) {
      const places = this.settlements.filter(place => place.polityId === polity.id && place.status !== 'abandoned');
      const population = places.reduce((total, place) => total + this.residents(place).length, 0);
      const history = places.flatMap(place => (place.economyHistory || []).slice(-6));
      const produced = sum(history, 'foodIn'), required = sum(history, 'eaten') + sum(history, 'waste');
      const foodScore = required > 0 ? bound(produced / required * 100) : population ? 50 : 0;
      const coreScores = places.map(place => {
        const influence = this.territory[`${place.x},${place.y}`] || {};
        const own = influence[place.id] || 0;
        const rival = Math.max(0, ...Object.entries(influence).filter(([id]) => this.settlements.find(item => item.id === Number(id))?.polityId !== polity.id).map(([, value]) => value));
        return own + rival > 0 ? bound(own / (own + rival) * 100) : 50;
      });
      const coreScore = coreScores.length ? coreScores.reduce((total, value) => total + value, 0) / coreScores.length : 0;
      const workers = places.flatMap(place => this.residents(place)).filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health >= 50 && person.hunger < 65).length;
      const laborScore = population ? bound(workers / population * 150) : 0;
      const assets = places.reduce((total, place) => total + place.houses.length + place.fields.length + place.enclosures.length, 0);
      const assetScore = population ? bound(assets / Math.max(1, population / 2) * 100) : 0;
      polity.cohesion = bound(50 + (coreScore - 50) * 0.2 + (foodScore - 50) * 0.2 + ((polity.traits.culturalCohesion ?? 50) - 50) * 0.2);
      polity.autonomyScore = Math.round(foodScore * 0.3 + coreScore * 0.25 + laborScore * 0.15 + assetScore * 0.15 + polity.cohesion * 0.15);
      polity.autonomyCrisisMonths = polity.autonomyScore < CIVILIZATION.politics.autonomyCrisisThreshold ? (polity.autonomyCrisisMonths || 0) + 1 : 0;
      polity.status = !population ? 'extinct' : polity.autonomyCrisisMonths >= CIVILIZATION.politics.autonomyCrisisMonths ? 'declining' : 'active';
      polity.activeConflicts = this.conflicts.filter(conflict => ['proposed', 'negotiating', 'active'].includes(conflict.status) && [conflict.a, conflict.b].includes(polity.id)).map(conflict => conflict.id);
      polity.developmentGoals = [...new Set(places.map(place => place.development?.goal).filter(Boolean))].slice(0, 4);
    }
  },

  updateBorderRelations() {
    const contacts = new Map();
    for (const place of this.settlements) place.borderPressure = 0;
    for (const [key, influence] of Object.entries(this.territory)) {
      const neighbors = Object.entries(influence).filter(([, value]) => value >= 2).map(([id, value]) => ({ place: this.settlements.find(item => item.id === Number(id)), value })).filter(item => item.place);
      for (let i = 0; i < neighbors.length; i++) for (let j = i + 1; j < neighbors.length; j++) {
        const a = neighbors[i], b = neighbors[j];
        if (a.place.polityId === b.place.polityId) continue;
        const pair = [a.place.polityId, b.place.polityId].sort((x, y) => x - y).join(':');
        const item = contacts.get(pair) || { a: Math.min(a.place.polityId, b.place.polityId), b: Math.max(a.place.polityId, b.place.polityId), tiles: 0, x: 0, y: 0, pressure: 0 };
        const [x, y] = key.split(',').map(Number);
        item.tiles++; item.x += x; item.y += y; item.pressure += Math.min(a.value, b.value);
        contacts.set(pair, item);
      }
    }
    for (const contact of contacts.values()) {
      const a = this.polities.find(item => item.id === contact.a), b = this.polities.find(item => item.id === contact.b);
      if (!a || !b) continue;
      const pressure = Math.min(100, contact.pressure / Math.max(1, contact.tiles) * 0.6 + Math.min(50, contact.tiles * 2));
      const border = { x: Math.round(contact.x / contact.tiles), y: Math.round(contact.y / contact.tiles) };
      for (const place of this.settlements) if ([a.id, b.id].includes(place.polityId) && distance(place, border) <= CIVILIZATION.politics.contactDistance) place.borderPressure = Math.max(place.borderPressure, Math.round(pressure));
      for (const [source, target] of [[a, b], [b, a]]) {
        const relation = source.relations[target.id] ||= { trust: 50, hostility: 10, familiarity: 0, pressure: 0, contactMonths: 0, negotiationMonths: 0, cooldownUntil: 0, grievance: 0, cooperation: 0, resourceCompetition: 0, territorialLoss: 0, economicDependency: 0, perceivedThreat: 0, tradeValue: 0 };
        const incursions = this.logs.filter(event => event.month === this.month && event.action === 'land-incursion' && this.settlements.find(place => place.id === event.settlementId)?.polityId === source.id && this.settlements.find(place => place.id === event.intruderSettlementId)?.polityId === target.id).length;
        relation.pressure = Math.round(pressure);
        relation.contactMonths++;
        relation.familiarity = bound(relation.familiarity + 1);
        relation.resourceCompetition = bound(pressure);
        relation.grievance = bound(relation.grievance * 0.99 + Math.min(15, incursions * 0.2));
        relation.hostility = bound(relation.hostility * 0.98 + (pressure >= CIVILIZATION.politics.defensePressure ? 1 : 0) + Math.min(15, incursions * 0.2));
        relation.trust = bound(relation.trust + (pressure < CIVILIZATION.politics.observePressure ? (source.traits.cooperativeness - 50) / 100 : -Math.min(2, incursions * 0.2)));
        relation.perceivedThreat = bound(pressure * 0.65 + relation.hostility * 0.35);
        relation.lastContactMonth = this.month;
        relation.status = pressure >= CIVILIZATION.politics.defensePressure ? 'defensive' : pressure >= CIVILIZATION.politics.negotiatePressure ? 'negotiating' : 'contact';
        if (pressure >= CIVILIZATION.politics.negotiatePressure) relation.negotiationMonths++;
        else relation.negotiationMonths = 0;
        if (!source.knownPolities.includes(target.id)) source.knownPolities.push(target.id);
      }
      if (pressure >= CIVILIZATION.politics.severePressure && a.relations[b.id].negotiationMonths >= CIVILIZATION.politics.negotiationMonths && !this.conflicts.some(item => ['proposed', 'negotiating', 'active'].includes(item.status) && item.a === a.id && item.b === b.id)) {
        const candidates = [[a, b], [b, a]].map(([attacker, defender]) => ({ attacker, defender, ...this.conflictReadiness(attacker, defender, border) })).filter(option => option.motivation >= CIVILIZATION.politics.aggressionThreshold && option.feasibility >= CIVILIZATION.politics.feasibilityThreshold && option.attacker.relations[option.defender.id].hostility >= CIVILIZATION.politics.hostilityThreshold && this.month >= option.attacker.relations[option.defender.id].cooldownUntil && !this.conflicts.some(item => ['proposed', 'negotiating', 'active'].includes(item.status) && item.aggressorId === option.attacker.id)).sort((x, y) => y.motivation - x.motivation);
        const chosen = candidates[0];
        if (!chosen) continue;
        this.conflicts.push({ id: ++this.id, a: a.id, b: b.id, aggressorId: chosen.attacker.id, defenderId: chosen.defender.id, status: 'proposed', proposedMonth: this.month, startedMonth: null, objective: 'border-control', motivation: chosen.motivation, feasibility: chosen.feasibility, border, losses: { [a.id]: 0, [b.id]: 0 }, provisions: { [a.id]: 0, [b.id]: 0 } });
        this.log(`${chosen.attacker.name}對爭議土地提出強硬主張，雙方開始交涉。`, 'settlement', { action: 'border-dispute', polityIds: [a.id, b.id] });
      }
    }
    for (const polity of this.polities) for (const [otherId, relation] of Object.entries(polity.relations)) if (!contacts.has([polity.id, Number(otherId)].sort((a, b) => a - b).join(':'))) { relation.pressure = Math.max(0, relation.pressure - 5); relation.hostility = bound(relation.hostility * 0.98); relation.grievance = bound((relation.grievance || 0) * 0.99); }
  },

  conflictReadiness(attacker, defender, border) {
    const origin = this.settlements.filter(place => place.polityId === attacker.id && place.status !== 'abandoned').sort((a, b) => distance(a, border) - distance(b, border))[0];
    const target = this.settlements.filter(place => place.polityId === defender.id && place.status !== 'abandoned').sort((a, b) => distance(a, border) - distance(b, border))[0];
    if (!origin || !target) return { motivation: 0, feasibility: 0 };
    const people = this.residents(origin);
    const workers = people.filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health > 60 && person.hunger < 60 && !person.expeditionId && !person.supportId);
    const reserveDays = this.actualFoodReserveDays(origin);
    const capacity = origin.populationSummary?.carryingCapacity.food;
    const scarcity = bound(Math.max(0, 60 - reserveDays) / 60 * 100 + (capacity == null ? 0 : Math.max(0, people.length - capacity) / Math.max(1, people.length) * 70));
    const targetCells = this.nearbyCells(target, 4);
    const targetValue = bound(mean(targetCells, 'landValue') + Math.min(30, target.fields.length * 4 + target.enclosures.length * 5));
    const relation = attacker.relations[defender.id];
    const motivation = scarcity * 0.25 + targetValue * 0.25 + relation.hostility * 0.2 + attacker.traits.expansionism * 0.15 + relation.grievance * 0.15;
    const mobilizable = Math.min(workers.length, Math.floor(people.length * CIVILIZATION.politics.maxMobilizationFraction));
    const required = Math.max(2, Math.ceil(people.length * 0.08));
    const feasibility = reserveDays < CIVILIZATION.politics.offensiveFoodReserveDays || mobilizable < required || distance(origin, target) > CIVILIZATION.politics.contactDistance ? 0 : bound(35 * mobilizable / required + 35 * reserveDays / CIVILIZATION.politics.offensiveFoodReserveDays + 20 * (1 - distance(origin, target) / CIVILIZATION.politics.contactDistance) + 10 * Math.max(0, 1 - target.defenseProjects.length / 5));
    return { motivation: Math.round(motivation), feasibility: Math.round(feasibility) };
  },

  updateConflicts() {
    for (const conflict of this.conflicts.filter(item => item.status === 'stalemate' && this.month - item.stalemateMonth >= 3)) {
      conflict.status = 'ceasefire'; conflict.endedMonth = this.month;
      for (const [a, b] of [[conflict.a, conflict.b], [conflict.b, conflict.a]]) {
        const relation = this.polities.find(item => item.id === a)?.relations[b];
        if (relation) relation.cooldownUntil = this.month + CIVILIZATION.politics.peaceCooldownMonths;
      }
      this.log('邊境雙方僵持後達成停火。', 'settlement', { action: 'border-ceasefire', conflictId: conflict.id });
    }
    for (const conflict of this.conflicts.filter(item => ['proposed', 'negotiating'].includes(item.status))) {
      if (conflict.status === 'proposed') { conflict.status = 'negotiating'; conflict.negotiatingSinceMonth = this.month; continue; }
      const attacker = this.polities.find(item => item.id === conflict.aggressorId);
      const defender = this.polities.find(item => item.id === conflict.defenderId);
      const relation = attacker?.relations[defender?.id];
      const readiness = attacker && defender ? this.conflictReadiness(attacker, defender, conflict.border) : { motivation: 0, feasibility: 0 };
      if (!relation || relation.pressure < CIVILIZATION.politics.negotiatePressure || readiness.motivation < CIVILIZATION.politics.aggressionThreshold || readiness.feasibility < CIVILIZATION.politics.feasibilityThreshold) {
        conflict.status = 'resolved';
        if (relation) relation.cooldownUntil = this.month + CIVILIZATION.politics.peaceCooldownMonths;
        this.log('邊境爭議經過交涉後降溫。', 'settlement', { action: 'border-resolved', conflictId: conflict.id });
        continue;
      }
      if (this.month - conflict.negotiatingSinceMonth < CIVILIZATION.politics.negotiationMonths) continue;
      conflict.status = 'active'; conflict.startedMonth = this.month;
      this.log(`${attacker.name}與${defender.name}的邊境交涉失敗，進入實際衝突。`, 'settlement', { action: 'border-conflict', conflictId: conflict.id });
    }
    for (const conflict of this.conflicts.filter(item => item.status === 'active')) {
      conflict.participantIds ||= {};
      for (const id of [conflict.a, conflict.b]) {
        const polity = this.polities.find(item => item.id === id);
        const place = this.settlements.filter(item => item.polityId === id && item.status !== 'abandoned').sort((a, b) => distance(a, conflict.border) - distance(b, conflict.border))[0];
        if (!polity || !place) continue;
        if (!conflict.participantIds[id]?.length) {
          const fighters = this.residents(place).filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health > 60 && person.hunger < 60 && !person.pregnant && !person.expeditionId && !person.supportId && !person.conflictId && !(person.cargo || []).length).sort((a, b) => distance(a, conflict.border) - distance(b, conflict.border)).slice(0, Math.max(1, Math.floor(this.residents(place).length * CIVILIZATION.politics.maxMobilizationFraction)));
          conflict.participantIds[id] = [];
          for (const person of fighters) {
            const food = this.takeExpeditionFood(place, 2);
            if (food.reduce((total, batch) => total + batch.amount, 0) < 0.5) { place.storage.push(...food); break; }
            person.conflictId = conflict.id; person.conflictRations = food; person.onExpedition = true;
            conflict.participantIds[id].push(person.id);
            conflict.provisions[id] += food.reduce((total, batch) => total + batch.amount, 0);
          }
        }
      }
      const forces = [conflict.a, conflict.b].map(id => (conflict.participantIds[id] || []).filter(personId => this.people.some(person => person.id === personId && person.health > 0 && person.conflictId === conflict.id)).length);
      if (this.month - conflict.startedMonth >= 3 && forces.every(value => value > 0) && Object.values(conflict.losses).every(value => value === 0)) {
        conflict.status = 'stalemate'; conflict.stalemateMonth = this.month; conflict.outcome = 'stalemate';
        this.demobilizeConflict(conflict);
        this.log('邊境雙方僵持，暫停動員並保留爭議。', 'settlement', { action: 'border-stalemate', conflictId: conflict.id });
        continue;
      }
      if (this.month - conflict.startedMonth >= CIVILIZATION.politics.conflictMonths || forces.some(value => value === 0)) {
        conflict.status = 'ceasefire'; conflict.endedMonth = this.month;
        this.demobilizeConflict(conflict);
        for (const [a, b] of [[conflict.a, conflict.b], [conflict.b, conflict.a]]) {
          const relation = this.polities.find(item => item.id === a)?.relations[b];
          if (relation) relation.cooldownUntil = this.month + CIVILIZATION.politics.peaceCooldownMonths;
        }
        this.log('邊境衝突因補給、損失或時間而停火。', 'settlement', { action: 'border-ceasefire', conflictId: conflict.id });
      }
    }
  },

  advanceConflictDay() {
    for (const conflict of this.conflicts.filter(item => item.status === 'active')) {
      const forces = [conflict.a, conflict.b].map(id => (conflict.participantIds?.[id] || []).map(personId => this.people.find(person => person.id === personId)).filter(person => person?.health > 0 && person.conflictId === conflict.id));
      for (const [side, fighters] of forces.entries()) for (const person of fighters) {
        person.onExpedition = true;
        if (distance(person, conflict.border) > 1) {
          this.moveToward(person, conflict.border, 1);
          person.hunger = Math.min(100, person.hunger + 0.35);
        }
        if (person.hunger > 50) {
          const ration = person.conflictRations?.find(batch => batch.amount >= 0.2);
          if (ration) { ration.amount -= 0.2; person.hunger = Math.max(0, person.hunger - FOOD[ration.type].nutrition * 0.2); }
        }
        if (forces[1 - side].some(enemy => distance(enemy, person) <= 1) && this.rand() < 0.04) {
          person.health -= 8; person.injury += 4; conflict.losses[side ? conflict.b : conflict.a]++;
        }
        person.task = '邊境防衛';
      }
    }
  },

  demobilizeConflict(conflict) {
    for (const person of this.people.filter(item => item.conflictId === conflict.id)) {
      person.cargo ||= [];
      person.cargo.push(...(person.conflictRations || []).filter(batch => batch.amount > 0).map(batch => ({ type: batch.type, amount: batch.amount })));
      person.conflictRations = [];
      person.conflictId = null;
      person.onExpedition = false;
      person.task = '從邊境返鄉';
    }
  },

  settleConflicts() {
    for (const conflict of this.conflicts.filter(item => item.status === 'ceasefire')) {
      if (conflict.outcome === 'stalemate') { conflict.status = 'resolved'; continue; }
      if (this.month - conflict.endedMonth > CIVILIZATION.politics.peaceCooldownMonths) { conflict.status = 'resolved'; continue; }
      const options = [[conflict.a, conflict.b], [conflict.b, conflict.a]];
      for (const [winnerId, loserId] of options) {
        const winner = this.polities.find(item => item.id === winnerId);
        const loser = this.polities.find(item => item.id === loserId);
        if (!winner || !loser) continue;
        const target = this.settlements.find(place => place.polityId === loserId && place.status !== 'abandoned');
        const base = this.settlements.filter(place => place.polityId === winnerId && place.status !== 'abandoned').sort((a, b) => distance(a, target || b) - distance(b, target || a))[0];
        if (!target || !base || distance(base, target) > CIVILIZATION.politics.contactDistance) continue;
        const core = this.nearbyCells(target, 2);
        const controlled = core.filter(cell => {
          const influence = this.territory[`${cell.x},${cell.y}`] || {};
          return (influence[base.id] || 0) >= CIVILIZATION.politics.claimMinimum && (influence[base.id] || 0) - (influence[target.id] || 0) >= CIVILIZATION.politics.claimAdvantage;
        }).length / Math.max(1, core.length);
        const occupied = controlled >= CIVILIZATION.politics.annexationCoreFraction;
        const weak = loser.autonomyCrisisMonths >= CIVILIZATION.politics.autonomyCrisisMonths && this.residents(target).length > 0 && this.actualFoodReserveDays(target) < 20;
        conflict.annexationMonthsByPolity ||= {};
        if (!occupied || !weak || conflict.provisions[winnerId] <= 0) { conflict.annexationMonthsByPolity[winnerId] = 0; continue; }
        conflict.annexationMonthsByPolity[winnerId] = (conflict.annexationMonthsByPolity[winnerId] || 0) + 1;
        if (conflict.annexationMonthsByPolity[winnerId] < CIVILIZATION.politics.annexationCoreMonths) continue;
        target.polityId = winnerId; target.parentId = base.id; target.stage = 'annexed'; target.annexedMonth = this.month;
        for (const asset of [...target.houses, ...target.fields, ...target.enclosures]) asset.ownerId = winnerId;
        winner.settlementIds.push(target.id); loser.settlementIds = loser.settlementIds.filter(id => id !== target.id);
        conflict.status = 'settled';
        this.log(`${target.name}在長期邊境控制與衰退後併入${winner.name}；人口與資產保留原地。`, 'settlement', { action: 'settlement-annexed', settlementId: target.id, polityId: winnerId, conflictId: conflict.id });
        break;
      }
    }
  },

  reclaimAbandonedAssets() {
    for (const ruin of this.settlements.filter(place => place.status === 'abandoned' && this.month - (place.abandonedSinceMonth ?? this.month) >= 12)) {
      const assets = [...ruin.houses.map(item => ({ item, kind: 'houses' })), ...ruin.fields.map(item => ({ item, kind: 'fields' })), ...ruin.enclosures.map(item => ({ item, kind: 'enclosures' }))];
      for (const { item, kind } of assets) {
        const claims = this.territoryAt(item.x, item.y);
        const lead = claims[0], next = claims[1];
        if (!lead || lead.settlementId === ruin.id || lead.strength < CIVILIZATION.politics.claimMinimum || lead.strength - (next?.strength || 0) < CIVILIZATION.politics.claimAdvantage) { item.claimMonths = 0; continue; }
        const claimant = this.settlements.find(place => place.id === lead.settlementId && place.status !== 'abandoned');
        if (!claimant) continue;
        if (item.claimantId !== claimant.id) item.claimMonths = 0;
        item.claimantId = claimant.id;
        item.claimMonths = (item.claimMonths || 0) + 1;
        if (item.claimMonths < CIVILIZATION.politics.claimMonths) continue;
        const worker = this.residents(claimant).find(person => person.health > 50 && person.hunger < 65 && distance(person, item) <= 1);
        if (!worker || claimant.wood < 2) continue;
        const maximum = kind === 'houses' ? BUILDINGS[item.type].health : 100;
        if (kind === 'fields' ? (item.viability || 0) < 0.3 : item.health < maximum * 0.3) continue;
        claimant.wood -= 2; worker.hunger = Math.min(100, worker.hunger + 2);
        if (kind === 'fields') { item.viability = Math.min(1, (item.viability || 0) + 0.1); item.damage = Math.max(0, (item.damage || 0) - 0.2); }
        else item.health = Math.min(maximum, item.health + 20);
        item.ownerId = claimant.polityId;
        item.managingSettlementId = claimant.id;
        item.lastMaintainedTime = this.month;
        item.abandonmentStatus = 'managed';
        ruin[kind] = ruin[kind].filter(asset => asset.id !== item.id);
        claimant[kind].push(item);
        this.getCell(item.x, item.y).ownerSettlementId = claimant.id;
        ruin.farmPlots = ruin.fields.length; claimant.farmPlots = claimant.fields.length;
        this.log(`${claimant.name}的居民到達荒廢設施並投入木材修復接管。`, 'settlement', { action: 'asset-reclaimed', settlementId: claimant.id, assetId: item.id });
      }
    }
  },

  updateAssetLedger() {
    for (const place of this.settlements) {
      for (const [kind, assets] of [['house', place.houses], ['field', place.fields], ['pen', place.enclosures]]) for (const asset of assets) {
        const maximum = kind === 'house' ? BUILDINGS[asset.type].health : kind === 'pen' ? HUSBANDRY.pen.health : 1;
        asset.ownerId ??= place.polityId;
        asset.managingSettlementId = place.id;
        asset.lastUsedTime ??= asset.builtMonth ?? place.foundedMonth ?? 0;
        asset.lastMaintainedTime ??= asset.builtMonth ?? place.foundedMonth ?? 0;
        asset.occupancy = kind === 'house' ? this.people.filter(person => person.homeId === asset.id).length : kind === 'pen' ? this.penOccupancy(asset) : asset.phase === 'fallow' ? 0 : 1;
        if (kind === 'field' && asset.lastWorkedMonth === this.month || kind === 'pen' && asset.occupancy || kind === 'house' && asset.occupancy) asset.lastUsedTime = this.month;
        asset.condition = kind === 'field' ? bound((asset.viability || 0) * 100 - (asset.damage || 0) * 30) : bound(asset.health / Math.max(1, maximum) * 100);
        asset.repairCost = kind === 'field' ? Math.ceil((asset.damage || 0) * 2) : Math.ceil((1 - asset.condition / 100) * (kind === 'house' ? (BUILDINGS[asset.type].materials.wood || 2) : HUSBANDRY.repairWood));
        asset.reuseValue = kind === 'house' ? BUILDINGS[asset.type].residents * 5 + BUILDINGS[asset.type].storage : kind === 'field' ? DEVELOPMENT.expectedFieldNutritionPerMonth : this.penCapacity(asset) * 5;
        asset.abandonmentStatus = place.status === 'abandoned' ? 'abandoned' : this.month - asset.lastUsedTime >= 12 && !asset.occupancy ? 'idle' : 'managed';
      }
    }
  },

  updateReuseOpportunities() {
    const abandoned = this.settlements.filter(place => place.status === 'abandoned' && this.month - (place.abandonedSinceMonth ?? this.month) >= 12);
    for (const place of this.settlements) {
      place.reuseTarget = null;
      if (place.status === 'abandoned' || place.wood < 2 || this.actualFoodReserveDays(place) < 60) continue;
      const options = abandoned.flatMap(ruin => [...ruin.houses, ...ruin.fields, ...ruin.enclosures].map(asset => ({ ruin, asset }))).filter(({ asset }) => distance(place, asset) <= 12 && (asset.health != null ? asset.health >= 30 : (asset.viability || 0) >= 0.3) && this.getCell(asset.x, asset.y)?.terrain !== 'water');
      options.sort((a, b) => (b.asset.type === 'stone' ? 10 : b.asset.type === 'wood' ? 8 : 5) - distance(place, b.asset) - ((a.asset.type === 'stone' ? 10 : a.asset.type === 'wood' ? 8 : 5) - distance(place, a.asset)));
      if (options[0]) place.reuseTarget = { x: options[0].asset.x, y: options[0].asset.y, assetId: options[0].asset.id, formerSettlementId: options[0].ruin.id };
    }
  },

  mergeConnectedSettlements() {
    for (const child of [...this.settlements]) {
      if (child === this.village || child.status === 'abandoned' || this.residents(child).length === 0) continue;
      const peers = this.settlements.filter(place => place !== child && place.polityId === child.polityId && place.status !== 'abandoned' && distance(place, child) <= CIVILIZATION.politics.contactDistance && !this.supportConvoys.some(convoy => ['outbound', 'returning'].includes(convoy.status) && [convoy.originId, convoy.destinationId].includes(child.id)));
      const parent = peers.sort((a, b) => (a === this.village ? -1 : b === this.village ? 1 : this.residents(b).length - this.residents(a).length))[0];
      if (!parent) continue;
      let overlap = 0, aTiles = 0, bTiles = 0;
      for (const influence of Object.values(this.territory)) {
        const a = (influence[parent.id] || 0) >= 2, b = (influence[child.id] || 0) >= 2;
        if (a) aTiles++; if (b) bTiles++; if (a && b) overlap++;
      }
      const ratio = overlap / Math.max(1, Math.min(aTiles, bTiles));
      const connected = this.pathStep(parent, child) && this.nearbyCells(child, 3).some(cell => cell.activityIntensity >= 5);
      child.mergeMonths = ratio >= CIVILIZATION.politics.mergeOverlap && connected ? (child.mergeMonths || 0) + 1 : 0;
      if (child.mergeMonths < CIVILIZATION.politics.mergeMonths || this.month - (parent.lastMergeMonth ?? -1000) < CIVILIZATION.politics.mergeCooldownMonths) continue;
      const mergedResidents = this.residents(child);
      for (const person of mergedResidents) person.settlementId = parent.id;
      for (const kind of ['houses', 'fields', 'enclosures', 'construction', 'penConstruction', 'defenseProjects', 'reservations']) parent[kind].push(...child[kind]);
      for (const asset of [...child.houses, ...child.fields, ...child.enclosures]) asset.managingSettlementId = parent.id;
      parent.development.projects.push(...(child.development?.projects || []));
      parent.storage.push(...child.storage);
      for (const resource of ['wood', 'stone', 'thatch', 'seeds']) parent[resource] += child[resource];
      parent.farmPlots = parent.fields.length;
      parent.lastResidentIds.push(...child.lastResidentIds);
      for (const place of this.settlements) if (place.parentId === child.id) place.parentId = parent.id;
      for (const [key, influence] of Object.entries(this.territory)) if (influence[child.id] != null) { influence[parent.id] = Math.max(influence[parent.id] || 0, influence[child.id]); delete influence[child.id]; }
      for (const row of this.cells) for (const cell of row) if (cell.ownerSettlementId === child.id) cell.ownerSettlementId = parent.id;
      this.settlements = this.settlements.filter(place => place !== child);
      for (const polity of this.polities) polity.settlementIds = polity.settlementIds.filter(id => id !== child.id);
      const polity = this.polities.find(item => item.id === parent.polityId);
      polity?.history.push({ month: this.month, action: 'settlement-merged', survivorId: parent.id, mergedId: child.id, populationHistory: child.populationHistory });
      if (parent.populationHistory.at(-1)?.month === this.month) {
        const record = parent.populationHistory.at(-1);
        record.arrivals += mergedResidents.length;
        record.population += mergedResidents.length;
        parent.populationSummary = { ...parent.populationSummary, current: record, year: this.populationWindow(parent, 12), decade: this.populationWindow(parent, 120) };
      }
      this.withSettlement(parent, () => this.enforceStorageCapacity());
      parent.lastMergeMonth = this.month;
      this.log(`${child.name}與${parent.name}的生活圈持續重疊，居民和實體資產合為一座聚落。`, 'settlement', { action: 'settlement-merged', settlementId: parent.id, mergedId: child.id });
    }
  },

  advanceCivilization() {
    this.updateCapital();
    this.recordPopulation();
    this.updatePolities();
    this.settleConflicts();
    this.reclaimAbandonedAssets();
    this.mergeConnectedSettlements();
    this.updateReuseOpportunities();
    this.updateAssetLedger();
  }
};
