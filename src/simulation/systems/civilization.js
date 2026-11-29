import { BUILDINGS, CIVILIZATION, SOCIAL } from '../../../rules/index.js';
import { distance } from '../math.js';

const sum = (items, key) => items.reduce((total, item) => total + (item[key] || 0), 0);
const mean = (items, key) => items.length ? sum(items, key) / items.length : 0;

export const civilizationSystem = {
  makePolity(place, parent = null) {
    return { id: ++this.id, name: `${place.name}共同體`, capitalId: place.id, settlementIds: [place.id], parentPolityId: parent?.id ?? null,
      foundedMonth: this.month, traits: { cooperation: 50, caution: 50, ambition: 50 }, relations: {}, history: [] };
  },

  workEfficiency(person, skill) {
    const value = person.skills?.[skill] || 0;
    const place = this.settlementOf(person);
    const tool = place.tools > 0 && this.knows(person, 'tools') ? 1.1 : 1;
    return Math.min(CIVILIZATION.capital.combinedMultiplierMax, (0.8 + Math.min(1, value / 100)) * tool);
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
      if (this.foodReserveDays(place) >= 90 && place.tools < Math.ceil(residents.length / 5) && place.wood >= 2 && place.stone >= 1 && residents.some(person => this.knows(person, 'tools') && person.age >= SOCIAL.childWorkAgeMonths && person.hunger < 50)) {
        place.wood -= 2; place.stone -= 1; place.tools++;
        this.log(`${place.name}投入木材與石材製作工具。`, 'normal', { action: 'tool-made', settlementId: place.id });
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
      const reserveDays = this.foodReserveDays(place);
      const housing = place.houses.reduce((total, house) => total + BUILDINGS[house.type].residents, 0);
      const recent = (place.economyHistory || []).slice(-3);
      const produced = sum(recent, 'foodIn'), consumed = sum(recent, 'eaten') + sum(recent, 'waste');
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
        carryingCapacity: { food: consumed > 0 ? Math.round(residents.length * produced / consumed) : null, housing, care: workers ? Math.floor(workers * CIVILIZATION.population.careChildrenPerAdult) + workers : null },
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
      place.tier = !this.residents(place).length ? 'abandoned' : place.stage === 'dependent' ? 'dependent-colony' : place.stage === 'semi-independent' ? 'satellite' : place.houses.length < 2 ? 'camp' : this.residents(place).length >= 60 && place.fields.length >= 8 ? 'regional-center' : 'mature';
      const parent = this.settlements.find(item => item.id === place.parentId);
      if (parent && place.polityId === parent.polityId && place.stage === 'semi-independent') {
        const stable = this.foodReserveDays(place) >= 60 && place.houses.length >= 2 && place.fields.length >= 3 && this.residents(place).length >= 12;
        place.selfSufficientMonths = stable ? (place.selfSufficientMonths || 0) + 1 : 0;
        if (place.selfSufficientMonths >= CIVILIZATION.colony.independenceReviewMonths && this.foodReserveDays(parent) < 30 && !this.supportConvoys.some(convoy => convoy.destinationId === place.id && convoy.status === 'outbound')) {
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
  },

  updateBorderRelations() {
    const contacts = new Map();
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
      for (const [source, target] of [[a, b], [b, a]]) {
        const relation = source.relations[target.id] ||= { trust: 50, hostility: 0, pressure: 0, contactMonths: 0, negotiationMonths: 0, cooldownUntil: 0 };
        relation.pressure = Math.round(pressure);
        relation.contactMonths++;
        relation.hostility = Math.min(100, Math.max(0, relation.hostility + (pressure >= CIVILIZATION.politics.negotiatePressure ? 2 : -1)));
        if (pressure >= CIVILIZATION.politics.negotiatePressure) relation.negotiationMonths++;
        else relation.negotiationMonths = 0;
      }
      if (pressure >= CIVILIZATION.politics.severePressure && a.relations[b.id].negotiationMonths >= CIVILIZATION.politics.negotiationMonths && this.month >= a.relations[b.id].cooldownUntil && !this.conflicts.some(item => item.status === 'active' && item.a === a.id && item.b === b.id)) {
        this.conflicts.push({ id: ++this.id, a: a.id, b: b.id, status: 'active', startedMonth: this.month, border: { x: Math.round(contact.x / contact.tiles), y: Math.round(contact.y / contact.tiles) }, losses: { [a.id]: 0, [b.id]: 0 }, provisions: { [a.id]: 0, [b.id]: 0 } });
        this.log(`${a.name}與${b.name}在實際接壤地帶發生衝突。`, 'settlement', { action: 'border-conflict', polityIds: [a.id, b.id] });
      }
    }
    for (const polity of this.polities) for (const [otherId, relation] of Object.entries(polity.relations)) if (!contacts.has([polity.id, Number(otherId)].sort((a, b) => a - b).join(':'))) { relation.pressure = Math.max(0, relation.pressure - 5); relation.hostility = Math.max(0, relation.hostility - 1); }
  },

  updateConflicts() {
    for (const conflict of this.conflicts.filter(item => item.status === 'active')) {
      for (const id of [conflict.a, conflict.b]) {
        const polity = this.polities.find(item => item.id === id);
        const place = this.settlements.filter(item => item.polityId === id).sort((a, b) => distance(a, conflict.border) - distance(b, conflict.border))[0];
        if (!polity || !place) continue;
        const fighters = this.residents(place).filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health > 60 && person.hunger < 60 && !person.expeditionId && !person.supportId).sort((a, b) => distance(a, conflict.border) - distance(b, conflict.border)).slice(0, Math.max(1, Math.floor(this.residents(place).length * 0.1)));
        if (this.foodReserveDays(place) < 10) continue;
        const ration = place.storage.find(batch => batch.amount >= 0.25);
        if (!ration) continue;
        ration.amount -= 0.25; conflict.provisions[id] += 0.25;
        for (const person of fighters) {
          if (distance(person, conflict.border) > 2) this.moveToward(person, conflict.border, 1);
          else if (this.rand() < 0.04) { person.health -= 8; person.injury += 4; conflict.losses[id]++; }
          person.hunger = Math.min(100, person.hunger + 0.5);
          person.task = '邊境防衛';
        }
      }
      if (this.month - conflict.startedMonth >= CIVILIZATION.politics.conflictMonths || Object.values(conflict.provisions).some(value => value === 0)) {
        conflict.status = 'ceasefire'; conflict.endedMonth = this.month;
        for (const [a, b] of [[conflict.a, conflict.b], [conflict.b, conflict.a]]) {
          const relation = this.polities.find(item => item.id === a)?.relations[b];
          if (relation) relation.cooldownUntil = this.month + CIVILIZATION.politics.peaceCooldownMonths;
        }
        this.log('邊境衝突因補給、損失或時間而停火。', 'settlement', { action: 'border-ceasefire', conflictId: conflict.id });
      }
    }
  },

  settleConflicts() {
    for (const conflict of this.conflicts.filter(item => item.status === 'ceasefire')) {
      if (this.month - conflict.endedMonth > CIVILIZATION.politics.peaceCooldownMonths) { conflict.status = 'resolved'; continue; }
      const options = [[conflict.a, conflict.b], [conflict.b, conflict.a]];
      for (const [winnerId, loserId] of options) {
        const winner = this.polities.find(item => item.id === winnerId);
        const loser = this.polities.find(item => item.id === loserId);
        if (!winner || !loser) continue;
        const target = this.settlements.find(place => place.polityId === loserId && place.status !== 'abandoned');
        const base = this.settlements.filter(place => place.polityId === winnerId && place.status !== 'abandoned').sort((a, b) => distance(a, target || b) - distance(b, target || a))[0];
        if (!target || !base || distance(base, target) > CIVILIZATION.politics.contactDistance) continue;
        const influence = this.territory[`${target.x},${target.y}`] || {};
        const occupied = (influence[base.id] || 0) >= CIVILIZATION.politics.claimMinimum && (influence[base.id] || 0) - (influence[target.id] || 0) >= CIVILIZATION.politics.claimAdvantage;
        const weak = this.residents(target).length > 0 && this.residents(target).length <= Math.max(4, this.residents(base).length / 4) && this.foodReserveDays(target) < 20;
        conflict.annexationMonthsByPolity ||= {};
        if (!occupied || !weak || conflict.provisions[winnerId] <= 0) { conflict.annexationMonthsByPolity[winnerId] = 0; continue; }
        conflict.annexationMonthsByPolity[winnerId] = (conflict.annexationMonthsByPolity[winnerId] || 0) + 1;
        if (conflict.annexationMonthsByPolity[winnerId] < CIVILIZATION.politics.claimMonths) continue;
        target.polityId = winnerId; target.parentId = base.id; target.stage = 'annexed'; target.annexedMonth = this.month;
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
        if (item.health < maximum * 0.3) continue;
        claimant.wood -= 2; worker.hunger = Math.min(100, worker.hunger + 2);
        ruin[kind] = ruin[kind].filter(asset => asset.id !== item.id);
        claimant[kind].push(item);
        this.getCell(item.x, item.y).ownerSettlementId = claimant.id;
        ruin.farmPlots = ruin.fields.length; claimant.farmPlots = claimant.fields.length;
        this.log(`${claimant.name}的居民到達荒廢設施並投入木材修復接管。`, 'settlement', { action: 'asset-reclaimed', settlementId: claimant.id, assetId: item.id });
      }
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
  }
};
