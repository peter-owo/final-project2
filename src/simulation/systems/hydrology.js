import { CLIMATE, HYDROLOGY, WEATHER } from '../../../rules/index.js';
import { clamp } from '../math.js';

const directions = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
const stored = cell => cell.waterKind === 'sea' ? 0 : (cell.soilWater || 0) + (cell.groundwater || 0) + (cell.surfaceWater || 0);

export const hydrologySystem = {
  waterQuantity() {
    let total = 0;
    for (const row of this.cells) for (const cell of row) total += stored(cell);
    return total;
  },

  initializeHydrology() {
    for (const row of this.cells) for (const cell of row) {
      const capacity = HYDROLOGY.soilCapacity[cell.terrain] ?? 100;
      cell.soilCapacity = capacity;
      cell.soilWater = cell.terrain === 'water' ? 0 : capacity * cell.moisture / 100;
      cell.groundwater = cell.terrain === 'water' ? 0 : HYDROLOGY.initialGroundwater * Math.max(0.25, cell.fertility);
      cell.surfaceWater = cell.waterKind === 'river' ? HYDROLOGY.initialRiverWater : cell.waterKind === 'lake' ? HYDROLOGY.initialLakeWater : 0;
      cell.flowTo = null;
      cell.temperature = WEATHER.clear.temperature + CLIMATE.seasonTemperatureOffset[this.season] - cell.elevation * 8;
      cell.rainfall = 0;
      cell.evaporation = 0;
      cell.humidity = clamp(40 + cell.moisture * 0.4, 0, 100);
      cell.sunlight = cell.terrain === 'forest' ? 65 : 90;
      cell.windSpeed = 0;
      cell.windDirection = 0;
    }
    for (const row of this.cells) for (const cell of row) {
      if (cell.waterKind === 'sea') continue;
      const neighbors = directions.map(([dx, dy]) => this.getCell(cell.x + dx, cell.y + dy)).filter(Boolean);
      const next = neighbors.sort((a, b) => a.elevation - b.elevation)[0];
      if (next && (next.elevation < cell.elevation || next.waterKind === 'sea')) cell.flowTo = [next.x, next.y];
    }
    this.waterLedger = { days: 0, input: 0, evaporation: 0, uptake: 0, ocean: 0, initial: this.waterQuantity(), current: this.waterQuantity(), error: 0 };
    this.dailyClimate = { weather: this.weather, temperature: WEATHER[this.weather].temperature, rainfall: 0, windDirection: 0, windSpeed: 0 };
  },

  updateHydrologyDay() {
    const rule = HYDROLOGY;
    const before = this.waterQuantity();
    const factor = 0.65 + this.rand() * 0.7;
    const windDirection = Math.floor(this.rand() * 8);
    const windSpeed = this.weather === 'storm' ? 5 + this.rand() * 4 : 0.5 + this.rand() * 2;
    const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season] + (this.preset === 'cold' ? -9 : this.preset === 'dry' ? 4 : 0);
    const precipitation = rule.rain[this.weather] * factor * (this.preset === 'dry' ? 0.42 : this.preset === 'forest' ? 1.15 : 1);
    this.dailyClimate = { weather: this.weather, temperature, rainfall: precipitation, windDirection, windSpeed };
    const transfers = [];
    let input = 0, evaporation = 0, uptake = 0, ocean = 0;
    for (const row of this.cells) for (const cell of row) {
      cell.temperature = temperature - cell.elevation * 8 + (cell.y / this.height - 0.5) * 6;
      cell.windDirection = windDirection;
      cell.windSpeed = windSpeed;
      if (cell.waterKind === 'sea') continue;
      const rain = precipitation * (0.85 + cell.elevation * 0.3);
      cell.rainfall = rain;
      input += rain;
      const capacity = cell.soilCapacity;
      const absorption = Math.min(rain, Math.max(0, capacity - cell.soilWater));
      cell.soilWater += absorption;
      cell.surfaceWater += rain - absorption;
      const heat = Math.max(0, cell.temperature - 8);
      let loss = Math.min(cell.surfaceWater, rule.evaporationBase + heat * rule.evaporationHeat * 0.7 + cell.surfaceWater * rule.surfaceEvaporationPerStoredUnit);
      cell.surfaceWater -= loss;
      const soilLoss = Math.min(cell.soilWater, (rule.evaporationBase + heat * rule.evaporationHeat) * (cell.terrain === 'forest' ? 0.65 : 1));
      cell.soilWater -= soilLoss;
      loss += soilLoss;
      cell.evaporation = loss;
      evaporation += loss;
      const transpired = Math.min(cell.soilWater, cell.plants / 100 * rule.vegetationUptake);
      cell.soilWater -= transpired;
      uptake += transpired;
      if (capacity && cell.soilWater > capacity * 0.75) {
        const recharge = (cell.soilWater - capacity * 0.75) * rule.rechargeFraction;
        cell.soilWater -= recharge;
        cell.groundwater += recharge;
      }
      if (cell.waterKind === 'river' && cell.groundwater > 0) {
        const baseflow = cell.groundwater * rule.riverBaseflow;
        cell.groundwater -= baseflow;
        cell.surfaceWater += baseflow;
      }
      // A regional deep aquifer returns water to the sea beyond the tile grid.
      const deepOutflow = cell.groundwater * rule.deepGroundwaterOutflow;
      cell.groundwater -= deepOutflow;
      ocean += deepOutflow;
      if (cell.flowTo && cell.surfaceWater > 0) {
        const amount = cell.surfaceWater * (cell.waterKind === 'lake' ? 0.02 : rule.runoffFraction);
        cell.surfaceWater -= amount;
        transfers.push([cell.flowTo[0], cell.flowTo[1], amount]);
      }
    }
    for (const [x, y, amount] of transfers) {
      const target = this.getCell(x, y);
      if (target.waterKind === 'sea') ocean += amount;
      else target.surfaceWater += amount;
    }
    for (const row of this.cells) for (const cell of row) if (cell.waterKind !== 'sea') {
      cell.moisture = cell.soilCapacity ? clamp(cell.soilWater / cell.soilCapacity * 100, 0, 100) : 100;
      cell.humidity = clamp(35 + cell.moisture * 0.45 + (cell.surfaceWater > 2 ? 15 : 0), 0, 100);
    }
    const after = this.waterQuantity();
    const error = after - (before + input - evaporation - uptake - ocean);
    this.waterLedger.days++;
    this.waterLedger.input += input;
    this.waterLedger.evaporation += evaporation;
    this.waterLedger.uptake += uptake;
    this.waterLedger.ocean += ocean;
    this.waterLedger.current = after;
    this.waterLedger.error += error;
    return { before, after, input, evaporation, uptake, ocean, error };
  }
};
