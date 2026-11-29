import { DEFENSE, DEVELOPMENT, LIFE, SPECIES, DAY } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const defenseSystem = {
  rememberThreat(person, kind, position, amount = 1) {
    person.threatMemory ||= [];
    person.threatMemory.push({ kind, x: position.x, y: position.y, month: this.month, amount });
    person.threatMemory = person.threatMemory.filter(event => this.month - event.month <= DEFENSE.threatMemoryMonths).slice(-32);
  },
  observedThreat(person, kind = null) {
    return (person.threatMemory || []).filter(event => this.month - event.month <= DEFENSE.threatMemoryMonths && (!kind || event.kind === kind)).length;
  },
  damageFieldByAnimal(animal) {
    if (!['deer', 'boar'].includes(animal.species) || animal.enclosureId != null) return;
    const field = this.settlements.flatMap(place => place.fields).find(item => item.x === animal.x && item.y === animal.y && item.phase !== 'fallow');
    if (!field) return;
    const loss = DEFENSE.trampling + (animal.hunger > 20 ? DEFENSE.grazing : 0);
    field.viability = clamp(field.viability - loss, 0, 1);
    field.growth = Math.max(0, field.growth - loss);
    field.damage = (field.damage || 0) + loss;
    field.lastDamageMonth = this.month;
    if (animal.hunger > 20) animal.hunger = Math.max(0, animal.hunger - 2);
    const witnesses = this.people.filter(person => distance(person, field) <= 7);
    for (const person of witnesses) this.rememberThreat(person, 'crop-loss', field, loss);
    this.log(`${SPECIES[animal.species].name} #${animal.id} 踩踏並啃食 (${field.x}, ${field.y}) 的作物。`, 'loss', { action: 'crop-damage', animalId: animal.id, fieldId: field.id, x: field.x, y: field.y, amount: loss });
  },
  predatorEncounter(animal) {
    if (!SPECIES[animal.species].prey || animal.lastAttackDay === this.absoluteDay()) return;
    const victim = this.people.find(person => person.health > 0 && distance(person, animal) <= 1);
    if (victim && this.rand() < 0.2) {
      victim.health -= DEFENSE.animalDamage;
      victim.injury += DEFENSE.animalDamage * 0.3;
      animal.lastAttackDay = this.absoluteDay();
      this.rememberThreat(victim, 'attack', animal, DEFENSE.animalDamage);
      this.log(`${SPECIES[animal.species].name} #${animal.id} 攻擊村民 #${victim.id}。`, 'loss', { action: 'predator-attack', animalId: animal.id, actorId: victim.id, x: animal.x, y: animal.y });
      return;
    }
    const pen = this.allPens().find(item => this.penCells(item).some(cell => distance(cell, animal) <= 1));
    const captive = pen && this.animals.find(item => item.enclosureId === pen.id && item.health > 0);
    if (captive && this.rand() < 0.15) {
      pen.health -= DEFENSE.animalDamage;
      if (pen.health < 25) { captive.health -= DEFENSE.animalDamage; captive.injury += 2; captive.lastDamageCause = 'predator'; }
      animal.lastAttackDay = this.absoluteDay();
      for (const person of this.people.filter(item => distance(item, pen) <= 7)) this.rememberThreat(person, 'attack', pen, DEFENSE.animalDamage);
      this.log(`${SPECIES[animal.species].name} #${animal.id} 攻擊圍欄 #${pen.id}。`, 'loss', { action: 'pen-attack', animalId: animal.id, penId: pen.id, x: pen.x, y: pen.y });
    }
  },
  onEnterCell(agent) {
    if (!agent.species) { this.recordLandActivity(agent.x, agent.y, agent.settlementId, 0.12); return; }
    this.damageFieldByAnimal(agent);
    this.predatorEncounter(agent);
  },
  barrierAt(x, y) { return this.getCell(x, y)?.barrier || null; },
  defenseSite(kind, center) {
    const core = [...this.village.houses, ...this.village.fields, ...this.village.enclosures, this.village].filter(item => distance(item, this.village) <= 7);
    const west = Math.min(...core.map(item => item.x)) - 1, east = Math.max(...core.map(item => item.x)) + 1;
    const north = Math.min(...core.map(item => item.y)) - 1, south = Math.max(...core.map(item => item.y)) + 1;
    const ring = [];
    for (let x = west; x <= east; x++) { ring.push([x - center.x, north - center.y]); ring.push([x - center.x, south - center.y]); }
    for (let y = north + 1; y < south; y++) { ring.push([west - center.x, y - center.y]); ring.push([east - center.x, y - center.y]); }
    const offsets = kind === 'cropFence' || kind === 'houseBarrier' ? [[1, 0], [0, 1], [-1, 0], [0, -1]] : ring;
    for (const offset of offsets) {
      const x = center.x + offset[0];
      const y = center.y + offset[1];
      const cell = this.getCell(x, y);
      if (!cell || cell.terrain === 'water' || cell.ownerSettlementId && cell.ownerSettlementId !== this.village.id || cell.barrier || cell.tree || cell.settlement || this.village.defenseProjects.some(site => site.x === x && site.y === y) || this.village.houses.some(house => house.x === x && house.y === y) || this.village.fields.some(field => field.x === x && field.y === y)) continue;
      return cell;
    }
    return null;
  },
  startDefenseProject(person) {
    if (!this.knows(person, 'defense') || person.longTask || person.hunger > 55 || this.village.defenseProjects.length >= 2) return false;
    const cropLoss = this.observedThreat(person, 'crop-loss');
    const attacks = this.observedThreat(person, 'attack') + this.observedThreat(person, 'predator') + this.observedThreat(person, 'encroachment') + Math.max(0, Math.floor(((this.village.borderPressure || 0) - 40) / 20));
    if (cropLoss < DEFENSE.farmLossToAct && attacks < DEFENSE.attackToAct) return false;
    if ((this.village.development?.farm?.reserveMonths ?? 2) < DEVELOPMENT.defenseReserveMonths && attacks < 2) return false;
    const damagedField = this.village.fields.find(field => (field.damage || 0) > 0 && this.defenseSite('cropFence', field));
    if (!damagedField && attacks < DEFENSE.attackToAct) return false;
    let kind = cropLoss >= DEFENSE.farmLossToAct && damagedField ? 'cropFence' : attacks >= 3 ? 'wall' : 'houseBarrier';
    const center = kind === 'cropFence' ? damagedField : kind === 'houseBarrier' ? this.village.houses[0] : this.village;
    if (!center) return false;
    const site = this.defenseSite(kind, center);
    if (!site || distance(person, site) > 8) return false;
    const wallCount = this.landCells().filter(cell => cell.barrier?.settlementId === this.village.id && (cell.barrier.kind === 'wall' || cell.barrier.kind === 'gate')).length;
    if (kind === 'wall' && wallCount === 0) kind = 'gate';
    const rule = DEFENSE.kinds[kind];
    const avoidedLoss = cropLoss * 5 + attacks * 12;
    const cost = rule.wood + rule.thatch * 0.5 + rule.stone * 2 + DEFENSE.projectWork / 4 + DEFENSE.wearPerMonth;
    if (avoidedLoss < cost) return false;
    if (this.village.wood < rule.wood || this.village.thatch < rule.thatch || this.village.stone < rule.stone) return false;
    this.village.wood -= rule.wood; this.village.thatch -= rule.thatch; this.village.stone -= rule.stone;
    this.village.defenseProjects.push({ id: ++this.id, kind, x: site.x, y: site.y, progress: 0, work: DEFENSE.projectWork, materials: { wood: rule.wood, thatch: rule.thatch, stone: rule.stone }, expectedBenefit: avoidedLoss, participants: [], workers: 0, settlementId: this.village.id });
    this.log(`${person.id} 號村民因觀察到損失，開始建造${rule.name}。`, 'defense', { action: 'defense-start', actorId: person.id, projectId: this.id, kind, x: site.x, y: site.y });
    return true;
  },
  workDefense(person) {
    const project = this.village.defenseProjects.find(site => site.workers < DEFENSE.projectWorkers && distance(person, site) <= 20);
    if (!project || person.hunger >= 65) return false;
    for (let step = 0; step < DAY.dayTravel && distance(person, project) > 1; step++) this.moveToward(person, project, 1);
    if (distance(person, project) <= 1) { project.progress++; project.workers++; (project.participants ||= []).includes(person.id) || project.participants.push(person.id); person.hunger = clamp(person.hunger + DEFENSE.workerHunger, 0, LIFE.maximumHunger); person.task = `施工：${DEFENSE.kinds[project.kind].name}`; }
    else person.task = '前往防禦工地';
    return true;
  },
  finishDefenseProjects() {
    for (const project of this.village.defenseProjects.filter(site => site.progress >= DEFENSE.projectWork)) {
      const cell = this.getCell(project.x, project.y);
      if (cell && cell.terrain !== 'water') { cell.barrier = { id: project.id, kind: project.kind, health: DEFENSE.kinds[project.kind].health, settlementId: project.settlementId }; this.markTopologyChanged(); }
      this.log(`${DEFENSE.kinds[project.kind].name}在 (${project.x}, ${project.y}) 完工。`, 'defense', { action: 'defense-complete', barrierId: project.id, kind: project.kind, x: project.x, y: project.y });
    }
    this.village.defenseProjects = this.village.defenseProjects.filter(site => site.progress < DEFENSE.projectWork);
  },
  updateDefenses() {
    for (const cell of this.landCells()) {
      const barrier = cell.barrier;
      if (!barrier) continue;
      barrier.health -= DEFENSE.wearPerMonth + (cell.hazard === 'fire' ? 15 : 0) + (cell.hazard === 'flood' ? 10 : 0);
      if (barrier.health <= 0) { cell.barrier = null; this.markTopologyChanged(); this.log(`(${cell.x}, ${cell.y}) 的防禦工事損毀，出現缺口。`, 'loss', { action: 'barrier-destroyed', x: cell.x, y: cell.y, barrierId: barrier.id }); }
    }
  },
  repairDefense(person) {
    const cell = this.landCells().find(item => item.barrier?.settlementId === this.village.id && item.barrier.health < DEFENSE.kinds[item.barrier.kind].health * 0.45 && distance(item, person) <= 2);
    if (!cell || this.village.wood < 1) return false;
    this.village.wood--;
    cell.barrier.health = Math.min(DEFENSE.kinds[cell.barrier.kind].health, cell.barrier.health + 20);
    person.hunger = clamp(person.hunger + 2, 0, LIFE.maximumHunger);
    person.task = '修補防禦缺口';
    this.log(`${person.id} 號村民修補 (${cell.x}, ${cell.y}) 的防禦工事。`, 'defense', { action: 'defense-repair', actorId: person.id, x: cell.x, y: cell.y });
    return true;
  }
};
