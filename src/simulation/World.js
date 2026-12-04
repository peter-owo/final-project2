import { WORLD, VILLAGE, SPECIES, WEATHER, CLIMATE, STORAGE, DAY } from '../../rules/index.js';
import { distance } from './math.js';
import { geographySystem } from './systems/geography.js';
import { hydrologySystem } from './systems/hydrology.js';
import { vegetationSystem } from './systems/vegetation.js';
import { biologySystem } from './systems/biology.js';
import { fireSystem } from './systems/fire.js';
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
import { defenseSystem } from './systems/defense.js';
import { frontierSystem } from './systems/frontier.js';
import { developmentSystem } from './systems/development.js';
import { landSystem } from './systems/land.js';
import { productionSystem } from './systems/production.js';
import { spatialSystem } from './systems/spatial.js';
import { performanceSystem } from './systems/performance.js';
import { civilizationSystem } from './systems/civilization.js';

export const WIDTH = WORLD.width;
export const HEIGHT = WORLD.height;
export { SPECIES };

export class World {
  constructor(seed = Date.now(), size = {}) {
    this.width = size.width ?? WORLD.width;
    this.height = size.height ?? WORLD.height;
    this.preset = size.preset ?? 'island';
    if (!['island', 'archipelago', 'continent', 'forest', 'grassland', 'dry', 'cold', 'rich', 'scarce', 'random'].includes(this.preset)) throw new Error('Unknown world preset');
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
    this.expeditions = [];
    this.supportConvoys = [];
    this.polities = [];
    this.conflicts = [];
    this.populationEvents = [];
    this.territory = {};
    this.feedUsedThisMonth = 0;
    this.logs = [];
    this.majorEvents = [];
    this.legacyLogs = [];
    this.eventSummaries = {};
    this.history = [];
    this.monthlyRecords = [];
    this.annualRecords = [];
    this.decadeRecords = [];
    this.foodWasteThisMonth = 0;
    this.mealsThisMonth = 0;
    this.nutritionEatenThisMonth = 0;
    this.peopleBornThisMonth = 0;
    this.peopleDiedThisMonth = 0;
    this.animalBirthsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathCauses = {};
    this.lastShortageLog = -100;
    this.births = 0;
    this.deaths = 0;
    this.farmWorkersThisMonth = 0;
    this.huntWorkersThisMonth = 0;
    this.timberWorkersThisMonth = 0;
    this.extinct = new Set();
    this.technology = { fire: false, tools: false, farming: false, husbandry: false, defense: false };
    if (!Number.isInteger(this.width) || !Number.isInteger(this.height) || this.width < 32 || this.height < 24 || this.width > 384 || this.height > 288) throw new Error('World size must be within 32×24 and 384×288');
    this.cells = Array.from({ length: this.height }, (_, y) => Array.from({ length: this.width }, (_, x) => this.makeCell(x, y)));
    this.generateDrainage();
    this.initializeHydrology();
    this.initializeVegetation();
    this.seedLife();
    this.village.id = ++this.id;
    this.village.name = '初始聚落';
    this.village.color = '#f2c77f';
    this.village.camp = null;
    this.village.knowledgeSummary = {};
    this.village.parentId = null;
    this.village.stage = 'independent';
    this.settlements = [this.village];
    for (const person of this.people) person.settlementId = this.village.id;
    const polity = this.makePolity(this.village);
    this.polities.push(polity);
    this.village.polityId = polity.id;
    this.village.populationHistory = [];
    this.village.lastResidentIds = this.people.map(person => person.id);
    this.log('第一批人來到島上。森林與草地已有野生動物。', 'origin');
    this.record();
    this.recordMonth();
    this.village.foodInThisMonth = 0;
  }

