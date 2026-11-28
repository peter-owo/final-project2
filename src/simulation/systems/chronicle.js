import { WORLD, SPECIES, WEATHER, CLIMATE, BUILDINGS, DAY, KNOWLEDGE } from '../../../rules/index.js';

export const chronicleSystem = {
  log(message, type = 'normal', detail = {}) {
    this.logs.unshift({ month: this.month, day: this.day + 1, phase: this.phase, message, type, ...detail });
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
  },

  exportChronicle() {
    return { seed: this.seed, generatedMonth: this.month, events: [...this.logs].reverse(), months: [...this.monthlyRecords] };
  },

  summary() {
    const average = (list, key) => list.length ? Math.round(list.reduce((sum, item) => sum + item[key], 0) / list.length) : 0;
    const land = this.landCells();
    const state = { year: this.year, season: this.season, month: this.month, day: this.day + 1, phase: this.phase, weather: WEATHER[this.weather], temperature: WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season] - (this.phase === 'night' ? DAY.nightTemperatureDrop : 0), people: this.people.length, humanHealth: average(this.people, 'health'), humanHunger: average(this.people, 'hunger'), sheltered: this.people.filter(person => person.sheltered).length, homeless: this.people.filter(person => !person.homeId).length, outsideNights: this.people.reduce((sum, person) => sum + person.outsideNights, 0), animals: Object.fromEntries(Object.keys(SPECIES).map(key => [key, this.population(key)])), plants: Math.round(land.reduce((sum, c) => sum + c.plants, 0)), berries: Math.round(land.reduce((sum, c) => sum + c.berries, 0)), trees: land.filter(c => c.tree).length, fertility: Math.round(land.reduce((sum, c) => sum + c.fertility, 0) / land.length * 100), food: Number(this.totalFood().toFixed(1)), foodCapacity: this.storageCapacity(), foodByType: Object.fromEntries(Object.entries(this.foodByType()).map(([type, amount]) => [type, Number(amount.toFixed(1))])), foodFreshness: this.foodFreshness(), nutrition: Math.round(this.storedNutrition()), houses: this.village.houses.length, houseTypes: Object.fromEntries(Object.keys(BUILDINGS).map(type => [type, this.village.houses.filter(house => house.type === type).length])), housingCapacity: this.housingCapacity(), construction: this.village.construction.length, wood: this.village.wood, stone: this.village.stone, thatch: Math.round(this.village.thatch), seeds: this.village.seeds, farmPlots: this.village.farmPlots, knowledgeHolders: Object.fromEntries(Object.keys(KNOWLEDGE).map(kind => [kind, this.people.filter(person => this.knows(person, kind)).length])), soil: Math.round(this.village.soil), births: this.births, deaths: this.deaths, extinct: [...this.extinct], technology: { ...this.technology } };
    return { ...state,
      households: this.households.length,
      couples: this.people.filter(person => person.partnerId != null).length / 2,
      pregnancies: this.people.filter(person => person.pregnant > 0).length,
      availableBeds: this.housingCapacity() - this.people.filter(person => person.homeId != null).length - this.village.reservations.length,
      socialContacts: Object.values(this.relationships).reduce((sum, relation) => sum + relation.contacts, 0) / 2,
      relocations: this.logs.filter(event => event.action === 'relocate-complete').length,
      enclosures: this.village.enclosures.length,
      penConstruction: this.village.penConstruction.length,
      captiveAnimals: this.animals.filter(animal => animal.enclosureId != null).length,
      feedUsed: Number(this.feedUsedThisMonth.toFixed(2))
    };
  }
};
