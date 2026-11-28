import { WORLD, VILLAGE, SPECIES, WEATHER, CLIMATE, STORAGE, DAY } from '../../rules/index.js';
import { distance } from './math.js';
import { geographySystem } from './systems/geography.js';
import { storageSystem } from './systems/storage.js';
import { settlementSystem } from './systems/settlement.js';
import { environmentSystem } from './systems/environment.js';
import { peopleSystem } from './systems/people.js';
import { ecologySystem } from './systems/ecology.js';
import { workSystem } from './systems/work.js';
import { chronicleSystem } from './systems/chronicle.js';
import { knowledgeSystem } from './systems/knowledge.js';
import { agricultureSystem } from './systems/agriculture.js';
import { socialSystem } from './systems/social.js';
import { husbandrySystem } from './systems/husbandry.js';

export const WIDTH = WORLD.width;
export const HEIGHT = WORLD.height;
export { SPECIES };

export class World {
  constructor(seed = Date.now()) {
    this.seed = seed >>> 0;
    this.randomState = this.seed || 1;
    this.month = 0;
    this.day = 0;
    this.phase = 'day';
    this.id = 0;
    this.weather = 'clear';
    this.forcedWeather = null;
    this.forcedMonths = 0;
    this.people = [];
    this.relationships = {};
    this.households = [];
    this.peopleArchive = [];
    this.animals = [];
    this.feedUsedThisMonth = 0;
    this.logs = [];
    this.history = [];
    this.monthlyRecords = [];
    this.foodWasteThisMonth = 0;
    this.mealsThisMonth = 0;
    this.nutritionEatenThisMonth = 0;
    this.peopleBornThisMonth = 0;
    this.peopleDiedThisMonth = 0;
    this.animalBirthsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.lastShortageLog = -100;
    this.births = 0;
    this.deaths = 0;
    this.farmWorkersThisMonth = 0;
    this.huntWorkersThisMonth = 0;
    this.extinct = new Set();
    this.technology = { fire: false, tools: false, farming: false, husbandry: false };
    this.cells = Array.from({ length: HEIGHT }, (_, y) => Array.from({ length: WIDTH }, (_, x) => this.makeCell(x, y)));
    this.seedLife();
    this.log('第一批人來到島上。森林與草地已有野生動物。', 'origin');
    this.record();
    this.recordMonth();
  }

  rand() {
    this.randomState = (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }

  seedLife() {
    const center = this.randomLand(c => c.terrain === 'grass' && distance(c, { x: WIDTH / 2, y: HEIGHT / 2 }) < 8) || this.randomLand();
    center.settlement = 1;
    this.village = { x: center.x, y: center.y, storage: [], houses: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], wood: VILLAGE.initialWood, stone: VILLAGE.initialStone, thatch: 12, seeds: VILLAGE.initialSeeds, farmPlots: 0, soil: 85 };
    for (let i = 0; i < VILLAGE.initialShelters; i++) {
      const site = this.findHouseSite();
      this.village.houses.push(this.makeHouse('thatch', site));
      site.tree = null;
    }
    this.storeFood('berries', STORAGE.initialBerries);
    this.storeFood('meat', STORAGE.initialMeat);
    for (let i = 0; i < WORLD.initialPeople; i++) {
      const spot = this.nearestLand(center.x + Math.floor(this.rand() * 7) - 3, center.y + Math.floor(this.rand() * 7) - 3);
      this.people.push(this.makePerson(spot.x, spot.y, (WORLD.initialHumanAgeYearsMin + Math.floor(this.rand() * WORLD.initialHumanAgeYearsRandom)) * WORLD.monthsPerYear, i % 2 ? 'f' : 'm'));
    }
    this.assignInitialHomes();
    for (const person of this.people) person.knownPeople = this.people.filter(other => other.id !== person.id).map(other => other.id);
    for (const [species, config] of Object.entries(SPECIES)) {
      let anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
      for (let i = 0; i < config.initial; i++) {
        if (i && i % (species === 'wolf' ? WORLD.wolfPackSize : WORLD.animalHabitatGroupSize) === 0) anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
        const spot = this.nearestLand(anchor.x + Math.floor(this.rand() * 5) - 2, anchor.y + Math.floor(this.rand() * 5) - 2);
        this.animals.push(this.makeAnimal(species, spot.x, spot.y, config.maturity + Math.floor(this.rand() * WORLD.initialAnimalAgeMonthsRandom), i % 2 ? 'f' : 'm'));
      }
    }
  }

