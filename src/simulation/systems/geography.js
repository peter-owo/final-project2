import { TERRAIN, CLIMATE, PLANTS, TREE } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';
import { perlin, fractalNoise } from '../noise.js';

export const geographySystem = {
  makeCell(x, y) {
    const nx = x / this.width, ny = y / this.height;
    const radius = Math.hypot((nx - 0.5) / 0.5, (ny - 0.5) / 0.5);
    const macro = fractalNoise(nx * 3.2, ny * 3.2, this.seed, 4);
    const coast = fractalNoise(nx * 8, ny * 8, this.seed + 811, 3);
    const elevation = 0.82 - radius * 0.7 + macro * 0.39 + coast * 0.13;
    const moistureNoise = perlin(nx * 4.1 + 7, ny * 4.1 - 3, this.seed + 29);
    const forestNoise = fractalNoise(nx * 5.8 + 3, ny * 5.8, this.seed + 277, 3);
    const ridge = 1 - Math.abs(perlin(nx * 3.6 + 1, ny * 2.5 + 4, this.seed + 613) * 2 - 1);
    const highland = perlin(nx * 2.2 + 4, ny * 2.2 + 2, this.seed + 397);
    const riverY = this.height * (0.69 + (perlin(nx * 3.5 + 2, 1.7, this.seed + 109) - 0.5) * 0.22);
    const riverDistance = Math.abs(y - riverY);
    const river = nx > 0.43 && nx < 0.96 && riverDistance < Math.max(0.8, this.height * 0.009) && elevation > 0.16;
    const lakeDistance = Math.hypot((nx - 0.49) / 0.052, (ny - 0.69) / 0.055);
    const lake = lakeDistance + coast * 0.75 < 0.9 && elevation > 0.16;
    let terrain = elevation < 0.16 ? 'water' : elevation < 0.23 ? 'sand' : 'grass';
    let waterKind = terrain === 'water' ? 'sea' : null;
    if (river || lake) { terrain = 'water'; waterKind = lake ? 'lake' : 'river'; }
    else if (terrain !== 'water' && riverDistance < this.height * 0.055 && nx > 0.43 && elevation < 0.6) terrain = 'valley';
    else if (terrain === 'grass' && elevation > 0.38 && ridge > 0.77 && highland > 0.55) terrain = 'mountain';
    else if (terrain === 'grass' && elevation > 0.34 && ridge > 0.61 && highland > 0.48) terrain = 'hill';
    else if (terrain === 'grass' && forestNoise + moistureNoise * 0.65 > 0.4) terrain = 'forest';
    const fertility = clamp(TERRAIN[terrain].fertility * (0.72 + moistureNoise * 0.5), 0, 1);
    const hasTree = terrain === 'forest' ? this.rand() < TREE.initialChanceInForest : (terrain === 'grass' || terrain === 'valley') && this.rand() < TREE.initialChanceInGrass;
    const plants = terrain === 'water' ? 0 : Math.round((PLANTS.initialMin + this.rand() * PLANTS.initialRandom) * fertility);
    return { x, y, terrain, naturalTerrain: terrain, landPreparation: 0, development: 0, activityIntensity: 0, security: 0, landValue: 0, landUse: 'wild', ownerSettlementId: null, claimStrength: 0, contestation: 0, claimMonths: 0, lastUsedTime: null, protectedAreaId: null, waterKind, fertility, plants, berries: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'forest' ? 0.12 : 0.07)), thatch: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'grass' || terrain === 'valley' ? 0.45 : 0.12)), stoneDeposit: terrain === 'hill' || terrain === 'mountain' ? 12 + Math.floor(this.rand() * 20) : 0, moisture: terrain === 'water' ? 100 : clamp(CLIMATE.initialMoistureMin + moistureNoise * CLIMATE.initialMoistureRandom, 0, 100), tree: hasTree ? this.createTree(TREE.initialAgeMin + Math.floor(this.rand() * TREE.initialAgeRandom)) : null, barrier: null, hazard: null, hazardMonths: 0, settlement: 0 };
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
    if (agent.species && agent.enclosureId != null) {
      const pen = this.enclosureOf(agent);
      if (pen && !this.penCells(pen).some(tile => tile.x === x && tile.y === y)) return false;
    }
    return !cell.barrier || cell.barrier.kind === 'gate' && !agent.species;
  },

  enableVisualSteps() {
    if (!Object.hasOwn(this, '_captureVisualSteps')) Object.defineProperty(this, '_captureVisualSteps', { value: true, configurable: true });
  },

  recordVisualStep(agent, fromX, fromY) {
    if (!this._captureVisualSteps) return;
    if (!Object.hasOwn(this, '_visualSteps')) Object.defineProperty(this, '_visualSteps', { value: new Map(), configurable: true });
    const key = `${agent.species ? 'animal' : 'person'}:${agent.id}`;
    let trace = this._visualSteps.get(key);
    if (!trace) { trace = { species: agent.species || null, points: [] }; this._visualSteps.set(key, trace); }
    const last = trace.points.at(-1);
    if (last && (last[0] !== fromX || last[1] !== fromY)) trace.points.push(null);
    if (!last || !Array.isArray(last) || last[0] !== fromX || last[1] !== fromY) trace.points.push([fromX, fromY]);
    trace.points.push([agent.x, agent.y]);
    if (trace.points.length > 40) trace.points.splice(0, trace.points.length - 40);
  },
  consumeVisualSteps() {
    const traces = this._visualSteps ? [...this._visualSteps.values()] : [];
    this._visualSteps?.clear();
    return traces;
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
    if (agent._pathTargetX !== target.x || agent._pathTargetY !== target.y) { agent._pathTargetX = target.x; agent._pathTargetY = target.y; agent._pathMode = 0; }
    const viable = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.canEnter(agent, agent.x + dx, agent.y + dy));
    const travelCost = ([dx, dy]) => {
      const cell = this.getCell(agent.x + dx, agent.y + dy);
      return distance(cell, target) + (TERRAIN[cell.terrain].moveCost || 0) - (cell.landUse === 'path' ? 0.2 : 0);
    };
    viable.sort((a, b) => travelCost(a) - travelCost(b));
    const choice = viable[0];
    const greedy = choice && distance({ x: agent.x + choice[0], y: agent.y + choice[1] }, target) < distance(agent, target) ? { x: agent.x + choice[0], y: agent.y + choice[1] } : null;
    const bouncing = greedy && greedy.x === agent._priorX && greedy.y === agent._priorY;
    if (bouncing) agent._pathMode = 6;
    const guided = (agent._pathMode || 0) > 0 || !greedy;
    const step = guided ? this.pathStep(agent, target) : greedy;
    if (agent._pathMode > 0) agent._pathMode--;
    if (step) { const fromX = agent.x, fromY = agent.y; agent._priorX = fromX; agent._priorY = fromY; agent.x = step.x; agent.y = step.y; this.recordVisualStep(agent, fromX, fromY); this.onEnterCell(agent); }
  },

  wander(agent) {
    const options = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.canEnter(agent, agent.x + dx, agent.y + dy));
    const [dx, dy] = options[Math.floor(this.rand() * options.length)];
    const fromX = agent.x, fromY = agent.y;
    agent.x += dx; agent.y += dy; if (dx || dy) { this.recordVisualStep(agent, fromX, fromY); this.onEnterCell(agent); }
  },

  flee(agent, threat) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => this.getCell(agent.x + dx, agent.y + dy))
      .filter(cell => cell && this.canEnter(agent, cell.x, cell.y) && cell.hazard !== 'fire');
    options.sort((a, b) => distance(b, threat) - distance(a, threat));
    if (options.length && distance(options[0], threat) > distance(agent, threat)) {
      const fromX = agent.x, fromY = agent.y;
      agent.x = options[0].x; agent.y = options[0].y;
      this.recordVisualStep(agent, fromX, fromY);
      this.onEnterCell(agent);
    }
  },

  nearby(list, agent, radius, predicate = () => true) {
    return list.filter(item => item.id !== agent.id && distance(item, agent) <= radius && predicate(item));
  }
};