  rand() {
    this.randomState = (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }

  settlementOf(person) { return this.settlements.find(place => place.id === person.settlementId) || this.settlements[0]; }
  residents(place) { return this.people.filter(person => person.settlementId === place.id); }
  withSettlement(place, work) { const before = this.village; this.village = place; try { return work(); } finally { this.village = before; } }
  allPens() { return this.settlements.flatMap(place => place.enclosures); }

  seedLife() {
    const center = this.randomLand(c => c.terrain === 'grass' && distance(c, { x: this.width / 2, y: this.height / 2 }) < 8) || this.randomLand();
    center.settlement = 1;
    this.village = { x: center.x, y: center.y, storage: [], houses: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [], economyHistory: [], development: { projects: [], goal: '維持生存', needs: {}, jobs: {}, farm: {} }, wood: VILLAGE.initialWood, stone: VILLAGE.initialStone, thatch: 12, seeds: VILLAGE.initialSeeds, farmPlots: 0, soil: 85 };
    for (let i = 0; i < VILLAGE.initialShelters; i++) {
      const site = this.findHouseSite();
      this.village.houses.push(this.makeHouse('thatch', site));
      site.tree = null;
    }
    this.storeFood('berries', STORAGE.initialBerries);
    this.storeFood('meat', STORAGE.initialMeat);
    const startingSites = this.nearbyCells(center, 4, cell => cell.x === center.x && cell.y === center.y || this.pathStep(center, cell));
    for (let i = 0; i < WORLD.initialPeople; i++) {
      const spot = startingSites[Math.floor(this.rand() * startingSites.length)] || center;
      this.people.push(this.makePerson(spot.x, spot.y, (WORLD.initialHumanAgeYearsMin + Math.floor(this.rand() * WORLD.initialHumanAgeYearsRandom)) * WORLD.monthsPerYear, i % 2 ? 'f' : 'm'));
    }
    this.assignInitialHomes();
    for (const person of this.people) person.knownPeople = this.people.filter(other => other.id !== person.id).map(other => other.id);
    for (const [species, config] of Object.entries(SPECIES)) {
      const initialCount = Math.round(config.initial * Math.min(3, Math.sqrt(this.width * this.height / (44 * 32))));
      let anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
      for (let i = 0; i < initialCount; i++) {
        if (i === 0 && (species === 'deer' || species === 'boar')) anchor = this.randomLand(c => (c.terrain === 'grass' || c.terrain === 'forest') && distance(c, center) < 9) || anchor;
        if (i && i % (species === 'wolf' ? WORLD.wolfPackSize : WORLD.animalHabitatGroupSize) === 0) anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
        const spot = this.nearestLand(anchor.x + Math.floor(this.rand() * 5) - 2, anchor.y + Math.floor(this.rand() * 5) - 2);
        this.animals.push(this.makeAnimal(species, spot.x, spot.y, config.maturity + Math.floor(this.rand() * WORLD.initialAnimalAgeMonthsRandom), i % 2 ? 'f' : 'm'));
      }
    }
  }

  get year() { return Math.floor(this.month / WORLD.monthsPerYear) + 1; }

  get season() { return ['春', '夏', '秋', '冬'][Math.floor((this.month % WORLD.monthsPerYear) / (WORLD.monthsPerYear / 4))]; }

  stepDay() {
    return this.profile('Simulation Tick', () => this.advanceTick());
  }

  advanceTick() {
    if (this.phase === 'day') { this.advanceDay(); this.advanceSocialDay(); this.advanceExpeditionsDay(); this.advanceSupportDay(); this.advanceConflictDay(); this.phase = 'night'; }
    else {
      this.advanceNight(); this.day++;
      this.updateHydrologyDay();
      this.updateFireDay();
      this.updateVegetationDay();
      this.updateBiologyDay();
      this.phase = 'day';
      for (const place of this.settlements) this.withSettlement(place, () => { this.finishConstruction(); this.finishPenConstruction(); this.finishDefenseProjects(); this.finishDevelopmentProjects(); });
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
    const oldWeather = this.weather;
    this.chooseWeather();
    if (oldWeather !== this.weather && ['storm', 'drought', 'cold'].includes(this.weather)) this.log(`天氣轉為${WEATHER[this.weather].name}，生態環境開始改變。`, 'weather');
    this.updateLand();
    if (this.weather === 'storm' && this.rand() < CLIMATE.lightningChanceDuringStorm) this.lightningFire();
    for (const place of this.settlements) this.withSettlement(place, () => { this.updateCrops(); this.updateHouses(); this.updatePens(); });
    this.updateDefenses();
    for (const place of this.settlements) this.withSettlement(place, () => this.updateStorage());
    this.profile('Animal Update', () => this.updateAnimals());
    this.profile('Settlement Planner', () => this.refreshDevelopmentPlans());
    this.profile('People Update', () => this.updatePeople());
    this.profile('Knowledge Update', () => this.shareKnowledge());
    this.refreshTechnology();
    this.spreadDisease();
    for (const place of this.settlements) this.withSettlement(place, () => this.updateVillage());
    this.recordLocalEconomy();
    this.profile('Territory Update', () => this.updateTerritory());
    this.planExpeditions();
    this.planSupportConvoys();
    this.profile('Civilization Update', () => this.advanceCivilization());
    if (this.foodWasteThisMonth >= 0.5) this.log(`${this.foodWasteThisMonth.toFixed(1)} 單位食物因腐敗或倉庫不足而損失。`, 'food');
    if (this.people.length && this.storedNutrition() < this.people.length * STORAGE.shortageNutritionPerPerson && this.month - this.lastShortageLog >= STORAGE.lowFoodLogCooldownMonths) {
      this.log('村落糧食不足；村民會優先狩獵或耕作，飢餓將影響健康與繁衍。', 'food');
      this.lastShortageLog = this.month;
    }
    if (this.weather === 'storm' && this.rand() < CLIMATE.naturalFloodChanceDuringStorm) this.trigger('flood', this.randomLand(c => c.terrain === 'sand'));
    if (this.month % WORLD.historyInterval === 0) this.record();
    this.profile('Chronicle Update', () => this.recordMonth());
    this.foodWasteThisMonth = 0;
    this.mealsThisMonth = 0;
    this.nutritionEatenThisMonth = 0;
    this.peopleBornThisMonth = 0;
    this.peopleDiedThisMonth = 0;
    for (const place of this.settlements) { place.gatherNutritionThisMonth = 0; place.huntNutritionThisMonth = 0; place.harvestNutritionThisMonth = 0; place.livestockNutritionThisMonth = 0; place.gatherLaborThisMonth = 0; place.huntLaborThisMonth = 0; place.farmLaborThisMonth = 0; place.husbandryLaborThisMonth = 0; place.farmFoodInputThisMonth = 0; place.husbandryFoodInputThisMonth = 0; place.foodInThisMonth = 0; place.eatenNutritionThisMonth = 0; place.foodWasteThisMonth = 0; }
    this.animalBirthsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.animalDeathsThisMonth = Object.fromEntries(Object.keys(SPECIES).map(species => [species, 0]));
    this.farmWorkersThisMonth = 0;
    this.huntWorkersThisMonth = 0;
    this.timberWorkersThisMonth = 0;
    for (const place of this.settlements) { place.huntWorkersThisMonth = 0; place.timberWorkersThisMonth = 0; place.sownThisMonth = 0; }
    this.feedUsedThisMonth = 0;
    for (const person of this.people) person.outsideNights = 0;
    if (!this.people.length && !this.logs.some(l => l.type === 'collapse') && !this.majorEvents.some(l => l.type === 'collapse')) this.log('人類聚落消失。可以重置世界，或繼續觀察島上的生態。', 'collapse');
    return this;
  }
}

// The current model shares one state object; each system owns its methods and update phase.
for (const system of [geographySystem, hydrologySystem, vegetationSystem, biologySystem, fireSystem, spatialSystem, performanceSystem, storageSystem, settlementSystem, environmentSystem, peopleSystem, ecologySystem, workSystem, knowledgeSystem, agricultureSystem, socialSystem, husbandrySystem, defenseSystem, frontierSystem, developmentSystem, productionSystem, landSystem, civilizationSystem, chronicleSystem]) {
  for (const [name, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(system))) {
    if (Object.hasOwn(World.prototype, name)) throw new Error(`Duplicate world method: ${name}`);
    Object.defineProperty(World.prototype, name, descriptor);
  }
}
