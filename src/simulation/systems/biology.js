import { BIOLOGY, SPECIES } from '../../../rules/index.js';
import { clamp } from '../math.js';

export const biologySystem = {
  nearestDrinkSite(agent, radius = 18) {
    const sites = this.nearbyCells(agent, radius, cell => cell.surfaceWater > 1 || [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => {
      const water = this.getCell(cell.x + dx, cell.y + dy);
      return water && water.waterKind !== 'sea' && water.surfaceWater > 1;
    }));
    return sites.sort((a, b) => (Math.abs(a.x - agent.x) + Math.abs(a.y - agent.y)) - (Math.abs(b.x - agent.x) + Math.abs(b.y - agent.y)))[0] || null;
  },
  biologyState() {
    return { thirst: 12, energy: 82, fatigue: 0, bodyTemperature: 37, temperatureStress: 0, immunity: 50, deathCause: null };
  },

  initializeBiologyAgent(agent) {
    const defaults = this.biologyState();
    for (const [key, value] of Object.entries(defaults)) if (agent[key] === undefined) agent[key] = value;
  },

  updateBiologyDay() {
    for (const agent of [...this.people, ...this.animals]) {
      if (agent.health <= 0) continue;
      this.initializeBiologyAgent(agent);
      const local = this.getCell(agent.x, agent.y);
      if (!local) continue;
      const kind = agent.species || 'human';
      const baseNeed = BIOLOGY.waterNeed[kind] || BIOLOGY.waterNeed.human;
      const heat = Math.max(0, local.temperature - (SPECIES[kind]?.temperatureMax ?? 32));
      const need = baseNeed * (1 + heat * 0.035);
      let remaining = need, taken = 0;
      const water = [local, ...[[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => this.getCell(agent.x + dx, agent.y + dy)).filter(Boolean)]
        .find(cell => cell.waterKind !== 'sea' && cell.surfaceWater > 0.05);
      if (water) {
        const amount = Math.min(remaining, water.surfaceWater);
        water.surfaceWater -= amount; remaining -= amount; taken += amount;
      }
      if (remaining > 0 && local.plants >= BIOLOGY.plantWaterMinimumBiomass && local.soilWater >= BIOLOGY.plantWaterMinimumSoil) {
        const amount = Math.min(remaining, BIOLOGY.plantWaterLimit, local.soilWater - BIOLOGY.plantWaterMinimumSoil);
        local.soilWater -= amount; local.plants = Math.max(0, local.plants - amount * 0.05);
        remaining -= amount; taken += amount;
      }
      if (taken > 0) {
        this.waterLedger.uptake += taken;
        this.waterLedger.current -= taken;
      }
      agent.thirst = clamp(agent.thirst + remaining * BIOLOGY.thirstPerMissingWater - taken * BIOLOGY.thirstRecoveryPerWater, 0, 100);
      if (agent.thirst >= BIOLOGY.thirstDamageAt) { agent.health -= BIOLOGY.dehydrationDamagePerDay; if (agent.health <= 0) agent.deathCause = 'dehydration'; }
      const targetTemperature = kind === 'human' ? 37 : 38;
      agent.bodyTemperature += (targetTemperature + (local.temperature - 20) * 0.04 - agent.bodyTemperature) * 0.25;
      const discomfort = Math.max(0, Math.abs(local.temperature - (kind === 'human' ? 20 : 18)) - 20);
      agent.temperatureStress = clamp(agent.temperatureStress + discomfort * 0.1 - (discomfort ? 0 : 0.7), 0, 100);
      if (local.smoke > 3) { agent.health -= Math.min(0.5, local.smoke * 0.025); if (agent.health <= 0) agent.deathCause = 'smoke'; }
      if (agent.temperatureStress > BIOLOGY.temperatureStressDamageAt) { agent.health -= BIOLOGY.temperatureStressDamage; if (agent.health <= 0 && !agent.deathCause) agent.deathCause = 'temperature'; }
      const active = agent.onExpedition || agent.longTask || agent.task && !['休息', '休養', '睡覺'].includes(agent.task);
      agent.fatigue = clamp(agent.fatigue + (active ? BIOLOGY.fatigueWorkGain : 0) - BIOLOGY.fatigueNightRecovery + (agent.onExpedition ? BIOLOGY.fatigueTravelGain : 0), 0, 100);
      agent.energy = clamp(agent.energy + (agent.hunger < 50 ? 0.4 : -0.5) - (agent.fatigue > 70 ? 0.2 : 0), 0, 100);
      if (agent.health <= 0 && !agent.deathCause) agent.deathCause = 'injury';
    }
  }
};
