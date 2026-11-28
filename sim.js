export const WIDTH = 44;
export const HEIGHT = 32;
export const SPECIES = {
  deer: { name: '鹿', icon: '🦌', color: '#d9a75e', initial: 42, maturity: 12, maxAge: 150, gestation: 5, birthChance: 0.13, food: 6, prey: false },
  boar: { name: '野豬', icon: '🐗', color: '#9d7559', initial: 24, maturity: 16, maxAge: 140, gestation: 6, birthChance: 0.11, food: 7, prey: false },
  wolf: { name: '狼', icon: '🐺', color: '#97a8b2', initial: 4, maturity: 22, maxAge: 120, gestation: 7, birthChance: 0.06, food: 10, prey: true },
  dinosaur: { name: '恐龍', icon: '🦖', color: '#bd7457', initial: 0, maturity: 26, maxAge: 220, gestation: 9, birthChance: 0.04, food: 17, prey: true }
};

const WEATHER = {
  clear: { name: '晴朗', icon: '☀', plant: 1, water: 0 },
  rain: { name: '降雨', icon: '☂', plant: 1.55, water: 12 },
  storm: { name: '暴風雨', icon: '☁', plant: 0.75, water: 25 },
  drought: { name: '乾旱', icon: '☀', plant: 0.17, water: -16 },
  cold: { name: '寒流', icon: '❄', plant: 0.42, water: 0 }
};
const EVENT_NAMES = { meteor: '隕石', dinosaur: '恐龍', plague: '瘟疫', fire: '野火', flood: '洪水', drought: '乾旱', storm: '暴風雨' };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export class World {
  constructor(seed = Date.now()) {
    this.seed = seed >>> 0;
    this.randomState = this.seed || 1;
    this.month = 0;
    this.id = 0;
    this.weather = 'clear';
    this.forcedWeather = null;
    this.forcedMonths = 0;
    this.people = [];
    this.animals = [];
    this.logs = [];
    this.history = [];
    this.births = 0;
    this.deaths = 0;
    this.extinct = new Set();
    this.technology = { fire: false, tools: false, farming: false };
    this.cells = Array.from({ length: HEIGHT }, (_, y) => Array.from({ length: WIDTH }, (_, x) => this.makeCell(x, y)));
    this.seedLife();
    this.log('第一批人來到島上。森林與草地已有野生動物。', 'origin');
    this.record();
  }

  rand() {
    this.randomState = (Math.imul(1664525, this.randomState) + 1013904223) >>> 0;
    return this.randomState / 4294967296;
  }

  makeCell(x, y) {
    const nx = (x - WIDTH / 2) / (WIDTH * 0.45);
    const ny = (y - HEIGHT / 2) / (HEIGHT * 0.46);
    const wave = Math.sin(x * 0.52) * 0.055 + Math.cos(y * 0.71) * 0.045 + (this.rand() - 0.5) * 0.11;
    const radius = Math.sqrt(nx * nx + ny * ny) + wave;
    let terrain = 'water';
    if (radius < 1.02) terrain = 'sand';
    if (radius < 0.88) terrain = 'grass';
    if (radius < 0.69 && this.rand() < 0.48) terrain = 'forest';
    if (radius < 0.5 && this.rand() < 0.20) terrain = 'hill';
    const fertility = terrain === 'forest' ? 0.9 : terrain === 'grass' ? 0.72 : terrain === 'hill' ? 0.37 : terrain === 'sand' ? 0.23 : 0;
    return { x, y, terrain, fertility, plants: terrain === 'water' ? 0 : Math.round((30 + this.rand() * 48) * fertility), moisture: terrain === 'water' ? 100 : 45 + this.rand() * 35, hazard: null, hazardMonths: 0, settlement: 0 };
  }

  getCell(x, y) { return this.cells[y]?.[x] ?? null; }
  isLand(x, y) { const cell = this.getCell(x, y); return !!cell && cell.terrain !== 'water'; }
  landCells() { return this.cells.flat().filter(c => c.terrain !== 'water'); }
  randomLand(predicate = () => true) {
    const cells = this.landCells().filter(predicate);
    return cells.length ? cells[Math.floor(this.rand() * cells.length)] : null;
  }

  seedLife() {
    const center = this.randomLand(c => c.terrain === 'grass' && distance(c, { x: WIDTH / 2, y: HEIGHT / 2 }) < 8) || this.randomLand();
    center.settlement = 1;
    this.village = { x: center.x, y: center.y, food: 75, wood: 12, stone: 0, shelter: 2 };
    for (let i = 0; i < 16; i++) {
      const spot = this.nearestLand(center.x + Math.floor(this.rand() * 7) - 3, center.y + Math.floor(this.rand() * 7) - 3);
      this.people.push(this.makePerson(spot.x, spot.y, (18 + Math.floor(this.rand() * 19)) * 12, i % 2 ? 'f' : 'm'));
    }
    for (const [species, config] of Object.entries(SPECIES)) {
      let anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
      for (let i = 0; i < config.initial; i++) {
        if (i && i % (species === 'wolf' ? 8 : 6) === 0) anchor = this.randomLand(c => c.terrain === 'grass' || c.terrain === 'forest');
        const spot = this.nearestLand(anchor.x + Math.floor(this.rand() * 5) - 2, anchor.y + Math.floor(this.rand() * 5) - 2);
        this.animals.push(this.makeAnimal(species, spot.x, spot.y, config.maturity + Math.floor(this.rand() * 44), i % 2 ? 'f' : 'm'));
      }
    }
  }

  makePerson(x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    return { id: ++this.id, x, y, age, sex, energy: 70 + this.rand() * 20, health: 95, disease: 0, pregnant: 0, cooldown: 0, task: '探索' };
  }
  makeAnimal(species, x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    return { id: ++this.id, species, x, y, age, sex, energy: 65 + this.rand() * 25, health: 100, pregnant: 0, cooldown: 0 };
  }
  nearestLand(x, y) {
    if (this.isLand(x, y)) return this.getCell(x, y);
    const sorted = this.landCells().sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }));
    return sorted[0];
  }
  moveToward(agent, target, chance = 0.86) {
    if (!target || this.rand() > chance) return;
    const viable = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.isLand(agent.x + dx, agent.y + dy));
    viable.sort((a, b) => distance({ x: agent.x + a[0], y: agent.y + a[1] }, target) - distance({ x: agent.x + b[0], y: agent.y + b[1] }, target));
    const choice = viable[0];
    if (choice && (distance({ x: agent.x + choice[0], y: agent.y + choice[1] }, target) < distance(agent, target) || this.rand() < 0.25)) {
      agent.x += choice[0]; agent.y += choice[1];
    }
  }
  wander(agent) {
    const options = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.isLand(agent.x + dx, agent.y + dy));
    const [dx, dy] = options[Math.floor(this.rand() * options.length)];
    agent.x += dx; agent.y += dy;
  }
  flee(agent, threat) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => this.getCell(agent.x + dx, agent.y + dy))
      .filter(cell => cell && cell.terrain !== 'water' && cell.hazard !== 'fire');
    options.sort((a, b) => distance(b, threat) - distance(a, threat));
    if (options.length && distance(options[0], threat) > distance(agent, threat)) {
      agent.x = options[0].x; agent.y = options[0].y;
    }
  }
  nearby(list, agent, radius, predicate = () => true) {
    return list.filter(item => item.id !== agent.id && distance(item, agent) <= radius && predicate(item));
  }
  log(message, type = 'normal') {
    this.logs.unshift({ month: this.month, message, type });
    this.logs.length = Math.min(this.logs.length, 80);
  }
  population(species) { return species === 'human' ? this.people.length : this.animals.filter(a => a.species === species).length; }
  get year() { return Math.floor(this.month / 12) + 1; }
  get season() { return ['春', '夏', '秋', '冬'][Math.floor((this.month % 12) / 3)]; }

  chooseWeather() {
    if (this.forcedMonths > 0) { this.weather = this.forcedWeather; this.forcedMonths--; return; }
    const roll = this.rand();
    const winter = this.season === '冬';
    this.weather = roll < (winter ? 0.24 : 0.03) ? 'cold' : roll < 0.14 ? 'storm' : roll < 0.44 ? 'rain' : roll < 0.47 ? 'drought' : 'clear';
  }

  updateLand() {
    const weather = WEATHER[this.weather];
    for (const cell of this.landCells()) {
      cell.moisture = clamp(cell.moisture + weather.water + (this.rand() - 0.5) * 8 - 4, 0, 100);
      const growth = cell.fertility * weather.plant * (0.35 + cell.moisture / 100) * (cell.terrain === 'forest' ? 4.2 : 3.3);
      cell.plants = clamp(cell.plants + growth - (cell.hazard === 'fire' ? 15 : 0), 0, 100 * cell.fertility);
      if (cell.hazardMonths > 0) { cell.hazardMonths--; if (!cell.hazardMonths) cell.hazard = null; }
    }
  }

  updatePeople() {
    const newborn = [];
    const people = this.people;
    for (const person of people) {
      person.age++;
      person.cooldown = Math.max(0, person.cooldown - 1);
      person.energy -= this.weather === 'cold' ? 8 : 5;
      if (person.disease > 0) { person.disease--; person.health -= 6 + this.rand() * 7; person.task = '生病'; }
      const cell = this.getCell(person.x, person.y);
      const dinosaur = this.nearby(this.animals, person, 3, a => a.species === 'dinosaur')[0];
      if (cell.hazard === 'fire') { person.health -= 30; person.task = '逃離野火'; this.moveToward(person, this.village, 1); }
      else if (cell.hazard === 'flood') { person.health -= 15; person.task = '躲避洪水'; this.moveToward(person, this.village, 1); }
      else if (dinosaur) { this.flee(person, dinosaur); person.task = '逃離恐龍'; }
      else if (person.energy < 38 && distance(person, this.village) <= 2 && this.village.food > 0) {
        const food = Math.min(12, this.village.food);
        this.village.food -= food; person.energy = clamp(person.energy + food * 2.3, 0, 100); person.task = '取用儲糧';
      } else if (cell.plants > 5) {
        const gathered = Math.min(cell.plants, 3.7 + (this.technology.tools ? 1.7 : 0));
        cell.plants -= gathered;
        person.energy = clamp(person.energy + gathered * 1.7, 0, 100);
        this.village.food = Math.min(400, this.village.food + gathered * 0.75);
        person.task = '採集食物';
        if (cell.terrain === 'forest' && this.rand() < 0.3) this.village.wood += 1;
        if (cell.terrain === 'hill' && this.rand() < 0.3) this.village.stone += 1;
        if (this.rand() < 0.46) this.wander(person);
      } else {
        const foodCell = this.landCells().filter(c => distance(c, person) <= 5 && c.plants > 15).sort((a, b) => b.plants - a.plants)[0];
        if (foodCell) { this.moveToward(person, foodCell); person.task = '尋找食物'; }
        else { this.wander(person); person.task = '探索'; }
      }
      if (person.energy < 10) person.health -= 10;
      else if (person.energy > 60 && person.disease === 0) person.health = clamp(person.health + 1.6, 0, 100);
      if (person.age > 580) person.health -= 2 + (person.age - 580) * 0.025;
      if (person.pregnant > 0 && --person.pregnant === 0) {
        newborn.push(this.makePerson(person.x, person.y));
        person.cooldown = 12;
        this.births++;
      }
      if (person.sex === 'f' && person.age >= 180 && person.age < 470 && person.energy > 64 && person.health > 55 && !person.pregnant && !person.cooldown && people.length < 170) {
        const mates = this.nearby(people, person, 3, p => p.sex === 'm' && p.age >= 180 && p.energy > 50 && p.health > 50);
        const supported = this.village.food > people.length * 1.5 && this.village.shelter * 8 >= people.length;
        if (mates.length && supported && this.rand() < 0.065) { person.pregnant = 9; person.task = '準備迎接新生兒'; }
      }
    }
    const before = people.length;
    this.people = people.filter(p => p.health > 0 && p.energy > -20);
    const died = before - this.people.length;
    this.deaths += died;
    this.people.push(...newborn);
    if (newborn.length) this.log(`${newborn.length} 名新生兒誕生；村落人口來到 ${this.people.length} 人。`, 'birth');
    if (died) this.log(`${died} 名村民過世。`, 'loss');
  }

  updateAnimals() {
    const newborn = [];
    const animals = this.animals;
    for (const animal of animals) {
      const species = SPECIES[animal.species];
      animal.age++;
      animal.cooldown = Math.max(0, animal.cooldown - 1);
      animal.energy -= species.prey ? 6 : 4.2;
      const cell = this.getCell(animal.x, animal.y);
      if (cell.hazard === 'fire') { animal.health -= 38; this.wander(animal); }
      else if (cell.hazard === 'flood') animal.health -= 14;
      if (species.prey) {
        const prey = this.nearby(animals, animal, 5, a => a.species === 'deer' || a.species === 'boar').sort((a, b) => distance(a, animal) - distance(b, animal))[0];
        if (prey) {
          this.moveToward(animal, prey);
          if (distance(animal, prey) <= 1 && this.rand() < 0.40) { prey.health -= animal.species === 'dinosaur' ? 110 : 45; animal.energy = clamp(animal.energy + 34, 0, 100); }
        } else this.wander(animal);
        if (animal.species === 'dinosaur') {
          const human = this.nearby(this.people, animal, 1)[0];
          if (human && this.rand() < 0.35) human.health -= 35;
        }
      } else if (cell.plants > 3) {
        const eaten = Math.min(cell.plants, species.food);
        cell.plants -= eaten; animal.energy = clamp(animal.energy + eaten * 2.1, 0, 100);
        if (this.rand() < 0.54) this.wander(animal);
      } else {
        const foodCell = this.landCells().filter(c => distance(c, animal) <= 4 && c.plants > 12).sort((a, b) => b.plants - a.plants)[0];
        if (foodCell) this.moveToward(animal, foodCell); else this.wander(animal);
      }
      if (animal.energy < 9) animal.health -= 11;
      else if (animal.energy > 56) animal.health = clamp(animal.health + 2, 0, 100);
      if (animal.age > species.maxAge) animal.health -= 8;
      if (animal.pregnant > 0 && --animal.pregnant === 0) {
        newborn.push(this.makeAnimal(animal.species, animal.x, animal.y));
        animal.cooldown = species.gestation + 4;
      }
      const count = animals.filter(a => a.species === animal.species).length;
      if (animal.sex === 'f' && animal.age >= species.maturity && animal.energy > 68 && animal.health > 55 && !animal.pregnant && !animal.cooldown && count < 140) {
        const mate = this.nearby(animals, animal, 4, a => a.species === animal.species && a.sex === 'm' && a.age >= species.maturity && a.energy > 55);
        const foodAvailable = species.prey ? animals.some(a => (a.species === 'deer' || a.species === 'boar') && distance(a, animal) <= 6) : cell.plants > 10;
        if (mate.length && foodAvailable && this.rand() < species.birthChance) animal.pregnant = species.gestation;
      }
    }
    this.animals = animals.filter(a => a.health > 0 && a.energy > -20);
    this.animals.push(...newborn);
    for (const species of Object.keys(SPECIES)) {
      const count = this.population(species);
      if (count === 0 && !this.extinct.has(species) && (SPECIES[species].initial > 0 || this.history.some(h => h.dinosaur > 0))) {
        this.extinct.add(species); this.log(`${SPECIES[species].name}在島上絕種了。`, 'loss');
      }
      if (count > 0) this.extinct.delete(species);
    }
  }

  updateVillage() {
    if (!this.technology.fire && this.village.wood >= 25 && this.month >= 8) {
      this.technology.fire = true; this.village.wood -= 15; this.log('村民學會保存火種，寒冷時存活率提高。', 'discovery');
    }
    if (!this.technology.tools && this.technology.fire && this.village.stone >= 18) {
      this.technology.tools = true; this.village.stone -= 15; this.log('村民打造石器，採集更有效率。', 'discovery');
    }
    if (!this.technology.farming && this.technology.tools && this.month >= 110 && this.village.food > 110) {
      this.technology.farming = true; this.log('村民開始耕作，定居地周圍的糧食更穩定。', 'discovery');
    }
    if (this.village.wood >= 22 && this.village.shelter * 7 < this.people.length + 7) {
      this.village.wood -= 18; this.village.shelter++; this.log('村民搭建新的住處。', 'normal');
    }
    if (this.technology.farming) this.village.food = Math.min(400, this.village.food + 2.5);
    if (this.technology.fire && this.weather === 'cold') for (const p of this.people) if (distance(p, this.village) <= 3) p.health = clamp(p.health + 2, 0, 100);
    this.village.food = Math.max(0, this.village.food - this.people.length * 0.18);
  }

  spreadDisease() {
    for (const ill of this.people.filter(p => p.disease > 0)) {
      for (const person of this.nearby(this.people, ill, 1, p => p.disease === 0)) {
        if (this.rand() < 0.035) person.disease = 4 + Math.floor(this.rand() * 4);
      }
    }
  }

  step() {
    this.month++;
    const oldWeather = this.weather;
    this.chooseWeather();
    if (oldWeather !== this.weather && ['storm', 'drought', 'cold'].includes(this.weather)) this.log(`天氣轉為${WEATHER[this.weather].name}，生態環境開始改變。`, 'weather');
    this.updateLand();
    this.updateAnimals();
    this.updatePeople();
    this.spreadDisease();
    this.updateVillage();
    if (this.weather === 'storm' && this.rand() < 0.05) this.trigger('flood', this.randomLand(c => c.terrain === 'sand'));
    if (this.month % 3 === 0) this.record();
    if (!this.people.length && !this.logs.some(l => l.type === 'collapse')) this.log('人類聚落消失。可以重置世界，或繼續觀察島上的生態。', 'collapse');
    return this;
  }

  trigger(type, at = null) {
    if (!EVENT_NAMES[type]) throw new Error(`Unknown event: ${type}`);
    const spot = at && this.isLand(at.x, at.y) ? this.getCell(at.x, at.y) : this.randomLand();
    if (type === 'drought' || type === 'storm') {
      this.forcedWeather = type; this.forcedMonths = type === 'drought' ? 10 : 4;
      this.weather = type;
      this.log(`${EVENT_NAMES[type]}降臨，將持續 ${this.forcedMonths} 個月。`, 'disaster');
      return;
    }
    if (type === 'dinosaur') {
      for (let i = 0; i < 2; i++) this.animals.push(this.makeAnimal('dinosaur', spot.x, spot.y, 40, i ? 'f' : 'm'));
      this.log(`兩隻恐龍出現在島上 (${spot.x}, ${spot.y})！牠們會獵食其他動物。`, 'disaster');
      return;
    }
    if (type === 'plague') {
      let infected = 0;
      for (const p of this.people) if (distance(p, spot) < 8 && this.rand() < 0.5) { p.disease = 7 + Math.floor(this.rand() * 5); infected++; }
      if (!infected && this.people.length) { this.people[0].disease = 8; infected = 1; }
      this.log(`瘟疫從島上蔓延，${infected} 名村民出現症狀。`, 'disaster');
      return;
    }
    const radius = type === 'meteor' ? 4 : type === 'flood' ? 5 : 3;
    for (const cell of this.landCells()) {
      if (distance(cell, spot) > radius) continue;
      const strength = 1 - distance(cell, spot) / (radius + 1);
      if (type === 'meteor') { cell.plants *= 1 - strength; cell.hazard = 'crater'; cell.hazardMonths = 12; }
      if (type === 'fire') { cell.plants *= 0.15; cell.hazard = 'fire'; cell.hazardMonths = 4; }
      if (type === 'flood') { cell.moisture = 100; cell.plants *= 0.6; cell.hazard = 'flood'; cell.hazardMonths = 3; }
    }
    if (type === 'meteor') {
      for (const p of this.people) if (distance(p, spot) <= radius) p.health -= 82 * (1 - distance(p, spot) / (radius + 1));
      for (const a of this.animals) if (distance(a, spot) <= radius) a.health -= 90 * (1 - distance(a, spot) / (radius + 1));
    }
    this.log(`${EVENT_NAMES[type]}發生在 (${spot.x}, ${spot.y})。附近生命與植被受到衝擊。`, 'disaster');
  }

  record() {
    this.history.push({ month: this.month, human: this.people.length, deer: this.population('deer'), boar: this.population('boar'), wolf: this.population('wolf'), dinosaur: this.population('dinosaur'), plants: Math.round(this.landCells().reduce((sum, c) => sum + c.plants, 0)) });
    this.history.length = Math.min(120, this.history.length);
  }

  summary() {
    return { year: this.year, season: this.season, month: this.month, weather: WEATHER[this.weather], people: this.people.length, animals: Object.fromEntries(Object.keys(SPECIES).map(key => [key, this.population(key)])), plants: Math.round(this.landCells().reduce((sum, c) => sum + c.plants, 0)), food: Math.round(this.village.food), births: this.births, deaths: this.deaths, extinct: [...this.extinct], technology: { ...this.technology } };
  }
}
