import { COGNITION, KNOWLEDGE, CROPS, LIFE, WEATHER, HUSBANDRY } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

const owns = (person, kind) => person.knowledge?.[kind]?.status === 'learned';

export const knowledgeSystem = {
  knows(person, kind) { return owns(person, kind); },

  observe(person) {
    const cells = [];
    for (let y = person.y - COGNITION.observationRadius; y <= person.y + COGNITION.observationRadius; y++) for (let x = person.x - COGNITION.observationRadius; x <= person.x + COGNITION.observationRadius; x++) {
      const cell = this.getCell(x, y);
      if (cell && distance(cell, person) <= COGNITION.observationRadius) cells.push(cell);
    }
    let wildfire = false;
    for (let y = person.y - COGNITION.fireObservationRadius; y <= person.y + COGNITION.fireObservationRadius; y++) for (let x = person.x - COGNITION.fireObservationRadius; x <= person.x + COGNITION.fireObservationRadius; x++) {
      if (this.getCell(x, y)?.hazard === 'fire' && distance(person, { x, y }) <= COGNITION.fireObservationRadius) wildfire = true;
    }
    const predator = this.nearby(this.animals, person, 5, animal => animal.health > 0 && ['wolf', 'dinosaur'].includes(animal.species))[0];
    if (predator && !person.threatMemory.some(event => event.kind === 'predator' && event.month === this.month)) this.rememberThreat(person, 'predator', predator);
    const seen = {
      wildfire,
      stone: cells.some(cell => cell.stoneDeposit > 0),
      regrowth: cells.some(cell => cell.lastBerryGrowthMonth === this.month),
      'animal-care': this.animals.some(animal => animal.enclosureId != null && animal.health > 0 && distance(animal, person) <= COGNITION.observationRadius),
      threat: this.observedThreat(person) > 0 || !!predator || this.village.fields.some(field => (field.damage || 0) > 0 && distance(field, person) <= COGNITION.observationRadius)
    };
    for (const [kind, rule] of Object.entries(KNOWLEDGE)) {
      if (!seen[rule.observation] || owns(person, kind)) continue;
      const record = person.knowledge[kind] ||= { status: 'observed', evidence: 0, confidence: 0, attempts: 0 };
      record.evidence++;
      record.confidence = clamp(record.evidence / rule.evidence, 0, 1);
      if (record.evidence === 1) this.log(`${person.id} 號村民觀察到${rule.name}相關現象。`, 'discovery', { actorId: person.id, knowledgeId: kind, x: person.x, y: person.y });
    }
  },

  researchOptions(person) {
    const reserve = this.storedNutrition() / Math.max(1, this.residents(this.village).length);
    const reserveDays = this.foodReserveDays(this.village);
    return Object.entries(KNOWLEDGE).filter(([kind, rule]) => {
      const record = person.knowledge[kind];
      return !owns(person, kind) && record?.evidence >= rule.evidence && Object.entries(rule.materials).every(([resource, amount]) => this.village[resource] >= amount);
    }).map(([kind, rule]) => {
      const record = person.knowledge[kind];
      const survival = clamp((COGNITION.safeHunger - person.hunger) / COGNITION.safeHunger, 0, 1);
      const surplus = clamp(reserve / COGNITION.foodReservePerPerson, 0, 1);
      const information = clamp(record.evidence / (rule.evidence * 2), 0, 1);
      const foodRisk = kind === 'farming' && !this.village.fields.length ? clamp((90 - reserveDays) / 90, 0, 1) * 0.3 : 0;
      const polity = this.polities.find(item => item.id === this.village.polityId);
      const learningCulture = ((polity?.traits.innovation ?? 50) - 50) / 500;
      const utility = survival * 0.3 + surplus * 0.25 + information * 0.2 + person.traits.curiosity * 0.25 - (rule.duration / 12) * 0.15 + foodRisk + learningCulture;
      return { kind, utility: Number(utility.toFixed(3)), reason: `證據 ${record.evidence}、每人儲糧 ${reserve.toFixed(1)} 營養` };
    }).sort((a, b) => b.utility - a.utility);
  },

  startExperiment(person, kind) {
    const rule = KNOWLEDGE[kind];
    const record = person.knowledge[kind];
    if (!rule || !record || record.evidence < rule.evidence || owns(person, kind) || person.plan || person.health < COGNITION.minimumHealth || person.hunger >= COGNITION.safeHunger) return false;
    if (this.storedNutrition() < this.residents(this.village).length * COGNITION.foodReservePerPerson) return false;
    if (Object.entries(rule.materials).some(([resource, amount]) => this.village[resource] < amount)) return false;
    if (distance(person, this.village) > (kind === 'husbandry' ? HUSBANDRY.siteRadius : COGNITION.experimentSiteRadius)) return false;
    const trialAnimal = kind === 'husbandry' ? this.animals.find(animal => animal.enclosureId != null && animal.health > 0 && distance(animal, person) <= COGNITION.observationRadius) : null;
    if (kind === 'husbandry' && (!trialAnimal || this.foodByType().grain < HUSBANDRY.feedGrain)) return false;
    for (const [resource, amount] of Object.entries(rule.materials)) this.village[resource] -= amount;
    person.plan = { kind, progress: 0, startedMonth: this.month, x: trialAnimal?.x ?? this.village.x, y: trialAnimal?.y ?? this.village.y, animalId: trialAnimal?.id ?? null, status: 'active', crop: kind === 'farming' ? { growth: 0, viability: 1 } : null };
    record.status = 'experimenting';
    record.attempts++;
    this.log(`${person.id} 號村民開始實驗${rule.name}。`, 'discovery', { actorId: person.id, knowledgeId: kind, x: person.x, y: person.y });
    return true;
  },

  advanceExperiment(person) {
    const plan = person.plan;
    if (!plan) return false;
    const rule = KNOWLEDGE[plan.kind];
    const trialAnimal = plan.kind === 'husbandry' ? this.animals.find(animal => animal.id === plan.animalId && animal.enclosureId != null && animal.health > 0) : null;
    if (plan.kind === 'husbandry' && !trialAnimal) { person.knowledge.husbandry.status = 'hypothesized'; person.knowledge.husbandry.evidence++; person.plan = null; this.log(`${person.id} 號村民的動物照護實驗因動物離開而中斷。`, 'discovery', { actorId: person.id, animalId: plan.animalId, knowledgeId: 'husbandry', outcome: 'failure' }); return false; }
    if (trialAnimal) { plan.x = trialAnimal.x; plan.y = trialAnimal.y; }
    if (person.hunger >= COGNITION.safeHunger || person.health < COGNITION.minimumHealth) {
      plan.status = 'paused';
      person.decision = { chosen: 'survival', reason: '飢餓或健康不允許繼續實驗', candidates: [] };
      return false;
    }
    if (distance(person, plan) > (trialAnimal ? COGNITION.observationRadius : COGNITION.experimentSiteRadius)) {
      this.moveToward(person, plan, 1);
      person.task = `返回${rule.name}實驗地`;
      return true;
    }
    if (plan.lastWorkedMonth === this.month) return false;
    if (trialAnimal && (distance(person, trialAnimal) > COGNITION.observationRadius || this.foodByType().grain < HUSBANDRY.feedGrain)) { plan.status = 'paused'; return false; }
    plan.status = 'active';
    plan.lastWorkedMonth = this.month;
    plan.progress++;
    person.hunger = clamp(person.hunger + rule.hungerCost, 0, LIFE.maximumHunger);
    if (trialAnimal) { const bait = this.takeFeed(HUSBANDRY.feedGrain); this.feedUsedThisMonth += bait; trialAnimal.hunger = Math.max(0, trialAnimal.hunger - HUSBANDRY.feedHungerRelief); trialAnimal.familiarity[person.id] = Math.min(100, (trialAnimal.familiarity[person.id] || 0) + HUSBANDRY.familiarityGainOnFeed); trialAnimal.stress = Math.max(0, trialAnimal.stress - HUSBANDRY.stressRecovery - Math.max(0, trialAnimal.familiarity[person.id]) / 25); }
    person.task = `實驗：${rule.name}`;
    person.decision = { chosen: `experiment:${plan.kind}`, reason: `已投入材料；進度 ${plan.progress}/${rule.duration}`, candidates: [] };
    if (plan.crop) {
      const ground = this.getCell(plan.x, plan.y);
      plan.crop.growth += WEATHER[this.weather].plant * clamp(ground.moisture / 60, 0, 1) * ground.fertility;
      if (ground.moisture < CROPS.minimumMoisture || ground.hazard) plan.crop.viability = Math.max(0, plan.crop.viability - 0.4);
    }
    if (plan.progress < rule.duration) return true;
    const cell = this.getCell(plan.x, plan.y);
    const environment = plan.kind === 'farming' ? clamp(cell.fertility * cell.moisture / 70, 0, 1) : 1;
    const chance = clamp(rule.baseChance * environment + person.knowledge[plan.kind].evidence * COGNITION.evidenceBonus, 0, 0.95);
    const cropViable = !plan.crop || (plan.crop.viability > 0.4 && plan.crop.growth >= CROPS.trialMinGrowth);
    const succeeded = cropViable && this.rand() < chance;
    if (succeeded) {
      person.knowledge[plan.kind] = { ...person.knowledge[plan.kind], status: 'learned', confidence: chance, learnedMonth: this.month, discovererId: person.id };
      if (plan.kind === 'farming') this.storeFood('grain', COGNITION.cultivationTrialFood * environment);
      this.log(`${person.id} 號村民完成${rule.name}實驗，掌握了這項方法。`, 'discovery', { actorId: person.id, knowledgeId: plan.kind, x: plan.x, y: plan.y, outcome: 'success' });
    } else {
      person.knowledge[plan.kind].status = 'hypothesized';
      person.knowledge[plan.kind].evidence += COGNITION.failureEvidence;
      this.log(`${person.id} 號村民的${rule.name}實驗失敗，留下可供下次嘗試的經驗。`, 'discovery', { actorId: person.id, knowledgeId: plan.kind, x: plan.x, y: plan.y, outcome: 'failure' });
    }
    person.plan = null;
    return true;
  },

  shareKnowledge() {
    for (const teacher of this.people) for (const kind of Object.keys(KNOWLEDGE)) {
      if (!owns(teacher, kind)) continue;
      const learner = this.nearby(this.people, teacher, COGNITION.communicationRadius, person => person.settlementId === teacher.settlementId && !owns(person, kind) && person.health > 0)[0];
      if (!learner || this.rand() >= COGNITION.teachingChance) continue;
      const record = learner.knowledge[kind] ||= { status: 'observed', evidence: 0, confidence: 0, attempts: 0 };
      record.evidence += 1;
      if (record.evidence >= KNOWLEDGE[kind].evidence + 1) {
        learner.knowledge[kind] = { ...record, status: 'learned', confidence: Math.min(1, teacher.knowledge[kind].confidence * 0.9), learnedMonth: this.month, teacherId: teacher.id };
        if (learner.plan?.kind === kind) learner.plan = null;
        this.log(`${teacher.id} 號村民將${KNOWLEDGE[kind].name}教給 ${learner.id} 號村民。`, 'discovery', { actorId: teacher.id, learnerId: learner.id, knowledgeId: kind });
      }
    }
  },

  refreshTechnology() {
    for (const kind of Object.keys(KNOWLEDGE)) {
      const exists = this.people.some(person => owns(person, kind));
      if (this.technology[kind] && !exists) this.log(`${KNOWLEDGE[kind].name}失傳了。`, 'loss', { knowledgeId: kind });
      this.technology[kind] = exists;
    }
  }
};
