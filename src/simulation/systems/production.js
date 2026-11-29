import { ACTIONS, CROPS, DEVELOPMENT, FOOD, HUSBANDRY, PRODUCTION, SOCIAL, SPECIES } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

const mean = (rows, key) => rows.length ? rows.reduce((sum, row) => sum + (row[key] || 0), 0) / rows.length : 0;
const score = (value, reference) => clamp(50 * value / Math.max(0.01, reference), 0, 100);
const fit = (parts) => Math.round(clamp(parts.reduce((sum, [value, weight]) => sum + clamp(value, 0, 100) * weight, 0), 0, 100));
const costs = materials => Object.entries(materials).reduce((sum, [kind, amount]) => sum + amount * (PRODUCTION.reference.materialLaborDays[kind] || 1), 0);

export const productionSystem = {
  foodReserveDays(place) {
    const residents = this.residents(place).length;
    if (!residents) return 0;
    const nutrition = this.withSettlement(place, () => this.storedNutrition());
    const recent = (place.economyHistory || []).slice(-PRODUCTION.historyMonths);
    const dailyNeed = Math.max(residents * DEVELOPMENT.expectedNutritionPerPerson / 30, mean(recent, 'eaten') / 30);
    return nutrition / Math.max(0.01, dailyNeed);
  },
  productionKnowledge(place, method) {
    const people = this.residents(place).filter(person => person.age >= SOCIAL.childWorkAgeMonths);
    if (!people.length) return 0;
    if (method === 'farming') return people.filter(person => this.knows(person, 'farming')).length / people.length * 100;
    if (method === 'husbandry') return people.filter(person => this.knows(person, 'husbandry') || person.animalObservations >= 2).length / people.length * 100;
    if (method === 'hunting') return people.filter(person => this.knows(person, 'tools')).length / people.length * 60 + 30;
    return 55;
  },
  productionProfiles(place) {
    const recent = (place.economyHistory || []).slice(-PRODUCTION.historyMonths);
    const residents = this.residents(place);
    const known = this.nearbyCells(place, DEVELOPMENT.fieldSiteRadius, cell => distance(cell, place) <= 4 || residents.some(person => person.exploration?.[`${cell.x},${cell.y}`]));
    const cells = known.length ? known : this.nearbyCells(place, 4);
    const cultivable = cells.filter(cell => ['grass', 'valley'].includes(cell.terrain) && !cell.tree && !cell.barrier && (!cell.ownerSettlementId || cell.ownerSettlementId === place.id));
    const pasture = cells.filter(cell => ['grass', 'valley'].includes(cell.terrain) && !cell.hazard && (!cell.ownerSettlementId || cell.ownerSettlementId === place.id));
    const prey = this.animals.filter(animal => ['deer', 'boar'].includes(animal.species) && animal.health > 0 && animal.enclosureId == null && distance(animal, place) <= HUSBANDRY.nearbyPreyRadius);
    const herd = this.animals.filter(animal => animal.health > 0 && place.enclosures.some(pen => pen.id === animal.enclosureId));
    const pairs = place.enclosures.reduce((sum, pen) => {
      const animals = herd.filter(animal => animal.enclosureId === pen.id);
      return sum + ['deer', 'boar'].reduce((n, species) => n + Number(animals.some(a => a.species === species && a.sex === 'f' && a.age >= SPECIES[species].maturity) && animals.some(a => a.species === species && a.sex === 'm' && a.age >= SPECIES[species].maturity)), 0);
    }, 0);
    const futureHerd = herd.reduce((sum, animal) => sum + (animal.pregnant > 0 ? 1 : animal.age < SPECIES[animal.species].maturity ? 0.5 : 0), 0);
    const forage = place.enclosures.reduce((sum, pen) => sum + this.penCells(pen).reduce((amount, cell) => amount + Math.max(0, cell.plants), 0), 0);
    const grain = place.storage.filter(batch => batch.type === 'grain').reduce((sum, batch) => sum + batch.amount * batch.quality / 100, 0);
    const feedDemand = herd.reduce((sum, animal) => sum + SPECIES[animal.species].food, 0);
    const feedSupply = forage * 0.25 + grain * FOOD.grain.nutrition;
    const feedCoverage = feedDemand ? feedSupply / feedDemand : 1;
    const fertility = cultivable.length ? cultivable.reduce((sum, cell) => sum + cell.fertility, 0) / cultivable.length * 100 : 0;
    const moisture = cultivable.length ? cultivable.reduce((sum, cell) => sum + cell.moisture, 0) / cultivable.length : 0;
    const security = cells.length ? cells.reduce((sum, cell) => sum + cell.security, 0) / cells.length : 0;
    const climate = this.weather === 'drought' || this.weather === 'cold' ? 40 : 75;
    const accessibility = cells.length ? Math.max(20, 100 - cells.reduce((sum, cell) => sum + distance(cell, place), 0) / cells.length * 7) : 20;
    const wildPlants = cells.reduce((sum, cell) => sum + cell.berries, 0);
    const fitScores = {
      gathering: fit([[score(wildPlants, residents.length * 8 + 8), .45], [fertility, .25], [accessibility, .20], [security, .10]]),
      hunting: fit([[score(prey.length, Math.max(2, residents.length / 3)), .50], [accessibility, .20], [score(prey.filter(a => a.age < SPECIES[a.species].maturity).length + 1, 3), .15], [security, .15]]),
      farming: fit([[fertility, .40], [climate, .20], [moisture, .15], [score(cultivable.length, 8), .15], [accessibility, .10]]),
      husbandry: fit([[score(forage + pasture.reduce((sum, cell) => sum + cell.plants, 0) * .15, 120), .35], [score(prey.length + herd.length, 6), .20], [score(pasture.length, 12), .20], [climate, .10], [security, .10], [accessibility, .05]])
    };
    const gross = { gathering: mean(recent, 'gather'), hunting: mean(recent, 'hunt'), farming: mean(recent, 'harvest'), husbandry: mean(recent, 'livestock') };
    const labor = { gathering: mean(recent, 'gatherLabor'), hunting: mean(recent, 'huntLabor'), farming: mean(recent, 'farmLabor'), husbandry: mean(recent, 'husbandryLabor') };
    const totalGross = Object.values(gross).reduce((sum, amount) => sum + amount, 0);
    const waste = mean(recent, 'waste') * FOOD.berries.nutrition;
    const land = { gathering: Math.max(1, cells.filter(cell => cell.landUse === 'gathering').length), hunting: Math.max(1, cells.filter(cell => cell.landUse === 'hunting').length), farming: Math.max(1, place.fields.length), husbandry: Math.max(1, place.enclosures.reduce((sum, pen) => sum + (pen.cells?.length || 9), 0)) };
    const pastureNeeded = prey.length >= HUSBANDRY.minimumLocalPrey && (!place.enclosures.length || place.enclosures.every(pen => !this.penHasRoom(pen)));
    const candidateSite = pastureNeeded ? this.withSettlement(place, () => this.findPenSite(null, true)) : null;
    const assetValue = place.enclosures.length * costs(HUSBANDRY.pen.materials) * .5 + herd.reduce((sum, animal) => sum + (HUSBANDRY.slaughterYield[animal.species] || 0) * FOOD.meat.nutrition * .25 * Math.max(.2, animal.health / 100), 0);
    const sources = ['gathering', 'hunting', 'farming', 'husbandry'];
    const dominant = sources.find(method => totalGross && gross[method] / totalGross > PRODUCTION.dominantFoodSourceRatio);
    const profiles = {};
    for (const method of sources) {
      const foodInput = method === 'farming' ? mean(recent, 'farmFoodInput') : method === 'husbandry' ? mean(recent, 'husbandryFoodInput') : 0;
      const losses = totalGross ? waste * gross[method] / totalGross : 0;
      const historical = recent.map(row => row[method === 'farming' ? 'harvest' : method === 'husbandry' ? 'livestock' : method === 'hunting' ? 'hunt' : 'gather'] || 0);
      const variance = historical.length ? historical.reduce((sum, value) => sum + (value - gross[method]) ** 2, 0) / historical.length : 0;
      const potential = method === 'farming' ? Math.max(gross[method], place.fields.length * DEVELOPMENT.minimumFieldNutritionPerMonth * .6, cultivable.length && DEVELOPMENT.expectedFieldNutritionPerMonth * .5) : method === 'husbandry' ? Math.max(gross[method], pairs * 18 + futureHerd * 5) : method === 'hunting' ? Math.max(gross[method], prey.length * 2) : Math.max(gross[method], Math.min(wildPlants * .15, residents.length * 4));
      const baseExpected = recent.length >= 6 && labor[method] > 0 && method !== 'husbandry' ? method === 'farming' ? Math.max(gross[method], potential * 0.5) : gross[method] * 0.85 + potential * 0.15 : potential;
      const startup = method === 'farming' && !place.fields.length ? costs({ wood: CROPS.plotWoodCost, seeds: CROPS.plotSeedCost }) + DEVELOPMENT.farmWorkDays : method === 'husbandry' && !place.enclosures.length ? costs(HUSBANDRY.pen.materials) + HUSBANDRY.pen.work : 0;
      const maintenance = method === 'husbandry' ? place.enclosures.length * HUSBANDRY.pen.wear * .2 : method === 'farming' ? place.fields.length * .1 : 0;
      const monthlyNet = baseExpected - foodInput - losses;
      const longTerm = monthlyNet * PRODUCTION.forecastMonths - (startup + maintenance * PRODUCTION.forecastMonths) * PRODUCTION.reference.laborNutrition + (method === 'husbandry' ? assetValue : method === 'farming' ? place.fields.length * 8 : 0);
      const expectedLabor = Math.max(1, labor[method], method === 'husbandry' ? herd.length * .25 + startup / PRODUCTION.forecastMonths : method === 'farming' ? place.fields.length * .7 + startup / PRODUCTION.forecastMonths : 1);
      const knowledge = this.productionKnowledge(place, method);
      const stability = method === 'farming' ? clamp(75 - (place.fields.length ? place.fields.reduce((sum, field) => sum + (field.damage || 0), 0) / place.fields.length * 50 : 15) - (this.weather === 'drought' ? 20 : 0) - (!gross[method] && recent.length >= 6 ? 20 : 0), 10, 95) : clamp(70 - Math.sqrt(variance) * 2 - (method === 'husbandry' && feedCoverage < 1 ? 20 : 0) - (method === 'husbandry' && herd.length && !pairs ? 15 : 0), 10, 95);
      const learning = !gross[method] && fitScores[method] >= 40 && knowledge >= 15 ? 65 : gross[method] ? 25 : 10;
      const components = { longTermReturn: score(longTerm / PRODUCTION.forecastMonths, PRODUCTION.reference.monthlyNutrition), environmentFit: fitScores[method], productionStability: stability, laborEfficiency: score(monthlyNet / expectedLabor, PRODUCTION.reference.laborNutrition), landEfficiency: score(monthlyNet / land[method], PRODUCTION.reference.landNutrition), knowledgeExperience: knowledge, diversificationValue: dominant && dominant !== method && fitScores[method] >= 40 ? 75 : 35, learningValue: learning };
      const utility = Object.entries(PRODUCTION.utilityWeights).reduce((sum, [key, weight]) => sum + components[key] * weight, 0);
      profiles[method] = { method, grossOutput: gross[method], netOutput: gross[method] - foodInput - losses, laborDays: labor[method], landUsed: land[method], materialCost: method === 'farming' && !place.fields.length ? { wood: CROPS.plotWoodCost, seeds: CROPS.plotSeedCost } : method === 'husbandry' && !place.enclosures.length ? { ...HUSBANDRY.pen.materials } : {}, foodInput, losses, startupCost: startup, maintenanceCost: maintenance, timeToFirstOutput: method === 'husbandry' ? Math.max(1, Math.min(...herd.map(a => SPECIES[a.species].gestation), 8)) : method === 'farming' ? CROPS.growthMonths : 1, expectedOutput: baseExpected, assetValue: method === 'husbandry' ? assetValue : method === 'farming' ? place.fields.length * 8 : 0, environmentalSuitability: fitScores[method], knowledgeLevel: knowledge, experienceLevel: clamp(gross[method] * 2, 0, 100), stability, risk: 100 - stability, confidence: clamp(recent.length * 7 + (gross[method] ? 15 : 0), 10, 100), preference: place.production?.preferences?.[method] ?? PRODUCTION.initialPreference, availableExpansion: method === 'farming' ? cultivable.length : method === 'husbandry' ? pasture.length : cells.length, feedCoverage: method === 'husbandry' ? feedCoverage : null, components, utility: Number(utility.toFixed(1)) };
    }
    return { profiles, candidateSite, herd, prey, cultivable, pasture };
  },
  evaluateProduction(place) {
    const data = this.productionProfiles(place), profiles = data.profiles;
    const previous = place.production || {};
    const preferences = {};
    for (const [method, profile] of Object.entries(profiles)) preferences[method] = Number(((previous.preferences?.[method] ?? PRODUCTION.initialPreference) * (1 - PRODUCTION.preferenceLearningRate) + profile.utility * PRODUCTION.preferenceLearningRate).toFixed(1));
    const reserveDays = this.foodReserveDays(place);
    const options = [];
    const add = (id, method, materials, laborDays, landNeeded, completionMonths, knowledge, condition, reason) => {
      const profile = profiles[method];
      const missing = Object.entries(materials).filter(([kind, amount]) => (place[kind] || 0) < amount).map(([kind]) => kind);
      const feasible = !!condition && !missing.length;
      const bonus = clamp((preferences[method] - 50) / 5, -PRODUCTION.preferenceMaxUtilityBonus, PRODUCTION.preferenceMaxUtilityBonus);
      options.push({ id, method, expectedBenefit: Math.round(profile.expectedOutput * PRODUCTION.forecastMonths), materialCost: materials, laborDays, landNeeded, completionMonths, prerequisite: knowledge, feasible, rejectionReason: feasible ? null : !condition ? reason : `材料不足：${missing.join('、')}`, utility: Number((profile.utility + bonus).toFixed(1)) });
    };
    const farmers = this.residents(place).filter(person => this.knows(person, 'farming'));
    const handlers = this.residents(place).filter(person => person.animalObservations >= 2 || this.knows(person, 'husbandry'));
    add('new-farm', 'farming', { wood: CROPS.plotWoodCost, seeds: CROPS.plotSeedCost }, DEVELOPMENT.farmWorkDays, 1, CROPS.growthMonths, 'farming', farmers.length && data.cultivable.length, '缺乏耕作知識或可用土地');
    add('maintain-farm', 'farming', {}, Math.max(1, place.fields.length), 0, 1, 'farming', farmers.length && place.fields.length, '尚無農田或耕作者');
    add('farm-labor', 'farming', {}, 1, 0, 1, 'farming', farmers.length && place.fields.length, '缺乏耕作知識或農田');
    add('new-pasture', 'husbandry', HUSBANDRY.pen.materials, HUSBANDRY.pen.work, 9, Math.max(1, SPECIES.deer.gestation), 'animal-observation', handlers.length && data.candidateSite && data.prey.length >= HUSBANDRY.minimumLocalPrey && reserveDays >= PRODUCTION.foodReserveDays.unstable, '缺乏可用草地、動物觀察、野生配對或糧食儲備');
    add('expand-pasture', 'husbandry', { wood: 2, thatch: 1 }, 6, 1, 1, 'animal-observation', handlers.length && place.enclosures.some(pen => this.penLoad(pen) / this.penCapacity(pen) >= PRODUCTION.husbandry.expansionWarningRatio && this.penExpansionSiteFor(place, pen)), '現有牧場無需擴建或沒有可用鄰地');
    add('restock-herd', 'husbandry', {}, 4, 0, SPECIES.deer.gestation, 'animal-observation', handlers.length && place.enclosures.some(pen => this.penHasRoom(pen)) && data.prey.length, '無空位、動物來源或照護者');
    add('secure-feed', 'husbandry', {}, 3, 0, 1, 'farming', place.enclosures.length && (place.fields.length || data.pasture.length), '缺乏農田或可擴張草地');
    add('maintain-herd', 'husbandry', {}, Math.max(1, data.herd.length), 0, 1, 'animal-observation', handlers.length && data.herd.length, '尚無圈養族群或照護者');
    add('new-gathering-area', 'gathering', {}, 2, 1, 1, null, data.pasture.some(cell => cell.berries > 0), '附近已知區域沒有可採食物');
    add('more-hunting', 'hunting', {}, 2, Math.max(1, data.prey.length), 1, null, data.prey.length, '沒有可獵捕動物');
    add('repair-production', place.fields.length ? 'farming' : 'husbandry', { wood: 2 }, 3, 0, 1, null, place.fields.some(field => field.damage > .2) || place.enclosures.some(pen => pen.health < HUSBANDRY.pen.health * .6), '沒有受損的生產設施');
    options.sort((a, b) => b.utility - a.utility);
    const best = options.find(option => option.feasible) || null;
    let strategy = previous.strategy || best?.method || 'gathering';
    const current = profiles[strategy]?.utility ?? 50;
    const challenger = best && best.method !== strategy && best.utility >= current + PRODUCTION.strategySwitchMargin ? best.method : null;
    const streak = challenger && challenger === previous.challenger ? (previous.switchStreak || 0) + 1 : challenger ? 1 : 0;
    if (streak >= PRODUCTION.strategySwitchDurationMonths) strategy = challenger;
    place.production = { profiles, candidates: options, preferences, strategy, challenger: streak >= PRODUCTION.strategySwitchDurationMonths ? null : challenger, switchStreak: streak >= PRODUCTION.strategySwitchDurationMonths ? 0 : streak, reserveDays: Number(reserveDays.toFixed(1)), foodState: reserveDays < PRODUCTION.foodReserveDays.emergency ? 'emergency' : reserveDays < PRODUCTION.foodReserveDays.unstable ? 'unstable' : reserveDays < PRODUCTION.foodReserveDays.stable ? 'stable' : 'investable', experimentCredit: previous.experimentCredit || 0, month: this.month };
    return place.production;
  },
  penExpansionSiteFor(place, pen) { return this.withSettlement(place, () => this.penExpansionSite(pen)); }
};