  get year() { return Math.floor(this.month / WORLD.monthsPerYear) + 1; }

  get season() { return ['春', '夏', '秋', '冬'][Math.floor((this.month % WORLD.monthsPerYear) / (WORLD.monthsPerYear / 4))]; }

  stepDay() {
    if (this.phase === 'day') { this.advanceDay(); this.advanceSocialDay(); this.phase = 'night'; }
    else {
      this.advanceNight(); this.day++;
      this.phase = 'day';
      this.finishConstruction();
      this.finishPenConstruction();
      if (this.day >= DAY.daysPerMonth) { this.day = 0; this.advanceMonth(); }
    }
    return this;
  }

  step() {
    for (let i = 0; i < DAY.daysPerMonth * 2; i++) this.stepDay();
    return this;
  }

  advanceMonth() {
    this.month++;
    this.foodWasteThisMonth = 0;
    this.mealsThisMonth = 0;
    this.nutritionEatenThisMonth = 0;
    this.peopleBornThisMonth = 0;
    this.peopleDiedThisMonth = 0;
    this.animalBirthsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    const oldWeather = this.weather;
    this.chooseWeather();
    if (oldWeather !== this.weather && ['storm', 'drought', 'cold'].includes(this.weather)) this.log(`天氣轉為${WEATHER[this.weather].name}，生態環境開始改變。`, 'weather');
    this.updateLand();
    if (this.weather === 'storm' && this.rand() < CLIMATE.lightningChanceDuringStorm) this.lightningFire();
    this.updateCrops();
    this.updateHouses();
    this.updatePens();
    this.updateStorage();
    this.updateAnimals();
    this.farmWorkersThisMonth = 0;
    this.huntWorkersThisMonth = 0;
    this.updatePeople();
    this.shareKnowledge();
    this.refreshTechnology();
    this.spreadDisease();
    this.updateVillage();
    if (this.foodWasteThisMonth >= 0.5) this.log(`${this.foodWasteThisMonth.toFixed(1)} 單位食物因腐敗或倉庫不足而損失。`, 'food');
    if (this.people.length && this.storedNutrition() < this.people.length * STORAGE.shortageNutritionPerPerson && this.month - this.lastShortageLog >= STORAGE.lowFoodLogCooldownMonths) {
      this.log('村落糧食不足；村民會優先狩獵或耕作，飢餓將影響健康與繁衍。', 'food');
      this.lastShortageLog = this.month;
    }
    if (this.weather === 'storm' && this.rand() < CLIMATE.naturalFloodChanceDuringStorm) this.trigger('flood', this.randomLand(c => c.terrain === 'sand'));
    if (this.month % WORLD.historyInterval === 0) this.record();
    this.recordMonth();
    this.feedUsedThisMonth = 0;
    for (const person of this.people) person.outsideNights = 0;
    if (!this.people.length && !this.logs.some(l => l.type === 'collapse')) this.log('人類聚落消失。可以重置世界，或繼續觀察島上的生態。', 'collapse');
    return this;
  }
}

// The current model shares one state object; each system owns its methods and update phase.
for (const system of [geographySystem, storageSystem, settlementSystem, environmentSystem, peopleSystem, ecologySystem, workSystem, knowledgeSystem, agricultureSystem, socialSystem, husbandrySystem, chronicleSystem]) {
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(system))) {
    if (Object.hasOwn(World.prototype, name)) throw new Error(`Duplicate world method: ${name}`);
    Object.defineProperty(World.prototype, name, descriptor);
  }
}
