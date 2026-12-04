import { FIRE } from '../../../rules/index.js';
import { clamp } from '../math.js';

const vectors = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export const fireSystem = {
  updateFireDay() {
    const ignitions = [];
    for (const row of this.cells) for (const cell of row) {
      if (cell.smoke > 0) cell.smoke = Math.max(0, cell.smoke * 0.78 - 0.05);
      if (cell.hazard !== 'fire' || cell.terrain === 'water') continue;
      let intensity = cell.fireIntensity || FIRE.initialIntensity;
      const fuel = cell.plants + cell.litter + (cell.tree?.size || 0);
      if (fuel < FIRE.spreadFuelMinimum || cell.rainfall > 8) intensity *= 0.78;
      const burnedPlants = Math.min(cell.plants, intensity * FIRE.plantBurnPerIntensity);
      cell.plants -= burnedPlants;
      const burnedLitter = Math.min(cell.litter, intensity * 0.4);
      cell.litter -= burnedLitter;
      if (cell.tree) {
        cell.tree.health -= intensity * FIRE.treeDamagePerIntensity;
        if (cell.tree.health <= 0) { cell.litter += cell.tree.size * 0.15; cell.tree = null; }
      }
      cell.soilNutrients = clamp(cell.soilNutrients + (burnedPlants + burnedLitter) * FIRE.ashNutrientsPerBiomass, 0, 100);
      cell.smoke += intensity * FIRE.smokePerIntensity;
      intensity = clamp(intensity - 0.12 - cell.rainfall * FIRE.rainSuppression - cell.moisture * FIRE.wetSuppression * 0.1, 0, FIRE.maximumIntensity);
      cell.fireIntensity = intensity;
      if (intensity < 0.12 || fuel < 1) { cell.hazard = null; cell.hazardMonths = 0; cell.fireIntensity = 0; continue; }
      const dryness = clamp((75 - cell.moisture) / 75, 0, 1);
      if (dryness <= 0) continue;
      for (const [index, [dx, dy]] of vectors.entries()) {
        const neighbor = this.getCell(cell.x + dx, cell.y + dy);
        if (!neighbor || neighbor.terrain === 'water' || neighbor.hazard === 'fire' || neighbor.plants + (neighbor.tree?.size || 0) < FIRE.spreadFuelMinimum) continue;
        const downwind = index === this.dailyClimate.windDirection ? 2.4 : 1;
        const chance = FIRE.spreadBaseChance * dryness * (1 - neighbor.moisture / 120) * downwind * Math.min(1.5, intensity);
        if (this.rand() < chance) ignitions.push(neighbor);
      }
    }
    for (const cell of ignitions) if (cell.hazard !== 'fire') {
      cell.hazard = 'fire';
      cell.hazardMonths = 2;
      cell.fireIntensity = FIRE.initialIntensity * 0.65;
      this.log('野火沿可燃植被蔓延。', 'weather', { x: cell.x, y: cell.y, action: 'fire-spread' });
    }
  }
};
