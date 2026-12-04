import { LIFE, ANIMAL, SPECIES, WEATHER, CLIMATE, PLANTS, EVENTS, FOOD, HUSBANDRY } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const ecologySystem = {
  attackPrey(predator, prey) {
    if (!prey || prey.health <= 0 || prey.enclosureId != null || prey.ledById != null || distance(predator, prey) > 1) return false;
    const species = SPECIES[predator.species];
    if (!species?.prey || this.rand() >= species.attackChance) return false;
    prey.health -= species.attackDamage;
    prey.injury += species.attackDamage * ANIMAL.preyWoundFraction;
    if (prey.health <= 0) {
      prey.deathCause = 'predation';
      predator.hunger = clamp(predator.hunger - ANIMAL.huntingHungerReduction, 0, LIFE.maximumHunger);
      predator.task = '獵食成功';
    } else predator.task = '追獵';
    return true;
  },
  makeAnimal(species, x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    const id = ++this.id;
    return { id, species, x, y, age, sex, hunger: ANIMAL.initialHungerMin + this.rand() * ANIMAL.initialHungerRandom, health: LIFE.maximumHealth, injury: 0, pregnant: 0, cooldown: 0, enclosureId: null, ledById: null, ledToPenId: null, stress: 0, lastFedMonth: -1, lastHuntDay: -ANIMAL.predatorDailyAttackIntervalDays, motherId: null, fatherId: null, pregnancyFatherId: null, familiarity: {}, docility: 0.35 + ((id * 73 + this.seed * 19) % 31) / 100, generation: 0, ...this.biologyState() };
  },

  updateAnimals() {
    const newborn = [];
    const animals = this.animals;
    const beforeCounts = Object.fromEntries(Object.keys(SPECIES).map(species => [species, this.population(species)]));
    const countedDeaths = new Set();
    const recordDeath = (animal, cause) => {
      if (countedDeaths.has(animal.id)) return;
      countedDeaths.add(animal.id);
      const resolvedCause = animal.deathCause || cause;
      animal.deathCause = resolvedCause;
      this.animalDeathCauses[resolvedCause] = (this.animalDeathCauses[resolvedCause] || 0) + 1;
      const cell = this.getCell(animal.x, animal.y);
      if (cell && cell.terrain !== 'water') cell.litter += (SPECIES[animal.species].food || 1) * (resolvedCause === 'predation' ? 0.6 : 1.5);
      if (animal.enclosureId == null) return;
      this.log(`${SPECIES[animal.species].name} #${animal.id} 死於圍欄 #${animal.enclosureId}（${resolvedCause}）。`, 'husbandry', { action: 'captive-death', animalId: animal.id, penId: animal.enclosureId, cause: resolvedCause });
    };
    for (const animal of animals) {
      if (animal.health <= 0) { recordDeath(animal, animal.lastDamageCause || 'injury'); continue; }
      const species = SPECIES[animal.species];
      animal.age++;
      animal.cooldown = Math.max(0, animal.cooldown - 1);
      animal.hunger = clamp(animal.hunger + species.monthlyHunger, 0, LIFE.maximumHunger);
      if (animal.injury > 0) { animal.health -= animal.injury * LIFE.woundDamagePerPoint; animal.injury = Math.max(0, animal.injury - LIFE.woundHealingPerMonth); }
      if (animal.health <= 0) { recordDeath(animal, animal.lastDamageCause || 'injury'); continue; }
      const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
      if (temperature < species.temperatureMin || temperature > species.temperatureMax) animal.health -= ANIMAL.temperatureDamage;
      if (animal.health <= 0) { recordDeath(animal, 'temperature'); continue; }
      let cell = this.getCell(animal.x, animal.y);
      const pen = this.enclosureOf(animal);
      if (animal.enclosureId != null && !pen) animal.enclosureId = null;
      if (pen && (pen.health < HUSBANDRY.escapeHealthBelow || animal.stress > HUSBANDRY.stressedAbove) && this.rand() < (0.05 + (1 - pen.health / HUSBANDRY.pen.health) * 0.3) * (1 - animal.docility * 0.25)) {
        animal.enclosureId = null;
        this.wander(animal);
        cell = this.getCell(animal.x, animal.y);
        this.log(`${animal.id} 號${species.name}從受損或擁擠的木柵圈逃脫。`, 'husbandry', { animalId: animal.id, penId: pen.id, action: 'escape', cause: pen.health < HUSBANDRY.escapeHealthBelow ? 'pen-damaged' : 'stress' });
      }
      if (cell.hazard === 'fire') { animal.health -= EVENTS.fire.animalDamagePerMonth; animal.injury += 8; this.wander(animal); }
      else if (cell.hazard === 'flood') animal.health -= EVENTS.flood.animalDamagePerMonth;
      if (animal.health <= 0) { recordDeath(animal, cell.hazard || 'hazard'); continue; }
      if (pen && animal.enclosureId === pen.id) {
        const crowding = Math.max(0, this.penLoad(pen) - this.penCapacity(pen));
        if (crowding) animal.stress = clamp(animal.stress + crowding * HUSBANDRY.overcrowdingStress * (1 - animal.docility * 0.25), 0, 100);
        const forageCell = this.penCells(pen).sort((a, b) => b.plants - a.plants)[0];
        if (forageCell && distance(animal, forageCell) > 0) this.moveToward(animal, forageCell, 1);
        cell = this.getCell(animal.x, animal.y);
        const eaten = Math.min(cell.plants, species.food);
        cell.plants -= eaten;
        cell.litter += eaten * 0.12;
        animal.hunger -= eaten * ANIMAL.mealHungerReduction;
        cell.fertility = Math.max(0.05, cell.fertility - eaten * PLANTS.grazingFertilityLoss);
        if (animal.species === 'boar') { const berries = Math.min(cell.berries, 0.35); cell.berries -= berries; animal.hunger -= berries * FOOD.berries.nutrition; }
        animal.stress = clamp(animal.stress + (eaten < species.food * 0.4 && animal.lastFedMonth !== this.month ? HUSBANDRY.starvationStress : -HUSBANDRY.stressRecovery), 0, 100);
        animal.task = eaten > 0 ? '圈內吃草' : '圈內尋找食物';
      } else if (animal.ledById != null) {
        animal.task = '被牽引';
      } else if (species.prey) {
        if (animal.hunger < ANIMAL.predatorHuntAbove) animal.task = '休息';
        else {
          animal.task = '尋找獵物';
          const prey = this.nearby(animals, animal, species.foodSearchRadius, a => (a.species === 'deer' || a.species === 'boar') && a.health > 0 && a.enclosureId == null && a.ledById == null).sort((a, b) => distance(a, animal) - distance(b, animal))[0];
          if (prey) {
            this.moveToward(animal, prey); animal.hunger += ANIMAL.movementHungerCost;
            if (distance(animal, prey) <= 1) this.attackPrey(animal, prey);
          } else { this.wander(animal); animal.hunger += ANIMAL.movementHungerCost; animal.task = '巡遊覓食'; }
          if (animal.species === 'dinosaur') {
            const human = this.nearby(this.people, animal, 1)[0];
            if (human && this.rand() < species.humanAttackChance) { human.health -= species.humanAttackDamage; human.injury += species.humanAttackDamage * ANIMAL.preyWoundFraction; }
          }
        }
      } else if (cell.plants > ANIMAL.grassFoodMinimum) {
        animal.task = '吃草';
        const eaten = Math.min(cell.plants, species.food);
        cell.plants -= eaten; cell.litter += eaten * 0.12; animal.hunger -= eaten * ANIMAL.mealHungerReduction;
        cell.fertility = Math.max(0.05, cell.fertility - eaten * PLANTS.grazingFertilityLoss);
        if (animal.species === 'boar') { const berries = Math.min(cell.berries, 0.35); cell.berries -= berries; animal.hunger -= berries * FOOD.berries.nutrition; }
        if (this.rand() < ANIMAL.forageWanderChance) { this.wander(animal); animal.hunger += ANIMAL.movementHungerCost; }
      } else {
        animal.task = '尋找草地';
        const foodCell = this.nearbyCells(animal, species.foodSearchRadius, c => c.plants > ANIMAL.foodSearchMinimum).sort((a, b) => b.plants - a.plants)[0];
        if (foodCell) this.moveToward(animal, foodCell); else this.wander(animal);
        animal.hunger += ANIMAL.movementHungerCost;
      }
      animal.hunger = clamp(animal.hunger, 0, LIFE.maximumHunger);
      if (animal.hunger >= LIFE.starvationAt) animal.health -= ANIMAL.starvationDamage;
      else if (animal.hunger < LIFE.healthyHungerBelow) animal.health = clamp(animal.health + ANIMAL.monthlyHealing, 0, LIFE.maximumHealth);
      if (animal.health <= 0) { recordDeath(animal, 'starvation'); continue; }
      if (animal.age > species.maxAge) animal.health -= ANIMAL.oldAgeDamage;
      if (animal.health <= 0) { recordDeath(animal, 'old-age'); continue; }
      if (animal.pregnant > 0 && --animal.pregnant === 0) {
        const child = this.makeAnimal(animal.species, animal.x, animal.y);
        child.motherId = animal.id;
        child.fatherId = animal.pregnancyFatherId;
        const father = animals.find(item => item.id === child.fatherId);
        child.docility = clamp((animal.docility + (father?.docility ?? animal.docility)) / 2 + ((child.id * 13 + this.seed) % 11 - 5) / 100, 0.05, 0.95);
        child.generation = Math.max(animal.generation, father?.generation ?? 0) + 1;
        if (animal.enclosureId != null && this.enclosureOf(animal)) child.enclosureId = animal.enclosureId;
        newborn.push(child);
        if (child.enclosureId != null) this.log(`${child.id} 號${species.name}在木柵圈出生。`, 'husbandry', { animalId: child.id, penId: child.enclosureId, action: 'captive-birth' });
        animal.pregnancyFatherId = null;
        animal.cooldown = species.gestation + ANIMAL.recoveryExtraMonths;
      }
      if (animal.sex === 'f' && animal.age >= species.maturity && animal.hunger < ANIMAL.hungerForReproductionBelow && animal.health > ANIMAL.healthForReproductionAbove && !animal.pregnant && !animal.cooldown) {
        const mate = this.nearby(animals, animal, species.mateRadius, a => a.species === animal.species && a.sex === 'm' && a.age >= species.maturity && a.hunger < ANIMAL.mateHungerBelow && a.health > 0 && a.enclosureId === animal.enclosureId);
        const foodAvailable = species.prey ? animals.some(a => (a.species === 'deer' || a.species === 'boar') && a.health > 0 && distance(a, animal) <= ANIMAL.predatorPreyRadius) : cell.plants > ANIMAL.plantFoodForReproduction || animal.lastFedMonth === this.month;
        const penForBirth = this.enclosureOf(animal);
        const room = animal.enclosureId == null || (penForBirth && this.penLoad(penForBirth) + animals.filter(item => item.enclosureId === penForBirth.id && item.pregnant > 0 && item.health > 0).length * HUSBANDRY.birthSpace <= this.penCapacity(penForBirth));
        if (mate.length && foodAvailable && room && animal.stress < HUSBANDRY.stressedAbove && this.rand() < species.birthChance) { animal.pregnant = species.gestation; animal.pregnancyFatherId = (penForBirth?.breedingGoal === 'docility' ? mate.sort((a, b) => b.docility - a.docility)[0] : mate[0]).id; }
      }
    }
    for (const animal of animals) if (animal.health <= 0) recordDeath(animal, animal.deathCause || animal.lastDamageCause || 'injury');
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
