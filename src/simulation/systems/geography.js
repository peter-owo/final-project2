import { TERRAIN, CLIMATE, PLANTS, TREE } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const geographySystem = {
  makeCell(x, y) {
    const nx = (x - this.width / 2) / (this.width * 0.45);
    const ny = (y - this.height / 2) / (this.height * 0.46);
    const wave = Math.sin(x * 0.16) * 0.07 + Math.cos(y * 0.13) * 0.055 + Math.sin(x * 0.29 + y * 0.21) * 0.025 + (this.rand() - 0.5) * 0.025;
    const radius = Math.sqrt(nx * nx + ny * ny) + wave;
    let terrain = 'water';
    if (radius < 1.02) terrain = 'sand';
    if (radius < 0.88) terrain = 'grass';
    if (radius < 0.76 && Math.sin(x * 0.12 + y * 0.04) + Math.cos(y * 0.13 - x * 0.03) > 0.3) terrain = 'forest';
    const ridge = Math.abs(x - (this.width * 0.36 + Math.sin(y * 0.1) * this.width * 0.045));
    if (radius < 0.82 && y > this.height * 0.19 && y < this.height * 0.75) {
      if (ridge < this.width * 0.018) terrain = 'mountain';
      else if (ridge < this.width * 0.055) terrain = 'hill';
      else if (ridge < this.width * 0.075) terrain = 'valley';
    }
    const lake = Math.hypot((x - this.width * 0.56) / this.width, (y - this.height * 0.58) / this.height) < 0.04;
    const riverLine = this.height * (0.58 + Math.sin(x * 0.08) * 0.035);
    const river = x >= this.width * 0.54 && x < this.width * 0.94 && Math.abs(y - riverLine) < Math.max(1, this.height * 0.01);
    const bay = x > this.width * 0.78 && Math.abs(y - this.height * 0.29) < this.height * 0.055 && radius > 0.56;
    let waterKind = radius >= 1.02 ? 'sea' : null;
    if (lake || river || bay) { terrain = 'water'; waterKind = lake ? 'lake' : river ? 'river' : 'bay'; }
    else if (terrain !== 'water' && Math.abs(y - riverLine) < this.height * 0.045 && x > this.width * 0.5) terrain = 'valley';
    const fertility = TERRAIN[terrain].fertility;
    const hasTree = terrain === 'forest' ? this.rand() < TREE.initialChanceInForest : terrain === 'grass' && this.rand() < TREE.initialChanceInGrass;
    const plants = terrain === 'water' ? 0 : Math.round((PLANTS.initialMin + this.rand() * PLANTS.initialRandom) * fertility);
    return { x, y, terrain, waterKind, fertility, plants, berries: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'forest' ? 0.12 : 0.07)), thatch: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'grass' || terrain === 'valley' ? 0.45 : 0.12)), stoneDeposit: terrain === 'hill' || terrain === 'mountain' ? 12 + Math.floor(this.rand() * 20) : 0, moisture: terrain === 'water' ? 100 : CLIMATE.initialMoistureMin + this.rand() * CLIMATE.initialMoistureRandom, tree: hasTree ? this.createTree(TREE.initialAgeMin + Math.floor(this.rand() * TREE.initialAgeRandom)) : null, barrier: null, hazard: null, hazardMonths: 0, settlement: 0 };
  },

  createTree(age = 0) {
    return { age, health: TREE.maxHealth, size: clamp(TREE.plantSize + age * TREE.growSizePerMonth, TREE.plantSize, TREE.maximumSize) };
  },

  getCell(x, y) { return this.cells[y]?.[x] ?? null; },

  isLand(x, y) { const cell = this.getCell(x, y); return !!cell && cell.terrain !== 'water'; },

  landCells() {
    if (this._landCache?.source !== this.cells) Object.defineProperty(this, '_landCache', { value: { source: this.cells, list: this.cells.flat().filter(cell => cell.terrain !== 'water') }, writable: true, configurable: true });
    return this._landCache.list;
  },
  nearbyCells(agent, radius, predicate = () => true) {
    const found = [];
    for (let y = Math.max(0, agent.y - radius); y <= Math.min(this.height - 1, agent.y + radius); y++) for (let x = Math.max(0, agent.x - radius); x <= Math.min(this.width - 1, agent.x + radius); x++) {
      const cell = this.getCell(x, y);
      if (cell.terrain !== 'water' && distance(agent, cell) <= radius && predicate(cell)) found.push(cell);
    }
    return found;
  },

  randomLand(predicate = () => true) {
    const cells = this.landCells().filter(predicate);
    return cells.length ? cells[Math.floor(this.rand() * cells.length)] : null;
  },

  nearestLand(x, y) {
    if (this.isLand(x, y)) return this.getCell(x, y);
    return this.landCells().reduce((best, cell) => !best || distance(cell, { x, y }) < distance(best, { x, y }) ? cell : best, null);
  },

  canEnter(agent, x, y) {
    const cell = this.getCell(x, y);
    if (!cell || cell.terrain === 'water') return false;
    return !cell.barrier || cell.barrier.kind === 'gate' && !agent.species;
  },

  pathStep(agent, target) {
    const key = (x, y) => y * this.width + x;
    const visited = new Set([key(agent.x, agent.y)]);
    const queue = [{ x: agent.x, y: agent.y, first: null }];
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let index = 0; index < queue.length && index < 2000; index++) {
      const current = queue[index];
      if (current.x === target.x && current.y === target.y) return current.first;
      for (const [dx, dy] of directions) {
        const x = current.x + dx, y = current.y + dy, id = key(x, y);
        if (visited.has(id) || !this.canEnter(agent, x, y)) continue;
        visited.add(id);
        queue.push({ x, y, first: current.first || { x, y } });
      }
    }
    return null;
  },

  moveToward(agent, target, chance = 0.86) {
    if (!target || this.rand() > chance) return;
    const viable = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.canEnter(agent, agent.x + dx, agent.y + dy));
    viable.sort((a, b) => distance({ x: agent.x + a[0], y: agent.y + a[1] }, target) + (TERRAIN[this.getCell(agent.x + a[0], agent.y + a[1]).terrain].moveCost || 0) - distance({ x: agent.x + b[0], y: agent.y + b[1] }, target) - (TERRAIN[this.getCell(agent.x + b[0], agent.y + b[1]).terrain].moveCost || 0));
    const choice = viable[0];
    const step = choice && distance({ x: agent.x + choice[0], y: agent.y + choice[1] }, target) < distance(agent, target) ? { x: agent.x + choice[0], y: agent.y + choice[1] } : this.pathStep(agent, target);
    if (step) { agent.x = step.x; agent.y = step.y; this.onEnterCell(agent); }
  },

  wander(agent) {
    const options = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.canEnter(agent, agent.x + dx, agent.y + dy));
    const [dx, dy] = options[Math.floor(this.rand() * options.length)];
    agent.x += dx; agent.y += dy; if (dx || dy) this.onEnterCell(agent);
  },

  flee(agent, threat) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => this.getCell(agent.x + dx, agent.y + dy))
      .filter(cell => cell && this.canEnter(agent, cell.x, cell.y) && cell.hazard !== 'fire');
    options.sort((a, b) => distance(b, threat) - distance(a, threat));
    if (options.length && distance(options[0], threat) > distance(agent, threat)) {
      agent.x = options[0].x; agent.y = options[0].y;
      this.onEnterCell(agent);
    }
  },

  nearby(list, agent, radius, predicate = () => true) {
    return list.filter(item => item.id !== agent.id && distance(item, agent) <= radius && predicate(item));
  }
};
