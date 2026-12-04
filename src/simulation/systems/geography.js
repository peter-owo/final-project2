import { TERRAIN, CLIMATE, PLANTS, TREE, PERFORMANCE } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';
import { perlin, fractalNoise } from '../noise.js';

export const geographySystem = {
  makeCell(x, y) {
    const nx = x / this.width, ny = y / this.height;
    const radius = Math.hypot((nx - 0.5) / 0.5, (ny - 0.5) / 0.5);
    const macro = fractalNoise(nx * 3.2, ny * 3.2, this.seed, 4);
    const coast = fractalNoise(nx * 8, ny * 8, this.seed + 811, 3);
    const shape = this.preset === 'continent' ? 0.52 : this.preset === 'archipelago' ? 1.05 : this.preset === 'random' ? 0.35 : 0.7;
    const lift = this.preset === 'continent' ? 0.08 : this.preset === 'archipelago' ? -0.10 : 0;
    const elevation = clamp(0.82 + lift - radius * shape + macro * 0.39 + coast * 0.13, 0, 1);
    const moistureNoise = perlin(nx * 4.1 + 7, ny * 4.1 - 3, this.seed + 29);
    const forestNoise = fractalNoise(nx * 5.8 + 3, ny * 5.8, this.seed + 277, 3);
    const ridge = 1 - Math.abs(perlin(nx * 3.6 + 1, ny * 2.5 + 4, this.seed + 613) * 2 - 1);
    const highland = perlin(nx * 2.2 + 4, ny * 2.2 + 2, this.seed + 397);
    const lakeX = 0.47 + (perlin(2.3, 4.7, this.seed + 109) - 0.5) * 0.35;
    const lakeY = 0.62 + (perlin(4.1, 1.9, this.seed + 211) - 0.5) * 0.27;
    const lakeDistance = Math.hypot((nx - lakeX) / 0.045, (ny - lakeY) / 0.05);
    const lake = lakeDistance + coast * 0.35 < 0.9 && elevation > 0.16 && elevation < 0.65;
    let terrain = elevation < 0.16 ? 'water' : elevation < 0.23 ? 'sand' : 'grass';
    let waterKind = terrain === 'water' ? 'sea' : null;
    if (lake) { terrain = 'water'; waterKind = 'lake'; }
    else if (terrain === 'grass' && elevation > 0.38 && ridge > 0.77 && highland > 0.55) terrain = 'mountain';
    else if (terrain === 'grass' && elevation > 0.34 && ridge > 0.61 && highland > 0.48) terrain = 'hill';
    else if (terrain === 'grass' && forestNoise + moistureNoise * 0.65 + (this.preset === 'forest' ? 0.24 : this.preset === 'grassland' || this.preset === 'dry' ? -0.25 : 0) > 0.4) terrain = 'forest';
    const fertilityMultiplier = this.preset === 'rich' ? 1.2 : this.preset === 'scarce' ? 0.72 : this.preset === 'dry' ? 0.78 : 1;
    const fertility = clamp(TERRAIN[terrain].fertility * (0.72 + moistureNoise * 0.5) * fertilityMultiplier, 0, 1);
    const hasTree = terrain === 'forest' ? this.rand() < TREE.initialChanceInForest : (terrain === 'grass' || terrain === 'valley') && this.rand() < TREE.initialChanceInGrass;
    const resourceMultiplier = this.preset === 'rich' ? 1.2 : this.preset === 'scarce' ? 0.65 : 1;
    const plants = terrain === 'water' ? 0 : Math.round((PLANTS.initialMin + this.rand() * PLANTS.initialRandom) * fertility * resourceMultiplier);
    return { x, y, elevation, slope: 0, terrain, naturalTerrain: terrain, landPreparation: 0, development: 0, activityIntensity: 0, security: 0, landValue: 0, landUse: 'wild', ownerSettlementId: null, claimStrength: 0, contestation: 0, claimMonths: 0, lastUsedTime: null, protectedAreaId: null, waterKind, fertility, plants, berries: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'forest' ? 0.12 : 0.07)), thatch: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'grass' || terrain === 'valley' ? 0.45 : 0.12)), stoneDeposit: terrain === 'hill' || terrain === 'mountain' ? (12 + Math.floor(this.rand() * 20)) * resourceMultiplier : 0, moisture: terrain === 'water' ? 100 : clamp(CLIMATE.initialMoistureMin + moistureNoise * CLIMATE.initialMoistureRandom + (this.preset === 'dry' ? -24 : this.preset === 'forest' ? 10 : 0), 0, 100), tree: hasTree ? this.createTree(TREE.initialAgeMin + Math.floor(this.rand() * TREE.initialAgeRandom)) : null, barrier: null, hazard: null, hazardMonths: 0, fireIntensity: 0, smoke: 0, settlement: 0 };
  },

  generateDrainage() {
    const makeWater = (cell, kind) => {
      cell.terrain = 'water'; cell.naturalTerrain = 'water'; cell.waterKind = kind;
      cell.plants = 0; cell.berries = 0; cell.thatch = 0; cell.tree = null; cell.moisture = 100;
    };
    const neighbors = (cell) => {
      const found = [];
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const next = this.getCell(cell.x + dx, cell.y + dy);
        if (next) found.push(next);
      }
      return found;
    };
    if (!this.cells.some(row => row.some(cell => cell.waterKind === 'lake'))) {
      const interior = this.cells.flat().filter(cell => cell.terrain !== 'water' && cell.x > 3 && cell.y > 3 && cell.x < this.width - 4 && cell.y < this.height - 4);
      interior.sort((a, b) => a.elevation - b.elevation);
      const basin = interior[0];
      if (basin) {
        makeWater(basin, 'lake');
        for (const near of neighbors(basin)) if (near.terrain !== 'water' && near.elevation < basin.elevation + 0.035) makeWater(near, 'lake');
      }
    }
    const candidates = [];
    for (const row of this.cells) for (const cell of row) {
      if (cell.terrain === 'water') continue;
      const around = neighbors(cell);
      cell.slope = Math.max(0, ...around.map(next => Math.abs(cell.elevation - next.elevation)));
      if (cell.elevation < 0.38 || cell.terrain === 'mountain' || cell.x < 4 || cell.y < 4 || cell.x > this.width - 5 || cell.y > this.height - 5) continue;
      const path = [cell], visited = new Set([`${cell.x},${cell.y}`]);
      let current = cell;
      for (let step = 0; step < this.width + this.height; step++) {
        const next = neighbors(current).filter(item => !visited.has(`${item.x},${item.y}`)).sort((a, b) => a.elevation - b.elevation)[0];
        if (!next || next.elevation >= current.elevation && next.terrain !== 'water') break;
        if (next.terrain === 'water') break;
        path.push(next); visited.add(`${next.x},${next.y}`); current = next;
      }
      if (path.length >= 4) candidates.push(path);
    }
    candidates.sort((a, b) => b.length - a.length);
    const sources = [];
    for (const path of candidates) {
      if (sources.some(source => distance(source, path[0]) < Math.max(8, Math.min(this.width, this.height) / 6))) continue;
      sources.push(path[0]);
      for (const cell of path.slice(1)) {
        if (cell.terrain === 'water') break;
        makeWater(cell, 'river');
        for (const bank of neighbors(cell)) if (bank.terrain === 'grass' && bank.elevation < 0.6) { bank.terrain = 'valley'; bank.naturalTerrain = 'valley'; }
      }
      if (sources.length >= 3) break;
    }
    // A downhill channel that terminates in a closed basin becomes a lake.
    for (const row of this.cells) for (const cell of row) if (cell.waterKind === 'river') {
      const outlet = neighbors(cell).some(next => next.elevation < cell.elevation || next.waterKind === 'sea');
      if (!outlet) makeWater(cell, 'lake');
    }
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
    this.updateSpatialIndex(agent, fromX, fromY);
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

  markTopologyChanged() {
    if (!Object.hasOwn(this, '_pathTopology')) Object.defineProperty(this, '_pathTopology', { value: 0, writable: true, configurable: true });
    this._pathTopology++;
    this._pathState?.cache.clear();
    this._pathState?.pending.clear();
  },
  pathStep(agent, target, deferred = false) { return this.profile('Pathfinding', () => this.computePathStep(agent, target, deferred)); },
  computePathStep(agent, target, deferred = false) {
    if (!target || agent.x === target.x && agent.y === target.y) return null;
    const rule = PERFORMANCE.pathfinding;
    if (!this._pathState) Object.defineProperty(this, '_pathState', { value: { cache: new Map(), pending: new Map(), tick: '', searches: 0, expansions: 0 }, configurable: true });
    const state = this._pathState, now = this.absoluteDay(), tick = `${this.month}:${this.day}:${this.phase}`;
    if (state.tick !== tick) { state.tick = tick; state.searches = 0; state.expansions = 0; for (const [key, pending] of state.pending) if (now - pending.createdDay > rule.cacheLifetimeDays) state.pending.delete(key); }
    const mode = agent.species ? `${agent.species}:${agent.enclosureId ?? 'wild'}` : 'human';
    const prefix = `${this._pathTopology || 0}:${mode}:${target.x},${target.y}:`;
    const cacheKey = `${prefix}${agent.x},${agent.y}`;
    const cached = state.cache.get(cacheKey);
    if (cached && cached.expires >= now && (!cached.step || this.canEnter(agent, cached.step.x, cached.step.y))) { state.cache.delete(cacheKey); state.cache.set(cacheKey, cached); return cached.step; }
    state.cache.delete(cacheKey);
    let search = state.pending.get(cacheKey);
    if (!search) {
      if (deferred && state.searches >= rule.maxSearchesPerTick) return undefined;
      const start = agent.y * this.width + agent.x;
      search = { queue: [start], head: 0, visited: new Set([start]), parents: new Map(), expanded: 0, createdDay: now };
      state.searches++;
      if (deferred) { state.pending.set(cacheKey, search); while (state.pending.size > Math.min(rule.cacheLimit, 128)) state.pending.delete(state.pending.keys().next().value); }
    }
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const limit = deferred ? Math.max(0, rule.maxExpansionsPerTick - state.expansions) : this.width * this.height;
    let used = 0, found = null;
    while (search.head < search.queue.length && used < limit) {
      const current = search.queue[search.head++], x = current % this.width, y = Math.floor(current / this.width);
      if (x === target.x && y === target.y) { found = current; break; }
      for (const [dx, dy] of directions) {
        const nx = x + dx, ny = y + dy, id = ny * this.width + nx;
        if (search.visited.has(id) || !this.canEnter(agent, nx, ny)) continue;
        search.visited.add(id); search.parents.set(id, current); search.queue.push(id);
      }
      used++; search.expanded++;
    }
    state.expansions += used;
    if (found != null) {
      const route = [];
      let node = found;
      while (search.parents.has(node)) { route.push({ x: node % this.width, y: Math.floor(node / this.width) }); node = search.parents.get(node); }
      route.reverse();
      let from = { x: agent.x, y: agent.y };
      for (const next of route) {
        state.cache.set(`${prefix}${from.x},${from.y}`, { step: next, expires: now + rule.cacheLifetimeDays });
        from = next;
      }
      while (state.cache.size > rule.cacheLimit) state.cache.delete(state.cache.keys().next().value);
      state.pending.delete(cacheKey);
      return route[0] || null;
    }
    if (search.head < search.queue.length) return undefined;
    state.pending.delete(cacheKey);
    state.cache.set(cacheKey, { step: null, expires: now + rule.unreachableCooldownDays });
    while (state.cache.size > rule.cacheLimit) state.cache.delete(state.cache.keys().next().value);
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
    const step = guided ? this.pathStep(agent, target, true) : greedy;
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
    return this.spatialNearby(list, agent, radius, predicate);
  }
};
