import { LIFE, ANIMAL, SPECIES, WEATHER, CLIMATE, PLANTS, EVENTS, FOOD } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const ecologySystem = {
  makeAnimal(species, x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    return { id: ++this.id, species, x, y, age, sex, hunger: ANIMAL.initialHungerMin + this.rand() * ANIMAL.initialHungerRandom, health: LIFE.maximumHealth, injury: 0, pregnant: 0, cooldown: 0 };
  },

  updateAnimals() {
    const newborn = [];
    const animals = this.animals;
    const beforeCounts = Object.fromEntries(Object.keys(SPECIES).map(species => [species, this.population(species)]));
    for (const animal of animals) {
      if (animal.health <= 0) continue;
      const species = SPECIES[animal.species];
      animal.age++;
      animal.cooldown = Math.max(0, animal.cooldown - 1);
      animal.hunger = clamp(animal.hunger + species.monthlyHunger, 0, LIFE.maximumHunger);
      if (animal.injury > 0) { animal.health -= animal.injury * LIFE.woundDamagePerPoint; animal.injury = Math.max(0, animal.injury - LIFE.woundHealingPerMonth); }
      const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
      if (temperature < species.temperatureMin || temperature > species.temperatureMax) animal.health -= ANIMAL.temperatureDamage;
      const cell = this.getCell(animal.x, animal.y);
      if (cell.hazard === 'fire') { animal.health -= EVENTS.fire.animalDamagePerMonth; animal.injury += 8; this.wander(animal); }
      else if (cell.hazard === 'flood') animal.health -= EVENTS.flood.animalDamagePerMonth;
      if (species.prey) {
        if (animal.hunger < ANIMAL.predatorHuntAbove) animal.task = '休息';
        else {
          animal.task = '尋找獵物';
          const prey = this.nearby(animals, animal, species.foodSearchRadius, a => (a.species === 'deer' || a.species === 'boar') && a.health > 0).sort((a, b) => distance(a, animal) - distance(b, animal))[0];
          if (prey) {
            this.moveToward(animal, prey); animal.hunger += ANIMAL.movementHungerCost;
            if (distance(animal, prey) <= 1 && this.rand() < species.attackChance) { prey.health -= species.attackDamage; prey.injury += species.attackDamage * ANIMAL.preyWoundFraction; if (prey.health <= 0) { animal.hunger -= ANIMAL.huntingHungerReduction; animal.task = '獵食成功'; } else animal.task = '追獵'; }
          } else { this.wander(animal); animal.hunger += ANIMAL.movementHungerCost; animal.task = '巡遊覓食'; }
          if (animal.species === 'dinosaur') {
            const human = this.nearby(this.people, animal, 1)[0];
            if (human && this.rand() < species.humanAttackChance) { human.health -= species.humanAttackDamage; human.injury += species.humanAttackDamage * ANIMAL.preyWoundFraction; }
          }
        }
      } else if (cell.plants > ANIMAL.grassFoodMinimum) {
        animal.task = '吃草';
        const eaten = Math.min(cell.plants, species.food);
        cell.plants -= eaten; animal.hunger -= eaten * ANIMAL.mealHungerReduction;
        cell.fertility = Math.max(0.05, cell.fertility - eaten * PLANTS.grazingFertilityLoss);
        if (animal.species === 'boar') { const berries = Math.min(cell.berries, 0.35); cell.berries -= berries; animal.hunger -= berries * FOOD.berries.nutrition; }
        if (this.rand() < ANIMAL.forageWanderChance) { this.wander(animal); animal.hunger += ANIMAL.movementHungerCost; }
      } else {
        animal.task = '尋找草地';
        const foodCell = this.landCells().filter(c => distance(c, animal) <= species.foodSearchRadius && c.plants > ANIMAL.foodSearchMinimum).sort((a, b) => b.plants - a.plants)[0];
        if (foodCell) this.moveToward(animal, foodCell); else this.wander(animal);
        animal.hunger += ANIMAL.movementHungerCost;
      }
      animal.hunger = clamp(animal.hunger, 0, LIFE.maximumHunger);
      if (animal.hunger >= LIFE.starvationAt) animal.health -= ANIMAL.starvationDamage;
      else if (animal.hunger < LIFE.healthyHungerBelow) animal.health = clamp(animal.health + ANIMAL.monthlyHealing, 0, LIFE.maximumHealth);
      if (animal.age > species.maxAge) animal.health -= ANIMAL.oldAgeDamage;
      if (animal.health <= 0) continue;
      if (animal.pregnant > 0 && --animal.pregnant === 0) {
        newborn.push(this.makeAnimal(animal.species, animal.x, animal.y));
        animal.cooldown = species.gestation + ANIMAL.recoveryExtraMonths;
      }
      const count = animals.filter(a => a.species === animal.species).length;
      if (animal.sex === 'f' && animal.age >= species.maturity && animal.hunger < ANIMAL.hungerForReproductionBelow && animal.health > ANIMAL.healthForReproductionAbove && !animal.pregnant && !animal.cooldown && count < species.maximumPopulation) {
        const mate = this.nearby(animals, animal, species.mateRadius, a => a.species === animal.species && a.sex === 'm' && a.age >= species.maturity && a.hunger < ANIMAL.mateHungerBelow && a.health > 0);
        const foodAvailable = species.prey ? animals.some(a => (a.species === 'deer' || a.species === 'boar') && a.health > 0 && distance(a, animal) <= ANIMAL.predatorPreyRadius) : cell.plants > ANIMAL.plantFoodForReproduction;
        if (mate.length && foodAvailable && this.rand() < species.birthChance) animal.pregnant = species.gestation;
      }
    }
    this.animals = animals.filter(a => a.health > 0);
    this.animals.push(...newborn);
    for (const species of Object.keys(SPECIES)) {
      const count = this.population(species);
      const births = newborn.filter(animal => animal.species === species).length;
      this.animalBirthsThisMonth[species] = births;
      this.animalDeathsThisMonth[species] = Math.max(0, beforeCounts[species] + births - count);
      if (count === 0 && !this.extinct.has(species) && (SPECIES[species].initial > 0 || this.history.some(h => h.dinosaur > 0))) {
        this.extinct.add(species); this.log(`${SPECIES[species].name}在島上絕種了。`, 'loss');
      }
      if (count > 0) this.extinct.delete(species);
    }
  }
};
