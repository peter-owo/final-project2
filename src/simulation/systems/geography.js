import { WORLD, TERRAIN, CLIMATE, PLANTS, TREE } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';
const WIDTH = WORLD.width;
const HEIGHT = WORLD.height;

export const geographySystem = {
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
    const fertility = TERRAIN[terrain].fertility;
    const hasTree = terrain === 'forest' ? this.rand() < TREE.initialChanceInForest : terrain === 'grass' && this.rand() < TREE.initialChanceInGrass;
    const plants = terrain === 'water' ? 0 : Math.round((PLANTS.initialMin + this.rand() * PLANTS.initialRandom) * fertility);
    return { x, y, terrain, fertility, plants, berries: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'forest' ? 0.12 : 0.07)), thatch: terrain === 'water' ? 0 : Math.round(plants * (terrain === 'grass' ? 0.45 : 0.12)), stoneDeposit: terrain === 'hill' ? 12 + Math.floor(this.rand() * 20) : 0, moisture: terrain === 'water' ? 100 : CLIMATE.initialMoistureMin + this.rand() * CLIMATE.initialMoistureRandom, tree: hasTree ? this.createTree(TREE.initialAgeMin + Math.floor(this.rand() * TREE.initialAgeRandom)) : null, hazard: null, hazardMonths: 0, settlement: 0 };
  },

  createTree(age = 0) {
    return { age, health: TREE.maxHealth, size: clamp(TREE.plantSize + age * TREE.growSizePerMonth, TREE.plantSize, TREE.maximumSize) };
  },

  getCell(x, y) { return this.cells[y]?.[x] ?? null; },

  isLand(x, y) { const cell = this.getCell(x, y); return !!cell && cell.terrain !== 'water'; },

  landCells() { return this.cells.flat().filter(c => c.terrain !== 'water'); },

  randomLand(predicate = () => true) {
    const cells = this.landCells().filter(predicate);
    return cells.length ? cells[Math.floor(this.rand() * cells.length)] : null;
  },

  nearestLand(x, y) {
    if (this.isLand(x, y)) return this.getCell(x, y);
    const sorted = this.landCells().sort((a, b) => distance(a, { x, y }) - distance(b, { x, y }));
    return sorted[0];
  },

  moveToward(agent, target, chance = 0.86) {
    if (!target || this.rand() > chance) return;
    const viable = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.isLand(agent.x + dx, agent.y + dy));
    viable.sort((a, b) => distance({ x: agent.x + a[0], y: agent.y + a[1] }, target) - distance({ x: agent.x + b[0], y: agent.y + b[1] }, target));
    const choice = viable[0];
    if (choice && (distance({ x: agent.x + choice[0], y: agent.y + choice[1] }, target) < distance(agent, target) || this.rand() < 0.25)) {
      agent.x += choice[0]; agent.y += choice[1];
    }
  },

  wander(agent) {
    const options = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => this.isLand(agent.x + dx, agent.y + dy));
    const [dx, dy] = options[Math.floor(this.rand() * options.length)];
    agent.x += dx; agent.y += dy;
  },

  flee(agent, threat) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => this.getCell(agent.x + dx, agent.y + dy))
      .filter(cell => cell && cell.terrain !== 'water' && cell.hazard !== 'fire');
    options.sort((a, b) => distance(b, threat) - distance(a, threat));
    if (options.length && distance(options[0], threat) > distance(agent, threat)) {
      agent.x = options[0].x; agent.y = options[0].y;
    }
  },

  nearby(list, agent, radius, predicate = () => true) {
    return list.filter(item => item.id !== agent.id && distance(item, agent) <= radius && predicate(item));
  }
};
