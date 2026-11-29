import { ACTIONS, CROPS, DEVELOPMENT, FOOD, SOCIAL, TERRAIN, TREE, LAND, PRODUCTION } from '../../../rules/index.js';
import { distance } from '../math.js';

const average = (rows, key) => rows.length ? rows.reduce((sum, row) => sum + (row[key] || 0), 0) / rows.length : 0;

export const developmentSystem = {
  recordLocalEconomy() {
    for (const place of this.settlements) {
      place.economyHistory ||= [];
      place.economyHistory.push({ month: this.month, gather: place.gatherNutritionThisMonth || 0, hunt: place.huntNutritionThisMonth || 0, harvest: place.harvestNutritionThisMonth || 0, livestock: place.livestockNutritionThisMonth || 0, gatherLabor: place.gatherLaborThisMonth || 0, huntLabor: place.huntLaborThisMonth || 0, farmLabor: place.farmLaborThisMonth || 0, husbandryLabor: place.husbandryLaborThisMonth || 0, farmFoodInput: place.farmFoodInputThisMonth || 0, husbandryFoodInput: place.husbandryFoodInputThisMonth || 0, foodIn: place.foodInThisMonth || 0, eaten: place.eatenNutritionThisMonth || 0, waste: place.foodWasteThisMonth || 0 });
      place.economyHistory = place.economyHistory.slice(-PRODUCTION.historyMonths);
    }
  },
  developmentSite(place, kind) {
    const radius = kind === 'clear' ? DEVELOPMENT.clearingRadius : DEVELOPMENT.fieldSiteRadius;
    const occupied = new Set([...place.fields, ...place.houses, ...place.construction, ...place.penConstruction, ...place.defenseProjects, ...place.development.projects].map(item => `${item.x},${item.y}`));
    for (const pen of this.allPens()) for (const tile of pen.cells || []) occupied.add(`${tile.x},${tile.y}`);
    const rivals = this.settlements.filter(other => other !== place);
    const candidates = this.nearbyCells(place, radius, cell => {
      if (!['grass', 'valley', 'forest'].includes(cell.terrain) || cell.hazard || cell.barrier || cell.settlement || occupied.has(`${cell.x},${cell.y}`)) return false;
      if (cell.ownerSettlementId && cell.ownerSettlementId !== place.id || rivals.some(other => distance(other, cell) < 9)) return false;
      return kind === 'clear' ? !!cell.tree && cell.tree.size >= TREE.minimumChopSize : kind === 'prepare' ? !cell.tree && cell.stoneDeposit > 0 : !cell.tree && cell.stoneDeposit < 5 && (cell.terrain === 'grass' || cell.terrain === 'valley');
    });
    candidates.sort((a, b) => (b.fertility * b.moisture - a.fertility * a.moisture) - (distance(b, place) - distance(a, place)) * 2);
    return candidates.find(cell => this.pathStep(place, cell)) || null;
  },
  refreshDevelopmentPlans() {
    for (const place of this.settlements) this.withSettlement(place, () => {
      place.development ||= { projects: [], goal: '維持生存', needs: {}, jobs: {}, farm: {} };
      place.development.projects ||= [];
      for (const project of place.development.projects.filter(item => item.kind === 'farm' && item.progress === 0 && this.month - item.createdMonth > 12)) {
        place.wood += project.materials.wood; place.seeds += project.materials.seeds;
        this.log(`${place.name}取消長期無法動工的開墾案，材料回到聚落庫存。`, 'normal', { action: 'development-cancel', settlementId: place.id, projectId: project.id });
      }
      place.development.projects = place.development.projects.filter(item => !(item.kind === 'farm' && item.progress === 0 && this.month - item.createdMonth > 12));
      const residents = this.residents(place);
      const workers = residents.filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health >= DEVELOPMENT.workerHealthMinimum);
      const production = this.evaluateProduction(place);
      const recent = (place.economyHistory || []).slice(-DEVELOPMENT.historyMonths);
      const months = Math.max(1, recent.length);
      const eaten = average(recent, 'eaten');
      const harvest = average(recent, 'harvest');
      const livestock = average(recent, 'livestock');
      const farmYieldPerLabor = harvest / Math.max(1, average(recent, 'farmLabor'));
      const livestockYieldPerLabor = livestock / Math.max(1, average(recent, 'husbandryLabor'));
      const foodIn = average(recent, 'foodIn');
      const waste = average(recent, 'waste');
      const demand = Math.max(residents.length * DEVELOPMENT.expectedNutritionPerPerson, eaten * DEVELOPMENT.futurePopulationFactor);
      const reserve = this.storedNutrition();
      const reserveMonths = reserve / Math.max(1, demand);
      const otherIncome = Math.max(0, foodIn - harvest);
      const expectedField = place.fields.length && recent.length >= 4 && harvest > 0 ? Math.max(DEVELOPMENT.minimumFieldNutritionPerMonth, harvest / place.fields.length) : DEVELOPMENT.expectedFieldNutritionPerMonth;
      const projectedFarms = place.fields.reduce((sum, field) => sum + Math.max(0, field.viability) * (field.soil / 100) * expectedField, 0);
      const losses = place.fields.filter(field => (field.damage || 0) > 0 && this.month - (field.lastDamageMonth ?? -100) < 12).length;
      const targetFields = residents.length && workers.some(person => this.knows(person, 'farming')) ? Math.min(place.fields.length + DEVELOPMENT.maximumNewFieldsPerReview, Math.ceil(workers.length * 1.5), Math.ceil(Math.max(0, demand + waste - otherIncome) / Math.max(12, expectedField)) + (losses ? 1 : 0)) : 0;
      const plannedFields = place.development.projects.filter(project => project.kind === 'farm').length;
      const farmDeficit = Math.max(0, targetFields - place.fields.length - plannedFields);
      const housingShortage = Math.max(0, residents.length + 2 - this.housingCapacity() - place.construction.reduce((sum, site) => sum + (site.type === 'stone' ? 12 : site.type === 'wood' ? 8 : 4), 0));
      const storageShortage = Math.max(0, residents.length * 5 - this.storageCapacity());
      const feedShortage = Math.max(0, this.animals.filter(animal => animal.enclosureId != null && place.enclosures.some(pen => pen.id === animal.enclosureId)).length * 0.5 - this.foodByType().grain);
      const threats = this.logs.filter(event => event.month >= this.month - 12 && ['crop-damage', 'predator-attack', 'pen-attack'].includes(event.action) && distance(event, place) < 12).length + Math.max(0, Math.floor(((place.borderPressure || 0) - 40) / 20));
      const farmNeed = farmDeficit > 0 && reserveMonths < DEVELOPMENT.reserveMonths * 2 && projectedFarms + otherIncome < demand + waste && production.candidates.find(candidate => candidate.id === 'new-farm')?.feasible;
      let bottleneck = !residents.length ? '無居民' : reserveMonths < 1 && !place.fields.length ? '缺乏農田' : reserveMonths < 1 && losses ? '農田受損' : reserveMonths < 1 && place.fields.length >= workers.length * 1.5 ? '耕作人力不足' : reserveMonths < 1 && workers.length < residents.length * 0.45 ? '勞動力不足' : reserveMonths < 1 && storageShortage ? '糧食與倉儲不足' : reserveMonths < 1 ? '糧食產出不足' : housingShortage ? '住宅不足' : '可持續發展';
      const needs = { food: Math.max(0, demand - foodIn + waste), farm: farmNeed ? farmDeficit : 0, husbandry: place.enclosures.some(pen => this.penOccupancy(pen) >= 2) && reserveMonths >= 1.5 ? 1 : 0, feed: feedShortage, housing: housingShortage, storage: storageShortage, defense: threats, land: farmNeed && !this.developmentSite(place, 'farm') ? 1 : 0, resources: Math.max(0, 25 - place.wood), exploration: reserveMonths > DEVELOPMENT.colonizationReserveMonths ? 1 : 0 };
      const localPrey = this.animals.filter(animal => ['deer', 'boar'].includes(animal.species) && animal.enclosureId == null && animal.health > 0 && distance(animal, place) <= 12).length;
      needs.husbandry = workers.some(person => person.animalObservations >= 2) && (place.enclosures.some(pen => this.penOccupancy(pen) > 0 || this.withSettlement(place, () => this.penRestockProspect(pen))) || production.candidates.find(candidate => candidate.id === 'new-pasture')?.feasible) ? 1 : 0;
      const goal = reserveMonths < 1 ? '恢復糧食生產' : needs.farm ? '擴張農業' : needs.housing || needs.storage ? '改善住宅與倉儲' : needs.defense ? '保護聚落' : needs.husbandry ? '發展畜牧' : '累積儲備';
      Object.assign(place.development, { month: this.month, goal, bottleneck, needs, farm: { demand: Math.round(demand), actualConsumption: Math.round(eaten), harvest: Math.round(harvest), livestock: Math.round(livestock), otherIncome: Math.round(otherIncome), waste: Math.round(waste), gap: Math.round(demand + waste - harvest - otherIncome), expectedField: Math.round(expectedField), projected: Math.round(projectedFarms), reserveMonths: Number(reserveMonths.toFixed(1)), targetFields }, workforce: { adults: workers.length, available: workers.filter(person => !person.longTask && !person.expeditionId && !person.plan && person.hunger < DEVELOPMENT.workerHungerLimit).length } });
      place.development.production = { farmYieldPerLabor: Number(farmYieldPerLabor.toFixed(1)), livestockYieldPerLabor: Number(livestockYieldPerLabor.toFixed(1)), preferred: production.strategy };
      place.development.colony = this.colonyReadiness(place);
      place.development.needs.colony = place.development.colony.ready ? 1 : 0;
      if (place.development.colony.ready && !place.development.needs.farm && reserveMonths >= DEVELOPMENT.colonizationReserveMonths) place.development.goal = '準備殖居';
      if (needs.farm && !place.development.projects.some(project => project.kind === 'farm')) {
        const cell = this.developmentSite(place, 'farm');
        if (cell && place.wood >= CROPS.plotWoodCost && place.seeds >= CROPS.plotSeedCost) {
          place.wood -= CROPS.plotWoodCost; place.seeds -= CROPS.plotSeedCost;
          place.development.projects.push({ id: ++this.id, kind: 'farm', x: cell.x, y: cell.y, work: DEVELOPMENT.farmWorkDays, progress: 0, materials: { wood: CROPS.plotWoodCost, seeds: CROPS.plotSeedCost }, participants: [], createdMonth: this.month, expectedBenefit: Math.round(expectedField), status: 'active' });
          this.log(`${place.name}為補足糧食缺口，開始開墾 (${cell.x}, ${cell.y})。`, 'food', { action: 'development-start', kind: 'farm', settlementId: place.id, x: cell.x, y: cell.y });
        }
      }
      if (needs.land && !place.development.projects.some(project => project.kind === 'clear')) {
        const cell = this.developmentSite(place, 'clear');
        if (cell) place.development.projects.push({ id: ++this.id, kind: 'clear', x: cell.x, y: cell.y, work: DEVELOPMENT.clearingWorkDays, progress: 0, materials: {}, participants: [], createdMonth: this.month, expectedBenefit: Math.round(cell.fertility * 100), status: 'active' });
      }
      if (needs.land && !place.development.projects.some(project => project.kind === 'prepare')) {
        const cell = this.developmentSite(place, 'prepare');
        if (cell && place.wood >= LAND.preparationWood && place.thatch >= LAND.preparationThatch) {
          place.wood -= LAND.preparationWood; place.thatch -= LAND.preparationThatch;
          place.development.projects.push({ id: ++this.id, kind: 'prepare', x: cell.x, y: cell.y, work: Math.max(LAND.preparationWork, Math.ceil((cell.stoneDeposit - 4) / 2)), progress: 0, materials: { wood: LAND.preparationWood, thatch: LAND.preparationThatch }, participants: [], createdMonth: this.month, expectedBenefit: Math.round(cell.fertility * 50), status: 'active' });
        }
      }
      const available = workers.filter(person => !person.longTask && !person.expeditionId && !person.plan && person.hunger < DEVELOPMENT.workerHungerLimit);
      const maxBuilders = Math.max(1, Math.floor(available.length * (reserveMonths < 1 ? DEVELOPMENT.shortageWorkerShare : DEVELOPMENT.normalWorkerShare)));
      const jobs = {};
      const maintenanceFarmer = available.find(person => this.knows(person, 'farming') && place.fields.some(field => field.phase === 'ripe'));
      if (maintenanceFarmer) jobs[maintenanceFarmer.id] = 'farm';
      const maintenanceKeeper = available.find(person => !jobs[person.id] && person.animalObservations >= 2 && place.enclosures.some(pen => this.penOccupancy(pen) > 0));
      if (maintenanceKeeper) jobs[maintenanceKeeper.id] = 'husbandry';
      const constructionSites = [...place.construction, ...place.penConstruction, ...place.defenseProjects];
      if (place.penConstruction.length) {
        const builder = available.find(person => !jobs[person.id] && place.penConstruction.some(site => distance(person, site) <= 12));
        if (builder) jobs[builder.id] = 'build';
      }
      for (const person of available.filter(person => !jobs[person.id] && distance(person, place) <= DEVELOPMENT.fieldSiteRadius).sort((a, b) => b.traits.patience - a.traits.patience)) {
        if (Object.values(jobs).filter(job => job === 'project').length >= maxBuilders) break;
        if (place.development.projects.some(project => project.kind !== 'farm' || this.knows(person, 'farming'))) jobs[person.id] = 'project';
      }
      for (const person of available.filter(person => !jobs[person.id] && constructionSites.some(site => distance(person, site) <= 12)).sort((a, b) => b.traits.patience - a.traits.patience)) {
        if (Object.values(jobs).filter(job => job === 'project' || job === 'build').length >= maxBuilders) break;
        jobs[person.id] = 'build';
      }
      if (needs.husbandry) {
        const keeperLimit = production.strategy === 'husbandry' ? Math.min(Math.max(1, place.enclosures.length), Math.max(1, Math.floor(available.length * 0.25))) : 1;
        const extraKeepers = Math.max(0, keeperLimit - Object.values(jobs).filter(role => role === 'husbandry').length);
        for (const keeper of available.filter(person => !jobs[person.id] && person.animalObservations >= 2).slice(0, extraKeepers)) jobs[keeper.id] = 'husbandry';
      }
      if (place.wood < CROPS.plotWoodCost + 4 && (needs.farm || workers.some(person => this.knows(person, 'farming'))) && this.nearbyCells(place, 14, cell => cell.tree?.size >= TREE.minimumChopSize).length) {
        const timberWorker = available.find(person => !jobs[person.id] && person.hunger < 60);
        if (timberWorker) jobs[timberWorker.id] = 'resources';
      }
      production.experimentCredit = Math.min(2, production.experimentCredit + Math.max(0, available.length - Object.keys(jobs).length) * PRODUCTION.explorationLaborBudgetRatio);
      if (production.reserveDays >= PRODUCTION.explorationMinFoodReserveDays && production.experimentCredit >= 1 && place.penConstruction.length < PRODUCTION.maxProductionExperiments && production.candidates.find(candidate => candidate.id === 'new-pasture')?.feasible && !place.enclosures.length) {
        const experimenter = available.find(person => !jobs[person.id] && person.animalObservations >= 2);
        if (experimenter) { jobs[experimenter.id] = 'husbandry'; production.experimentCredit -= 1; }
      }
      let farmersAssigned = 0;
      const farmWorkerLimit = Math.min(Math.ceil(place.fields.length / 3), Math.ceil(available.length * 0.65));
      for (const person of available) if (!jobs[person.id]) {
        const farmNeeded = place.fields.length && reserveMonths < DEVELOPMENT.reserveMonths && farmersAssigned < farmWorkerLimit && this.knows(person, 'farming');
        jobs[person.id] = farmNeeded ? 'farm' : needs.husbandry && person.animalObservations >= 2 && Object.values(jobs).filter(role => role === 'husbandry').length < Math.max(1, Math.ceil(place.enclosures.length / 2)) ? 'husbandry' : needs.food ? 'hunt' : 'resources';
        if (farmNeeded) farmersAssigned++;
      }
      if (reserveMonths < 0.5 && place.fields.length) {
        const urgentLimit = Math.max(Math.ceil(place.fields.length / 3), Math.ceil(residents.length * 0.5));
        for (const person of workers.filter(person => this.knows(person, 'farming') && person.hunger < ACTIONS.farm.maximumWorkerHunger && !person.longTask && !person.expeditionId && !person.plan).sort((a, b) => a.hunger - b.hunger)) {
          if (Object.values(jobs).filter(role => role === 'farm').length >= urgentLimit) break;
          if (!jobs[person.id] || jobs[person.id] === 'hunt' || jobs[person.id] === 'resources') jobs[person.id] = 'farm';
        }
      }
      place.development.jobs = jobs;
      place.development.workforce.roles = Object.values(jobs).reduce((counts, role) => { counts[role] = (counts[role] || 0) + 1; return counts; }, {});
    });
  },
  workDevelopment(person) {
    const place = this.village;
    if (place.development?.jobs?.[person.id] !== 'project' || person.hunger >= DEVELOPMENT.workerHungerLimit || person.longTask || person.expeditionId) return false;
    const project = place.development.projects.find(item => item.status === 'active' && (item.kind !== 'farm' || this.knows(person, 'farming')) && (item.workers || 0) < Math.max(1, Math.ceil(this.residents(place).length * DEVELOPMENT.normalWorkerShare)));
    if (!project) return false;
    if (this.cargoAmount(person) >= 12) { this.moveToward(person, place, 1); this.deliverCargo(person); person.task = '運送工程物資'; return true; }
    for (let step = 0; step < 3 && distance(person, project) > 1; step++) this.moveToward(person, project, 1);
    if (distance(person, project) > 1) { person.onExpedition = true; person.task = '前往共同工程'; return true; }
    if (project.kind === 'clear') {
      const cell = this.getCell(project.x, project.y);
      if (cell?.tree && this.cargoAmount(person) < 12) this.chopTree(person, cell);
      if (!cell?.tree) project.progress = project.work;
    } else if (project.kind === 'prepare') {
      const cell = this.getCell(project.x, project.y);
      if (this.cargoAmount(person) >= 12) { this.moveToward(person, place, 1); this.deliverCargo(person); person.task = '運送石材'; return true; }
      if (cell?.stoneDeposit > 0) { cell.stoneDeposit = Math.max(0, cell.stoneDeposit - 2); this.packCargo(person, 'stone', 1); }
      project.progress++; person.hunger += ACTIONS.openFarmPlot.hungerCost / project.work; person.task = '整備土地';
    } else { project.progress++; person.hunger += ACTIONS.openFarmPlot.hungerCost / project.work; person.task = '共同開墾農田'; }
    this.recordLandActivity(project.x, project.y, place.id, LAND.workGain, project.kind === 'farm' ? 'preparing' : null);
    project.workers = (project.workers || 0) + 1;
    person.onExpedition = project.progress < project.work;
    if (!project.participants.includes(person.id)) project.participants.push(person.id);
    return true;
  },
  finishDevelopmentProjects() {
    const place = this.village;
    if (!place.development?.projects) return;
    for (const project of place.development.projects.filter(item => item.progress >= item.work)) {
      for (const id of project.participants) { const person = this.people.find(item => item.id === id); if (person) person.onExpedition = false; }
      if (project.kind === 'farm') {
        const cell = this.getCell(project.x, project.y);
        if (cell && !cell.tree && !cell.barrier) {
          place.fields.push({ id: project.id, x: cell.x, y: cell.y, phase: 'growing', age: 0, growth: 0, viability: 1, damage: 0, lastDamageMonth: null, care: 0, soil: Math.round(cell.fertility * 100), managerId: project.participants[0] ?? null, ownerId: place.polityId, managingSettlementId: place.id, lastUsedTime: this.month, lastMaintainedTime: this.month, condition: 100, occupancy: 1, abandonmentStatus: 'managed', repairCost: 0, reuseValue: DEVELOPMENT.expectedFieldNutritionPerMonth });
          place.farmPlots = place.fields.length;
          cell.landPreparation = 100; cell.development = Math.max(cell.development || 0, 60); cell.landUse = 'farm'; cell.ownerSettlementId = place.id;
        } else { place.wood += project.materials.wood; place.seeds += project.materials.seeds; }
      } else if (project.kind === 'prepare') {
        const cell = this.getCell(project.x, project.y);
        if (cell && cell.stoneDeposit < 5) { cell.landPreparation = 100; cell.development = Math.max(cell.development || 0, 20); if (cell.terrain === 'hill') { cell.terrain = 'grass'; this.markTopologyChanged(); } }
      } else if (project.kind === 'clear') {
        const cell = this.getCell(project.x, project.y);
        if (cell && !cell.tree) { cell.landPreparation = Math.max(cell.landPreparation || 0, 65); cell.development = Math.max(cell.development || 0, 15); if (cell.terrain === 'forest') { cell.terrain = 'grass'; this.markTopologyChanged(); } }
      }
      this.log(`${place.name}完成${project.kind === 'farm' ? '農田開墾' : '土地清理'}，參與 ${project.participants.length} 人。`, 'normal', { action: 'development-complete', kind: project.kind, settlementId: place.id, x: project.x, y: project.y });
    }
    place.development.projects = place.development.projects.filter(item => item.progress < item.work);
  }
};
