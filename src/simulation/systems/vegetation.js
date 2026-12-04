import { SOIL, VEGETATION } from '../../../rules/index.js';
import { clamp } from '../math.js';

const kinds = Object.keys(VEGETATION);
const initialMix = {
  sand: [0.5, 0.15, 0.08, 0.27],
  grass: [0.52, 0.16, 0.24, 0.08],
  forest: [0.18, 0.56, 0.08, 0.18],
  hill: [0.45, 0.22, 0.11, 0.22],
  mountain: [0.33, 0.12, 0.05, 0.50],
  valley: [0.42, 0.22, 0.25, 0.11]
};

export const vegetationSystem = {
  initializeVegetation() {
    for (const row of this.cells) for (const cell of row) {
      cell.soilNutrients = cell.terrain === 'water' ? 0 : Math.max(12, SOIL.initialNutrients * cell.fertility);
      cell.organicMatter = cell.terrain === 'water' ? 0 : SOIL.initialOrganic * cell.fertility;
      cell.litter = 0;
      cell.erosion = 0;
      cell.flora = {};
      const mix = initialMix[cell.terrain];
      for (const [index, kind] of kinds.entries()) {
        const biomass = mix ? cell.plants * mix[index] : 0;
        cell.flora[kind] = { biomass, seeds: biomass * 0.25, reserve: biomass * 0.1, stress: 0, ageDays: Math.round(biomass * 2), stage: biomass > 2 ? 'mature' : biomass > 0 ? 'seedling' : 'dormant' };
      }
      cell.plantBiomassLast = cell.plants;
    }
  },

  updateVegetationDay() {
    // Each tile is settled once per five days; a rotating slice advances daily.
    const elapsed = 5;
    const slot = (this.month * 30 + this.day) % elapsed;
    for (const row of this.cells) for (const cell of row) {
      if (cell.terrain === 'water' || (cell.y * this.width + cell.x) % elapsed !== slot) continue;
      const current = kinds.reduce((sum, kind) => sum + cell.flora[kind].biomass, 0);
      if (current > 0 && Math.abs(cell.plants - cell.plantBiomassLast) > 0.001) {
        const ratio = clamp(cell.plants / current, 0, 4);
        for (const kind of kinds) {
          const plant = cell.flora[kind];
          const former = plant.biomass;
          plant.biomass *= ratio;
          if (ratio < 1) cell.litter += Math.max(0, former - plant.biomass) * 0.12;
        }
      }
      const decomposed = Math.min(cell.litter, cell.litter * SOIL.decomposition * elapsed * (cell.moisture / 100 + 0.2));
      cell.litter -= decomposed;
      cell.organicMatter += decomposed * 0.55;
      const mineralized = cell.organicMatter * SOIL.mineralization * elapsed;
      cell.organicMatter -= mineralized;
      cell.soilNutrients = clamp(cell.soilNutrients + decomposed * SOIL.nutrientFromLitter + mineralized * SOIL.nutrientFromOrganic, 0, 100);
      const cover = kinds.reduce((sum, kind) => sum + cell.flora[kind].biomass, 0);
      const capacity = Math.max(12, 110 * cell.fertility * (1 - cell.erosion / 200));
      const competition = clamp(1 - cover / capacity, 0, 1);
      cell.erosion = clamp(cell.erosion + Math.max(0, cell.rainfall - 8) * SOIL.runoffErosion * elapsed * (1 - Math.min(1, cover / 70)) - cell.organicMatter * 0.00001 * elapsed, 0, 100);
      const shade = cell.tree ? clamp(1 - cell.tree.size / 180, 0.45, 1) : 1;
      let total = 0;
      for (const kind of kinds) {
        const definition = VEGETATION[kind], plant = cell.flora[kind];
        const water = cell.moisture;
        const suitableWater = clamp((water - definition.waterMin) / (definition.waterIdeal - definition.waterMin), 0, 1);
        const temp = cell.temperature;
        const suitableTemperature = temp < definition.temperatureMin || temp > definition.temperatureMax ? 0 : Math.min(1, (temp - definition.temperatureMin + 5) / 10, (definition.temperatureMax - temp + 5) / 10);
        const sun = Math.max(definition.shadeTolerance, shade);
        const nutrient = Math.min(1, cell.soilNutrients / 35);
        const pressure = (1 - suitableWater) * (1 - definition.droughtTolerance * 0.5) + (1 - suitableTemperature) * 0.5;
        plant.stress = clamp(plant.stress + (pressure - (suitableWater > 0.4 && suitableTemperature > 0.4 ? 0.6 : 0)) * elapsed, 0, 100);
        plant.reserve = clamp(plant.reserve + (suitableWater * suitableTemperature - pressure) * 0.018 * elapsed, 0, Math.max(1, plant.biomass * 0.25));
        const growth = definition.growth * elapsed * plant.biomass * (1 - plant.biomass / definition.maximum) * competition * suitableWater * suitableTemperature * sun * nutrient;
        const available = Math.max(0, cell.soilNutrients / SOIL.nutrientPerBiomass);
        const gained = Math.min(growth, available);
        plant.biomass = clamp(plant.biomass + gained, 0, definition.maximum);
        cell.soilNutrients -= gained * SOIL.nutrientPerBiomass;
        if (plant.stress > 45 && plant.reserve < 0.1) {
          const dead = Math.min(plant.biomass, plant.biomass * (plant.stress - 45) * elapsed / 8000);
          plant.biomass -= dead;
          cell.litter += dead;
        }
        if (plant.biomass > definition.maximum * 0.2 && plant.stress < 30) {
          plant.seeds += plant.biomass * definition.reproduction * elapsed / 30;
          if (plant.seeds > definition.maximum) plant.seeds = definition.maximum;
        }
        if (plant.seeds > 0.05 && suitableWater > 0.4 && suitableTemperature > 0.35 && plant.biomass < definition.maximum * 0.9) {
          const sprout = Math.min(plant.seeds, plant.seeds * definition.germination * elapsed / 30);
          plant.seeds -= sprout;
          plant.biomass += sprout * 0.6;
        }
        plant.ageDays += elapsed;
        plant.stage = plant.biomass <= 0.01 ? 'dormant' : plant.stress > 65 ? 'damaged' : plant.stress > 25 ? 'dormant' : plant.ageDays < 25 ? 'seedling' : 'mature';
        total += plant.biomass;
      }
      if (total > capacity) {
        const excess = total - capacity;
        for (const kind of kinds) cell.flora[kind].biomass *= capacity / total;
        cell.litter += excess;
        total = capacity;
      }
      cell.plants = total;
      cell.plantBiomassLast = total;
      const fertilityTarget = clamp(0.24 + cell.soilNutrients / (cell.soilNutrients + 35) * 0.55 + cell.organicMatter / (cell.organicMatter + 40) * 0.22 - cell.erosion / 200, 0.05, 1);
      cell.fertility = clamp(cell.fertility + (fertilityTarget - cell.fertility) * SOIL.fertilityResponse * elapsed, 0.05, 1);
    }
  }
};
