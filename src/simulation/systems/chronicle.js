import { WORLD, SPECIES, WEATHER, CLIMATE, BUILDINGS, DAY, KNOWLEDGE, PERFORMANCE } from '../../../rules/index.js';

export const chronicleSystem = {
  log(message, type = 'normal', detail = {}) {
    this.logs.unshift({ month: this.month, day: this.day + 1, phase: this.phase, message, type, ...detail });
  },

  compactChronicle() {
    const rule = PERFORMANCE.history;
    if (this.logs.length <= rule.detailedEventLimit) return;
    const keep = [], archived = [];
    for (const event of this.logs) (event.month >= this.month - rule.detailedEventMonths && keep.length < rule.detailedEventLimit ? keep : archived).push(event);
    this.logs = keep;
    for (const event of archived) {
      const major = ['origin', 'disaster', 'collapse', 'settlement'].includes(event.type) || ['settlement-founded', 'settlement-annexed', 'settlement-abandoned', 'expedition-start', 'defense-complete'].includes(event.action) || event.type === 'discovery' && event.outcome === 'success';
      if (major) this.majorEvents.push(event);
      else {
        const key = `${Math.floor(event.month / WORLD.monthsPerYear) + 1}:${event.type}:${event.action || 'other'}`;
        this.eventSummaries[key] = (this.eventSummaries[key] || 0) + 1;
      }
    }
  },

  downsampleHistory() {
    const rule = PERFORMANCE.history;
    const flows = ['peopleBorn', 'peopleDied', 'meals', 'nutritionEaten', 'lostFood'];
    const merge = (list, record, key) => {
      let bucket = list.at(-1);
      if (!bucket || bucket[key] !== record[key]) { bucket = { [key]: record[key], samples: 0 }; list.push(bucket); }
      bucket.samples++;
      for (const flow of flows) bucket[flow] = (bucket[flow] || 0) + (record[flow] || 0);
      for (const value of ['people', 'food', 'houses', 'farmPlots']) { bucket[value] = record[value]; bucket[`${value}Min`] = Math.min(bucket[`${value}Min`] ?? record[value], record[value]); bucket[`${value}Max`] = Math.max(bucket[`${value}Max`] ?? record[value], record[value]); }
    };
    while (this.monthlyRecords.length > rule.monthlyHistoryMonths) merge(this.annualRecords, this.monthlyRecords.shift(), 'year');
    while (this.annualRecords.length > rule.annualHistoryYears) {
      const oldest = this.annualRecords.shift();
      merge(this.decadeRecords, { ...oldest, decade: Math.floor((oldest.year - 1) / rule.olderHistoryBucketYears) * rule.olderHistoryBucketYears + 1 }, 'decade');
    }
  },

  population(species) { return species === 'human' ? this.people.length : this.animals.filter(a => a.species === species).length; },

  record() {
    this.history.push({ month: this.month, human: this.people.length, deer: this.population('deer'), boar: this.population('boar'), wolf: this.population('wolf'), dinosaur: this.population('dinosaur'), plants: Math.round(this.landCells().reduce((sum, c) => sum + c.plants, 0)) });
    this.history.length = Math.min(WORLD.historyLimit, this.history.length);
  },

  recordMonth() {
    const state = this.summary();
    this.monthlyRecords.push({ month: this.month, year: state.year, season: state.season, weather: this.weather, temperature: state.temperature, people: state.people, sheltered: state.sheltered, homeless: state.homeless, outsideNights: state.outsideNights, animals: state.animals, averageHealth: state.humanHealth, averageHunger: state.humanHunger, food: state.food, foodCapacity: state.foodCapacity, foodByType: state.foodByType, foodFreshness: state.foodFreshness, nutrition: state.nutrition, houses: state.houses, housingCapacity: state.housingCapacity, construction: state.construction, farmPlots: state.farmPlots, knowledgeHolders: state.knowledgeHolders, households: state.households, couples: state.couples, pregnancies: state.pregnancies, availableBeds: state.availableBeds, socialContacts: state.socialContacts, relocations: state.relocations, soil: state.soil, births: state.births, deaths: state.deaths, peopleBorn: this.peopleBornThisMonth, peopleDied: this.peopleDiedThisMonth, animalBirths: { ...this.animalBirthsThisMonth }, animalDeaths: { ...this.animalDeathsThisMonth }, meals: this.mealsThisMonth, nutritionEaten: Math.round(this.nutritionEatenThisMonth), lostFood: Number(this.foodWasteThisMonth.toFixed(2)) });
    Object.assign(this.monthlyRecords.at(-1), { enclosures: state.enclosures, penConstruction: state.penConstruction, captiveAnimals: state.captiveAnimals, feedUsed: state.feedUsed });
    this.monthlyRecords.at(-1).settlements = this.settlements.map(place => ({ id: place.id, name: place.name, stage: place.stage, parentId: place.parentId, people: this.residents(place).length, food: Number(place.storage.reduce((sum, batch) => sum + batch.amount, 0).toFixed(1)), fields: place.fields.length, pens: place.enclosures.length, harvestNutrition: Math.round(place.harvestNutritionThisMonth || 0), livestockNutrition: Math.round(place.livestockNutritionThisMonth || 0), eatenNutrition: Math.round(place.eatenNutritionThisMonth || 0), goal: place.development?.goal || null }));
    this.downsampleHistory();
    this.compactChronicle();
  },

  exportChronicle() {
    return { seed: this.seed, generatedMonth: this.month, events: [...this.legacyLogs, ...this.majorEvents, ...this.logs].sort((a, b) => a.month - b.month || a.day - b.day), eventSummaries: { ...this.eventSummaries }, months: [...this.monthlyRecords], years: [...this.annualRecords], decades: [...this.decadeRecords] };
  },

  summary() {
    const average = (list, key) => list.length ? Math.round(list.reduce((sum, item) => sum + item[key], 0) / list.length) : 0;
    const land = this.landCells();
    const state = { year: this.year, season: this.season, month: this.month, day: this.day + 1, phase: this.phase, weather: WEATHER[this.weather], temperature: WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season] - (this.phase === 'night' ? DAY.nightTemperatureDrop : 0), people: this.people.length, humanHealth: average(this.people, 'health'), humanHunger: average(this.people, 'hunger'), sheltered: this.people.filter(person => person.sheltered).length, homeless: this.people.filter(person => !person.homeId).length, outsideNights: this.people.reduce((sum, person) => sum + person.outsideNights, 0), animals: Object.fromEntries(Object.keys(SPECIES).map(key => [key, this.population(key)])), plants: Math.round(land.reduce((sum, c) => sum + c.plants, 0)), berries: Math.round(land.reduce((sum, c) => sum + c.berries, 0)), trees: land.filter(c => c.tree).length, fertility: Math.round(land.reduce((sum, c) => sum + c.fertility, 0) / land.length * 100), food: Number(this.totalFood().toFixed(1)), foodCapacity: this.storageCapacity(), foodByType: Object.fromEntries(Object.entries(this.foodByType()).map(([type, amount]) => [type, Number(amount.toFixed(1))])), foodFreshness: this.foodFreshness(), nutrition: Math.round(this.storedNutrition()), houses: this.village.houses.length, houseTypes: Object.fromEntries(Object.keys(BUILDINGS).map(type => [type, this.village.houses.filter(house => house.type === type).length])), housingCapacity: this.housingCapacity(), construction: this.village.construction.length, wood: this.village.wood, stone: this.village.stone, thatch: Math.round(this.village.thatch), seeds: this.village.seeds, farmPlots: this.village.farmPlots, knowledgeHolders: Object.fromEntries(Object.keys(KNOWLEDGE).map(kind => [kind, this.people.filter(person => this.knows(person, kind)).length])), soil: Math.round(this.village.soil), births: this.births, deaths: this.deaths, extinct: [...this.extinct], technology: { ...this.technology } };
    const places = this.settlements || [this.village];
    const storage = places.flatMap(place => place.storage), houses = places.flatMap(place => place.houses), fields = places.flatMap(place => place.fields);
    state.food = Number(storage.reduce((sum, batch) => sum + batch.amount, 0).toFixed(1));
    state.foodCapacity = places.reduce((sum, place) => sum + place.houses.reduce((n, house) => n + BUILDINGS[house.type].storage, 0) + (place.camp ? 10 : 0), 0);
    state.foodByType = Object.fromEntries(Object.keys(state.foodByType).map(type => [type, Number(storage.filter(batch => batch.type === type).reduce((sum, batch) => sum + batch.amount, 0).toFixed(1))]));
    state.foodFreshness = Object.fromEntries(Object.keys(state.foodByType).map(type => { const batches = storage.filter(batch => batch.type === type); const total = batches.reduce((sum, batch) => sum + batch.amount, 0); return [type, total ? Math.round(batches.reduce((sum, batch) => sum + batch.amount * batch.quality, 0) / total) : 0]; }));
    state.nutrition = Math.round(places.reduce((sum, place) => sum + this.withSettlement(place, () => this.storedNutrition()), 0));
    state.houses = houses.length;
    state.houseTypes = Object.fromEntries(Object.keys(BUILDINGS).map(type => [type, houses.filter(house => house.type === type).length]));
    state.housingCapacity = houses.reduce((sum, house) => sum + BUILDINGS[house.type].residents, 0);
    state.construction = places.reduce((sum, place) => sum + place.construction.length, 0);
    state.wood = places.reduce((sum, place) => sum + place.wood, 0);
    state.stone = places.reduce((sum, place) => sum + place.stone, 0);
    state.thatch = Math.round(places.reduce((sum, place) => sum + place.thatch, 0));
    state.seeds = places.reduce((sum, place) => sum + place.seeds, 0);
    state.farmPlots = fields.length;
    state.soil = fields.length ? Math.round(fields.reduce((sum, field) => sum + field.soil, 0) / fields.length) : 85;
    return { ...state,
      households: this.households.length,
      couples: this.people.filter(person => person.partnerId != null).length / 2,
      pregnancies: this.people.filter(person => person.pregnant > 0).length,
      availableBeds: state.housingCapacity - this.people.filter(person => person.homeId != null).length - places.reduce((sum, place) => sum + place.reservations.length, 0),
      socialContacts: Object.values(this.relationships).reduce((sum, relation) => sum + relation.contacts, 0) / 2,
      relocations: this.logs.filter(event => event.action === 'relocate-complete').length,
      enclosures: places.reduce((sum, place) => sum + place.enclosures.length, 0),
      penConstruction: places.reduce((sum, place) => sum + place.penConstruction.length, 0),
      captiveAnimals: this.animals.filter(animal => animal.enclosureId != null).length,
      feedUsed: Number(this.feedUsedThisMonth.toFixed(2))
    };
  }
};
