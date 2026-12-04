import { TERRAIN, LIFE, HUMAN, ANIMAL, SPECIES, WEATHER, CLIMATE, PLANTS, TREE, EVENTS, ACTIONS, STORAGE, HOUSE, BUILDINGS, DAY, SOCIAL, HUSBANDRY, CIVILIZATION } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const peopleSystem = {
  makePerson(x, y, age = 0, sex = this.rand() < 0.5 ? 'f' : 'm') {
    const id = ++this.id;
    return { id, x, y, age, sex, hunger: HUMAN.initialHungerMin + this.rand() * HUMAN.initialHungerRandom, health: HUMAN.initialHealth, injury: 0, disease: 0, pregnant: 0, cooldown: 0, nutritionHistory: [], skills: {}, homeId: null, temporaryShelterId: null, householdId: null, motherId: null, fatherId: null, caregiverId: null, partnerId: null, pregnancyFatherId: null, lastConceptionContactDay: -1, socialNeed: 12, knownPeople: [], animalObservations: 0, threatMemory: [], husbandryFailures: [], settlementId: this.village?.id ?? null, expeditionId: null, conflictId: null, conflictRations: [], exploration: {}, cargo: [], riskTolerance: ((id * 37 + this.seed * 11) % 100) / 100, longTask: null, relocationCooldownUntil: 0, lastSocialContactDay: -1, sheltered: false, outsideNights: 0, onExpedition: false, lastHuntMonth: -1, task: '探索', traits: { curiosity: this.rand(), patience: this.rand() }, knowledge: {}, plan: null, decision: null, ...this.biologyState() };
  },

  updatePeople() {
    const newborn = [];
    const people = this.people;
    const primary = this.village;
    this.assignHomes();
    for (const person of people) {
      if (person.health <= 0) continue;
      this.village = this.settlementOf(person);
      person.onExpedition = false;
      person.age++;
      person.nutritionHistory ??= [];
      person.nutritionHistory.push(person.hunger < 55 && person.health > 55);
      if (person.nutritionHistory.length > CIVILIZATION.population.minimumNutritionMonths) person.nutritionHistory.shift();
      if (person.age >= SOCIAL.independentAgeMonths && person.temporaryShelterId != null && person.homeId == null) person.temporaryShelterId = null;
      person.cooldown = Math.max(0, person.cooldown - 1);
      person.hunger = clamp(person.hunger + HUMAN.monthlyHunger + (this.weather === 'cold' ? HUMAN.coldExtraHunger : 0), 0, LIFE.maximumHunger);
      if (person.disease > 0) { person.disease--; person.health -= LIFE.diseaseDamageMin + this.rand() * LIFE.diseaseDamageRandom; person.task = '生病'; }
      if (person.injury > 0) { person.health -= person.injury * LIFE.woundDamagePerPoint; person.injury = Math.max(0, person.injury - LIFE.woundHealingPerMonth); }
      const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
      if (temperature < CLIMATE.safeTemperatureMin && !(this.knows(person, 'fire') && person.sheltered)) person.health -= CLIMATE.coldHealthDamage;
      if (temperature > CLIMATE.safeTemperatureMax) person.health -= CLIMATE.heatHealthDamage;
      const cell = this.getCell(person.x, person.y);
      const dinosaur = this.nearby(this.animals, person, HUMAN.dinosaurFleeRadius, a => a.species === 'dinosaur')[0];
      const house = this.shelterOf(person);
      this.deliverCargo(person);
      this.observe(person);
      if (this.nearby(this.animals, person, 5, animal => (animal.species === 'deer' || animal.species === 'boar') && animal.health > 0).length) person.animalObservations++;
      const researchOptions = this.researchOptions(person);
      person.decision = { chosen: null, reason: '', candidates: researchOptions };
      const lowNutrition = this.storedNutrition() < this.residents(this.village).length * STORAGE.shortageNutritionPerPerson;
      const huntTarget = lowNutrition ? this.nearby(this.animals, person, ACTIONS.hunt.scoutRadius, a => (a.species === 'deer' || a.species === 'boar') && a.health > 0 && a.enclosureId == null && a.ledById == null).sort((a, b) => distance(a, person) - distance(b, person))[0] : null;
      if (cell.hazard === 'fire') { person.health -= EVENTS.fire.humanDamagePerMonth; person.injury += 8; person.task = '逃離野火'; this.flee(person, cell); }
      else if (cell.hazard === 'flood') { person.health -= EVENTS.flood.humanDamagePerMonth; person.task = '躲避洪水'; this.moveToward(person, this.village, 1); }
      else if (dinosaur) { this.flee(person, dinosaur); person.hunger += ACTIONS.walk.hungerCost; person.task = '逃離恐龍'; }
      else if (person.age < SOCIAL.childWorkAgeMonths) {
        const caregiver = this.people.find(other => other.id === person.caregiverId && other.health > 0);
        if (person.hunger > ACTIONS.eatStoredFood.seekWhenHungerAbove && house && distance(person, house) <= ACTIONS.eatStoredFood.houseReach) this.eatStoredFood(person);
        else if (caregiver && distance(person, caregiver) > 1) this.moveToward(person, caregiver, 1);
        person.task = '接受照護';
      }
      else if (person.conflictId != null && this.conflicts.some(conflict => conflict.id === person.conflictId && conflict.status === 'active')) { person.onExpedition = true; person.task = '邊境防衛'; }
      else if (this.cargoAmount(person) >= 6 && distance(person, this.village) > 1) { this.moveToward(person, this.village, 1); person.task = '運送物資'; }
      else if (person.health < ACTIONS.rest.whenHealthBelow && person.hunger < ACTIONS.rest.maximumHunger) { person.health += ACTIONS.rest.healthRecovery; person.task = '休養'; }
      else if (person.expeditionId != null) { person.task = '遠征探索中'; }
      else if (person.supportId != null) { person.task = '運送聚落支援物資'; }
      else if (person.hunger > ACTIONS.eatStoredFood.seekWhenHungerAbove && house && this.totalFood() > 0 && distance(person, house) <= ACTIONS.eatStoredFood.houseReach) {
        this.eatStoredFood(person);
        const role = this.village.development?.jobs?.[person.id];
        if (role === 'farm' && this.village.fields.some(field => field.lastWorkedMonth !== this.month) && this.totalFood() < this.storageCapacity() * 0.9) this.farm(person);
        else if (role === 'husbandry' && person.animalObservations >= 2 && person.hunger < 55) this.manageHusbandry(person);
      } else if (person.hunger > ACTIONS.eatStoredFood.seekWhenHungerAbove && house && this.totalFood() > 0) {
        this.moveToward(person, house, 1); person.hunger += ACTIONS.walk.hungerCost; person.task = '前往房子進食';
      } else if (this.village.development?.jobs?.[person.id] === 'project' && this.village.development.projects.length) {
        person.task = '參與聚落共同工程';
      } else if (this.village.development?.jobs?.[person.id] === 'build' && (this.village.construction.length || this.village.penConstruction.length || this.village.defenseProjects.length)) {
        person.task = '聚落施工';
      } else if (this.village.development?.jobs?.[person.id] === 'husbandry' && person.animalObservations >= 2 && person.hunger < 55 && this.manageHusbandry(person)) {
        // A keeper follows up on pens, feed, captures, and breeding needs.
      } else if (this.village.development?.jobs?.[person.id] === 'farm' && this.village.fields.length && person.hunger < ACTIONS.farm.maximumWorkerHunger && distance(person, this.village) > ACTIONS.farm.workRadius) {
        this.moveToward(person, this.village, 1); person.onExpedition = true; person.task = '返回農田工作';
      } else if (this.village.development?.jobs?.[person.id] === 'farm' && this.village.fields.some(field => field.lastWorkedMonth !== this.month) && this.totalFood() < this.storageCapacity() * 0.9 && this.farm(person)) {
        // Assigned farmers maintain existing fields before optional tasks.
      } else if (this.village.development?.jobs?.[person.id] === 'hunt' && huntTarget && person.hunger < ACTIONS.hunt.maximumHunterHunger) {
        if (distance(person, huntTarget) <= ACTIONS.hunt.searchRadius) { this.hunt(person, huntTarget); person.lastHuntMonth = this.month; }
        else { for (let i = 0; i < ACTIONS.hunt.trackingSteps; i++) this.moveToward(person, huntTarget, 1); person.hunger += ACTIONS.walk.hungerCost * ACTIONS.hunt.trackingSteps; person.task = '追蹤獵物'; person.onExpedition = true; }
      } else if (person.plan && this.advanceExperiment(person)) {
        // Long-running experiments survive interruptions caused by hunger or danger.
      } else if (!person.plan && researchOptions[0]?.utility > 0.55 && this.startExperiment(person, researchOptions[0].kind) && this.advanceExperiment(person)) {
        // Evidence, spare food and materials make an experiment worthwhile.
      } else if (person.animalObservations >= 2 && person.hunger < 55 && this.manageHusbandry(person)) {
        // Feeding, construction and capture use physical food, materials and travel.
      } else if (this.knows(person, 'defense') && (this.repairDefense(person) || this.startDefenseProject(person))) {
        // Losses and observed attacks motivate physical barriers.
      } else if (this.knows(person, 'farming') && this.village.fields.some(field => field.lastWorkedMonth !== this.month) && this.totalFood() < this.storageCapacity() * 0.8 && distance(person, this.village) <= ACTIONS.farm.workRadius && person.hunger < ACTIONS.farm.maximumWorkerHunger) {
        this.farm(person);
      } else if (huntTarget && this.village.development?.jobs?.[person.id] !== 'resources' && (this.village.huntWorkersThisMonth || 0) < Math.max(ACTIONS.hunt.minimumHunters, Math.ceil(this.residents(this.village).length * ACTIONS.hunt.hunterFraction)) && person.hunger < ACTIONS.hunt.maximumHunterHunger) {
        this.huntWorkersThisMonth++;
        this.village.huntWorkersThisMonth = (this.village.huntWorkersThisMonth || 0) + 1;
        if (distance(person, huntTarget) <= ACTIONS.hunt.searchRadius) { this.hunt(person, huntTarget); person.lastHuntMonth = this.month; }
        else { for (let i = 0; i < ACTIONS.hunt.trackingSteps; i++) this.moveToward(person, huntTarget, 1); person.hunger += ACTIONS.walk.hungerCost * ACTIONS.hunt.trackingSteps; person.task = '追蹤獵物'; person.onExpedition = true; }
      } else if (this.village.wood >= HOUSE.repairWood && this.rand() < HOUSE.repairSelectionChance && this.repairHouse(person)) {
        // Damaged buildings are repaired before new construction.
      } else if (person.hunger < ACTIONS.buildShelter.maximumWorkerHunger && this.rand() < ACTIONS.buildShelter.selectionChance && this.buildShelter(person)) {
        // The action method checks housing demand and location.
      } else if (!this.village.development && this.knows(person, 'farming') && this.shouldExpandFarm() && person.hunger < ACTIONS.openFarmPlot.maximumWorkerHunger && this.rand() < ACTIONS.openFarmPlot.selectionChance && this.openFarmPlot(person)) {
        // Additional fields need both materials and a local worker.
      } else if (this.village.wood < 28 && (this.village.timberWorkersThisMonth || 0) < Math.max(1, Math.ceil(this.residents(this.village).length * 0.15)) && person.hunger < ACTIONS.chopTree.maximumWorkerHunger && this.nearbyCells(this.village, 14, tile => tile.tree?.size >= TREE.minimumChopSize).length) {
        const timber = this.nearbyCells(this.village, 14, tile => tile.tree?.size >= TREE.minimumChopSize).sort((a, b) => distance(a, person) - distance(b, person))[0];
        this.timberWorkersThisMonth++;
        this.village.timberWorkersThisMonth = (this.village.timberWorkersThisMonth || 0) + 1;
        if (distance(person, timber) === 0) this.chopTree(person, timber);
        else { this.moveToward(person, timber, 1); person.onExpedition = true; person.task = '尋找木材'; }
      } else if (this.village.stone < (this.village.wood >= BUILDINGS.wood.materials.wood && this.village.houses.some(home => home.type === 'wood') ? BUILDINGS.stone.materials.stone : 4) && this.storedNutrition() > this.residents(this.village).length * 8 && person.hunger < ACTIONS.gatherStone.maximumWorkerHunger && this.rand() < ACTIONS.gatherStone.dedicatedWorkerChance) {
        if (cell.terrain === 'hill' && cell.stoneDeposit >= ACTIONS.gatherStone.stonePerAction) {
          this.packCargo(person, 'stone', ACTIONS.gatherStone.stonePerAction);
          cell.stoneDeposit -= ACTIONS.gatherStone.stonePerAction;
          person.hunger += ACTIONS.gatherStone.hungerCost;
          person.task = '採石';
        } else {
          const hill = this.landCells().filter(c => (c.terrain === 'hill' || c.terrain === 'mountain') && c.stoneDeposit > 0).sort((a, b) => distance(a, person) - distance(b, person))[0];
          if (hill) { this.moveToward(person, hill, 1); person.onExpedition = true; }
          person.hunger += ACTIONS.walk.hungerCost;
          person.task = '尋找石材';
        }
      } else if (cell.tree && cell.tree.size >= TREE.minimumChopSize && this.village.wood < ACTIONS.chopTree.woodBelow && person.hunger < ACTIONS.chopTree.maximumWorkerHunger && this.rand() < ACTIONS.chopTree.selectionChance) {
        this.chopTree(person, cell);
      } else if (!cell.tree && TERRAIN[cell.terrain].canPlantTree && cell.moisture >= TREE.moistureMinimum && this.village.seeds >= ACTIONS.plantTree.minimumVillageSeeds && person.hunger < ACTIONS.plantTree.maximumWorkerHunger && this.rand() < ACTIONS.plantTree.selectionChance) {
        this.plantTree(person, cell);
      } else if (cell.berries > PLANTS.minimumForage || cell.thatch > 1) {
        this.forage(person, cell);
        if (this.rand() < ACTIONS.forage.wanderChance) {
          const home = this.homeOf(person);
          if (home && distance(person, home) > HUMAN.homeRadius && this.rand() < HUMAN.returnHomeChance) this.moveToward(person, home, 1);
          else this.wander(person);
          person.hunger += ACTIONS.walk.hungerCost;
        }
      } else {
        const foodCell = this.nearbyCells(person, PLANTS.searchRadius, c => c.berries > PLANTS.minimumSearch).sort((a, b) => b.berries - a.berries)[0];
        if (foodCell) { this.moveToward(person, foodCell); person.task = '尋找食物'; }
        else { this.wander(person); person.task = '探索'; }
        person.hunger += ACTIONS.walk.hungerCost;
      }
      person.hunger = clamp(person.hunger, 0, LIFE.maximumHunger);
      if (!person.decision.chosen) person.decision = { ...person.decision, chosen: person.task, reason: `生命 ${Math.round(person.health)}、飢餓 ${Math.round(person.hunger)}、儲糧 ${Math.round(this.storedNutrition())} 營養` };
      person.workX = person.x; person.workY = person.y;
      if (person.hunger >= LIFE.starvationAt) person.health -= LIFE.starvationDamage * (1 + (person.hunger - LIFE.starvationAt) / 50);
      else if (person.hunger < LIFE.healthyHungerBelow && person.disease === 0) person.health = clamp(person.health + LIFE.monthlyHealing, 0, LIFE.maximumHealth);
      if (person.age > HUMAN.oldAgeStarts) person.health -= LIFE.oldAgeDamage + (person.age - HUMAN.oldAgeStarts) * HUMAN.oldAgeDamageGrowth;
      if (person.health <= 0) continue;
      if (person.pregnant > 0 && --person.pregnant === 0) {
        const child = this.makePerson(person.x, person.y);
        child.settlementId = person.settlementId;
        child.motherId = person.id; child.fatherId = person.pregnancyFatherId; child.caregiverId = person.id; child.householdId = person.householdId;
        child.knownPeople = [person.id, person.pregnancyFatherId].filter(id => id != null);
        const motherHome = this.homeOf(person);
        if (motherHome && this.occupants(motherHome.id) + newborn.filter(baby => baby.homeId === motherHome.id).length + this.reservedBeds(motherHome.id) < BUILDINGS[motherHome.type].residents) child.homeId = motherHome.id;
        else child.temporaryShelterId = motherHome?.id ?? null;
        newborn.push(child);
        this.populationEvents.push({ kind: 'birth', settlementId: person.settlementId, personId: child.id });
        const household = this.households.find(group => group.id === child.householdId);
        if (household) household.memberIds.push(child.id);
        person.cooldown = HUMAN.recoveryMonths;
        person.pregnancyFatherId = null;
        this.births++;
      }
      if (person.sex === 'f' && person.age >= HUMAN.fertilityAgeMin && person.age < HUMAN.fertilityAgeMax && person.hunger < HUMAN.fertilityHungerBelow && person.health > HUMAN.fertilityHealthAbove && !person.pregnant && !person.cooldown) {
        const partner = this.eligibleConceptionPartner(person);
        const residents = this.residents(this.village);
        const adults = residents.filter(member => member.age >= SOCIAL.childWorkAgeMonths && member.health > 50).length;
        const dependents = residents.length - residents.filter(member => member.age >= SOCIAL.childWorkAgeMonths).length;
        const recent = (this.village.economyHistory || []).slice(-3);
        const produced = recent.reduce((sum, entry) => sum + entry.foodIn, 0);
        const consumed = recent.reduce((sum, entry) => sum + entry.eaten + entry.waste, 0);
        const reserveDays = this.foodReserveDays(this.village);
        const nutritionStable = person.nutritionHistory.length >= CIVILIZATION.population.minimumNutritionMonths && person.nutritionHistory.every(Boolean);
        const careCapacity = Math.max(1, adults * CIVILIZATION.population.careChildrenPerAdult);
        const supported = nutritionStable && dependents < careCapacity && (reserveDays >= 30 || recent.length >= 3 && produced >= consumed * 1.05 && reserveDays >= 12);
        const shelterFactor = this.homeOf(person) ? 1 : 0.5;
        if (partner && supported && this.rand() < CIVILIZATION.population.conceptionChance * shelterFactor) {
          person.pregnant = HUMAN.gestationMonths;
          person.pregnancyFatherId = partner.id;
          person.lastConceptionContactDay = this.relation(person, partner).lastContactDay;
          person.task = '準備迎接新生兒';
          this.log(`${person.id} 號村民與 ${partner.id} 號伴侶在近期接觸後懷孕。`, 'birth', { actorId: person.id, fatherId: partner.id, action: 'pregnancy' });
        }
      }
    }
    this.village = primary;
    const before = people.length;
    this.people = people.filter(p => p.health > 0);
    const deceased = people.filter(person => person.health <= 0);
    for (const person of deceased) {
      const cause = person.deathCause || (person.hunger >= LIFE.starvationAt ? 'starvation' : person.disease > 0 ? 'disease' : person.age > HUMAN.oldAgeStarts ? 'old-age' : person.injury > 0 ? 'injury' : 'other');
      this.populationEvents.push({ kind: 'death', settlementId: person.settlementId, cause, personId: person.id });
      this.onPersonDeath(person);
    }
    const died = before - this.people.length;
    this.peopleBornThisMonth = newborn.length;
    this.peopleDiedThisMonth = died;
    this.deaths += died;
    this.people.push(...newborn);
    this.assignHomes();
    if (newborn.length) this.log(`${newborn.length} 名新生兒誕生；村落人口來到 ${this.people.length} 人。`, 'birth');
    if (died) this.log(`${died} 名村民過世。`, 'loss');
  },

  spreadDisease() {
    for (const ill of this.people.filter(p => p.disease > 0)) {
      for (const person of this.nearby(this.people, ill, LIFE.diseaseSpreadRadius, p => p.disease === 0)) {
        if (this.rand() < LIFE.diseaseSpreadChance) person.disease = LIFE.diseaseDurationMin + Math.floor(this.rand() * LIFE.diseaseDurationRandom);
      }
    }
  },

  advanceDay() {
    const primary = this.village;
    this.assignHomes();
    if (this.day % 5 === 0) for (const animal of this.animals) {
      if (animal.health <= 0 || animal.enclosureId != null || animal.ledById != null) continue;
      if (animal.thirst >= 65) {
        const water = this.nearestDrinkSite(animal, 12);
        if (water) {
          if (distance(animal, water) > 0) this.moveToward(animal, water, 2);
          animal.task = '尋找水源';
          continue;
        }
      }
      if (animal.species === 'wolf') {
        const inhabited = this.settlements.find(place => distance(animal, place) <= ANIMAL.predatorAvoidSettlementRadius && this.residents(place).length > 0);
        if (inhabited) { this.flee(animal, inhabited); animal.task = '避開人煙'; continue; }
      }
      if (SPECIES[animal.species].prey) {
        const prey = this.nearby(this.animals, animal, SPECIES[animal.species].foodSearchRadius * 2, other => (other.species === 'deer' || other.species === 'boar') && other.health > 0 && other.enclosureId == null && other.ledById == null).sort((a, b) => distance(a, animal) - distance(b, animal))[0];
        if (prey && animal.hunger > ANIMAL.predatorHuntAbove) {
          if (distance(animal, prey) > 1) this.moveToward(animal, prey, 1);
          animal.task = '追蹤獵物';
          if (distance(animal, prey) <= 1 && this.absoluteDay() - (animal.lastHuntDay ?? -ANIMAL.predatorDailyAttackIntervalDays) >= ANIMAL.predatorDailyAttackIntervalDays) {
            animal.lastHuntDay = this.absoluteDay();
            this.attackPrey(animal, prey);
          }
        } else { this.wander(animal); animal.task = '尋找獵物'; }
      } else if (this.getCell(animal.x, animal.y).plants < ANIMAL.grassFoodMinimum) {
        const food = this.nearbyCells(animal, SPECIES[animal.species].foodSearchRadius, cell => cell.plants > ANIMAL.foodSearchMinimum).sort((a, b) => b.plants - a.plants)[0];
        if (food) this.moveToward(animal, food, 1); else this.wander(animal);
        animal.task = '尋找草地';
      }
    }
    for (const place of this.settlements) { for (const site of place.construction) site.workers = 0; for (const site of place.penConstruction) site.workers = 0; for (const site of place.defenseProjects) site.workers = 0; for (const site of place.development?.projects || []) site.workers = 0; }
    for (const person of this.people) {
      if (person.health <= 0) continue;
      this.village = this.settlementOf(person);
      if (person.age < SOCIAL.childWorkAgeMonths) continue;
      if (person.conflictId != null && this.conflicts.some(conflict => conflict.id === person.conflictId && conflict.status === 'active')) { person.onExpedition = true; continue; }
      if (person.expeditionId != null || person.supportId != null) continue;
      if (person.thirst >= 70 && !person.longTask) {
        const water = this.nearestDrinkSite(person);
        if (water && distance(person, water) > 0) {
          for (let step = 0; step < DAY.dayTravel && distance(person, water) > 0; step++) this.moveToward(person, water, 1);
          person.onExpedition = distance(person, this.village) > 2;
          person.task = '尋找水源';
          continue;
        }
      }
      if (person.task === '尋找水源' && person.thirst < 30) person.onExpedition = false;
      if (this.cargoAmount(person) > 0) {
        for (let step = 0; step < DAY.dayTravel && distance(person, this.village) > 1; step++) this.moveToward(person, this.village, 1);
        this.deliverCargo(person);
        person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger);
        continue;
      }
      if (person.longTask) continue;
      if (this.workDevelopment(person)) continue;
      const assignedRole = this.village.development?.jobs?.[person.id];
      if (this.village.development?.jobs?.[person.id] === 'farm' && distance(person, this.village) > ACTIONS.farm.workRadius) {
        for (let step = 0; step < DAY.dayTravel && distance(person, this.village) > ACTIONS.farm.workRadius; step++) this.moveToward(person, this.village, 1);
        person.onExpedition = distance(person, this.village) > ACTIONS.farm.workRadius;
        person.task = '返回農田工作';
        continue;
      }
      if ((!assignedRole || assignedRole === 'build') && this.workDefense(person)) continue;
      if (assignedRole === 'resources' && this.village.reuseTarget && (this.village.production?.reserveDays || 0) >= 60 && !this.cargoAmount(person)) {
        const target = this.village.reuseTarget;
        for (let step = 0; step < DAY.dayTravel && distance(person, target) > 1; step++) this.moveToward(person, target, 1);
        person.hunger = clamp(person.hunger + ACTIONS.walk.hungerCost, 0, LIFE.maximumHunger);
        person.onExpedition = distance(person, target) > 1;
        person.task = person.onExpedition ? '前往荒廢設施' : '勘查荒廢設施';
        if (!person.onExpedition) this.recordLandActivity(target.x, target.y, person.settlementId, 5, 'survey');
        continue;
      }
      if (person.onExpedition && !person.longTask) {
        if (person.task === '尋找木材') {
          const timber = this.nearbyCells(this.village, 14, tile => tile.tree?.size >= TREE.minimumChopSize).sort((a, b) => distance(a, person) - distance(b, person))[0];
          if (timber) {
            for (let step = 0; step < DAY.dayTravel && distance(person, timber) > 0; step++) this.moveToward(person, timber, 1);
            if (distance(person, timber) === 0) { this.chopTree(person, timber); person.onExpedition = false; }
          } else person.onExpedition = false;
          continue;
        }
        if (person.task === '尋找石材') {
          const hill = this.landCells().filter(cell => (cell.terrain === 'hill' || cell.terrain === 'mountain') && cell.stoneDeposit >= ACTIONS.gatherStone.stonePerAction).sort((a, b) => distance(a, person) - distance(b, person))[0];
          if (hill) {
            for (let step = 0; step < DAY.dayTravel && distance(person, hill) > 0; step++) this.moveToward(person, hill, 1);
            if (distance(person, hill) === 0) { hill.stoneDeposit -= ACTIONS.gatherStone.stonePerAction; this.packCargo(person, 'stone', ACTIONS.gatherStone.stonePerAction); person.hunger += ACTIONS.gatherStone.hungerCost; person.task = '採石'; person.onExpedition = false; }
          } else person.onExpedition = false;
          continue;
        }
        const prey = this.nearby(this.animals, person, ACTIONS.hunt.scoutRadius, animal => (animal.species === 'deer' || animal.species === 'boar') && animal.health > 0 && animal.enclosureId == null && animal.ledById == null).sort((a, b) => distance(a, person) - distance(b, person))[0];
        if (prey) {
          for (let step = 0; step < DAY.dayTravel && distance(person, prey) > ACTIONS.hunt.searchRadius; step++) this.moveToward(person, prey, 1);
          if (distance(person, prey) <= ACTIONS.hunt.searchRadius && person.lastHuntMonth !== this.month) { this.hunt(person, prey); person.lastHuntMonth = this.month; person.onExpedition = false; }
        } else person.onExpedition = false;
        continue;
      }
      const penSite = this.village.penConstruction.find(project => project.workers < HUSBANDRY.pen.workers && distance(person, project) <= (this.village.development?.jobs?.[person.id] === 'build' ? 12 : ACTIONS.buildShelter.workRadius));
      if (penSite && (!assignedRole || assignedRole === 'build') && person.hunger < ACTIONS.buildShelter.maximumWorkerHunger) {
        for (let step = 0; step < DAY.dayTravel && distance(person, penSite) > 1; step++) this.moveToward(person, penSite, 1);
        person.onExpedition = distance(person, penSite) > 1;
        if (distance(person, penSite) <= 1) { penSite.progress++; penSite.workers++; (penSite.participants ||= []).includes(person.id) || penSite.participants.push(person.id); person.hunger += ACTIONS.buildShelter.hungerCost / DAY.daysPerMonth; person.task = '施工：木柵圈'; }
        continue;
      }
      const site = this.village.construction.find(project => project.workers < BUILDINGS[project.type].workers && distance(person, project) <= (this.village.development?.jobs?.[person.id] === 'build' ? 12 : ACTIONS.buildShelter.workRadius));
      if (site && (!assignedRole || assignedRole === 'build') && person.hunger < ACTIONS.buildShelter.maximumWorkerHunger) {
        for (let step = 0; step < DAY.dayTravel && distance(person, site) > 1; step++) this.moveToward(person, site, 1);
        person.onExpedition = distance(person, site) > 1;
        if (distance(person, site) <= 1) { site.progress++; site.workers++; (site.participants ||= []).includes(person.id) || site.participants.push(person.id); person.hunger += ACTIONS.buildShelter.hungerCost / DAY.daysPerMonth; person.task = `施工：${BUILDINGS[site.type].name}`; }
      } else if (person.workX !== undefined && !['休養', '生病', '在房子進食'].includes(person.task)) {
        const target = { x: person.workX, y: person.workY };
        for (let step = 0; step < DAY.dayTravel && distance(person, target) > 0; step++) this.moveToward(person, target, 1);
      }
    }
    this.village = primary;
  },

  advanceNight() {
    const outsideTemperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season] - DAY.nightTemperatureDrop;
    for (const person of this.people) {
      if (person.health <= 0) continue;
      const expeditionCamp = person.expeditionId != null ? this.expeditions.find(team => team.id === person.expeditionId)?.camp : null;
      const home = expeditionCamp?.progress >= BUILDINGS.camp.work ? expeditionCamp : this.shelterOf(person);
      if (home && !person.onExpedition && (!person.longTask || person.longTask.status === 'paused')) for (let step = 0; step < DAY.nightTravel && distance(person, home) > 0; step++) this.moveToward(person, home, 1);
      person.sheltered = !!home && distance(person, home) <= 1;
      if (person.sheltered) {
        if (outsideTemperature + BUILDINGS[home.type].warmth < CLIMATE.safeTemperatureMin) person.health -= DAY.outdoorColdDamage * 0.5;
        else person.health = Math.min(LIFE.maximumHealth, person.health + DAY.indoorHealing);
      } else {
        person.outsideNights++;
        person.hunger = clamp(person.hunger + DAY.outdoorHunger, 0, LIFE.maximumHunger);
        if (outsideTemperature < CLIMATE.safeTemperatureMin) person.health -= DAY.outdoorColdDamage;
        if (person.age < SOCIAL.childCareAgeMonths) person.health -= SOCIAL.childOutdoorDamage;
        const predator = this.nearby(this.animals, person, 1, animal => SPECIES[animal.species].prey && animal.health > 0)[0];
        if (predator && this.rand() < DAY.outdoorPredatorAttackChance) { person.health -= DAY.outdoorPredatorDamage; person.injury += DAY.outdoorPredatorDamage * ANIMAL.preyWoundFraction; this.rememberThreat(person, 'attack', predator, DAY.outdoorPredatorDamage); this.log(`${SPECIES[predator.species].name}在夜間攻擊村民 #${person.id}。`, 'loss', { action: 'predator-attack', animalId: predator.id, actorId: person.id, x: person.x, y: person.y }); }
        if (!home && this.rand() < 0.1) this.wander(person);
      }
    }
  }
};
