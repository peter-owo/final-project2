import { BUILDINGS, HUMAN, SOCIAL, DAY } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

const relationKey = (a, b) => `${a}:${b}`;

export const socialSystem = {
  absoluteDay() { return this.month * DAY.daysPerMonth + this.day; },

  relation(a, b) { return this.relationships[relationKey(a.id, b.id)] || null; },

  knowsPerson(a, b) { return a.knownPeople.includes(b.id); },

  closeKin(a, b) {
    if (a.id === b.id || a.motherId === b.id || a.fatherId === b.id || b.motherId === a.id || b.fatherId === a.id) return true;
    return (a.motherId != null && a.motherId === b.motherId) || (a.fatherId != null && a.fatherId === b.fatherId);
  },

  usableHouse(house) { return house && house.health > 0 && !this.getCell(house.x, house.y)?.hazard; },

  occupants(houseId) { return this.people.filter(person => person.homeId === houseId).length; },

  reservedBeds(houseId, exceptPersonId = null) { return (this.settlements?.flatMap(place => place.reservations) || this.village.reservations).filter(reservation => reservation.houseId === houseId && reservation.personId !== exceptPersonId).length; },

  availableBed(house, exceptPersonId = null) { return this.usableHouse(house) && this.occupants(house.id) + this.reservedBeds(house.id, exceptPersonId) < BUILDINGS[house.type].residents; },

  residenceScore(person, house) {
    const partner = this.people.find(other => other.id === person.partnerId);
    const safety = clamp(house.health / BUILDINGS[house.type].health, 0, 1);
    const closeness = 1 - Math.min(1, distance(person, house) / 20);
    const partnerBenefit = partner?.homeId === house.id ? 0.45 : 0;
    return safety * 0.3 + closeness * 0.2 + BUILDINGS[house.type].warmth / 40 + partnerBenefit;
  },

  startRelocation(person) {
    if (person.longTask || person.age < SOCIAL.independentAgeMonths || this.absoluteDay() < person.relocationCooldownUntil) return false;
    const current = this.homeOf(person);
    const partner = this.people.find(other => other.id === person.partnerId);
    const partnerHome = partner && this.homeOf(partner);
    if (partner?.longTask?.type === 'relocate' && partner.longTask.targetId === current?.id) return false;
    const candidates = this.village.houses.filter(house => house.id !== current?.id && this.availableBed(house)).sort((a, b) => this.residenceScore(person, b) - this.residenceScore(person, a));
    let target = candidates[0];
    if (current && partnerHome && current.id !== partnerHome.id) {
      const common = [current, partnerHome].filter(house => this.availableBed(house)).sort((a, b) => (this.residenceScore(person, b) + this.residenceScore(partner, b)) - (this.residenceScore(person, a) + this.residenceScore(partner, a)))[0];
      if (common?.id === current.id) return false;
      if (common?.id === partnerHome.id) target = partnerHome;
    }
    if (!target) return false;
    const currentScore = current ? this.residenceScore(person, current) : -1;
    if (current && target.id !== partnerHome?.id && this.residenceScore(person, target) < currentScore + SOCIAL.relocationBenefitRequired) return false;
    this.village.reservations.push({ personId: person.id, houseId: target.id, createdDay: this.absoluteDay() });
    person.longTask = { id: ++this.id, type: 'relocate', targetId: target.id, x: target.x, y: target.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + SOCIAL.taskDays, status: 'active', progress: 0 };
    this.log(`${person.id} 號村民預約 ${target.id} 號房屋的床位並開始搬遷。`, 'social', { actorId: person.id, houseId: target.id, action: 'relocate-start' });
    return true;
  },

  finishRelocation(person) {
    const task = person.longTask;
    if (!task || task.type !== 'relocate') return false;
    const target = this.village.houses.find(house => house.id === task.targetId);
    const reserved = this.village.reservations.some(item => item.personId === person.id && item.houseId === task.targetId);
    if (!reserved || !this.usableHouse(target) || this.absoluteDay() > task.expiresDay) {
      this.cancelLongTask(person, '目標房屋或床位已失效');
      return false;
    }
    if (distance(person, target) > 1) return false;
    const oldHomeId = person.homeId;
    this.village.reservations = this.village.reservations.filter(item => item.personId !== person.id);
    person.homeId = target.id;
    person.longTask = null;
    person.relocationCooldownUntil = this.absoluteDay() + SOCIAL.relocationCooldownDays;
    person.onExpedition = false;
    this.log(`${person.id} 號村民從 ${oldHomeId ?? '野外'} 搬入 ${target.id} 號房屋。`, 'social', { actorId: person.id, oldHomeId, houseId: target.id, action: 'relocate-complete' });
    return true;
  },

  cancelLongTask(person, reason) {
    const task = person.longTask;
    if (!task) return;
    if (task.type === 'relocate') this.village.reservations = this.village.reservations.filter(item => item.personId !== person.id);
    if (task.type === 'leadAnimal') {
      const animal = this.animals.find(item => item.id === task.targetId);
      if (animal) {
        animal.ledById = null; animal.ledToPenId = null;
        const source = this.allPens().find(pen => pen.id === task.sourcePenId);
        if (source && this.penCells(source).some(cell => cell.x === animal.x && cell.y === animal.y) && this.penHasRoom(source)) animal.enclosureId = source.id;
      }
    }
    person.longTask = null;
    person.onExpedition = false;
    this.log(`${person.id} 號村民停止${{ relocate: '搬遷', meet: '會面', leadAnimal: '牽引動物', approachAnimal: '追蹤動物' }[task.type] || '長期任務'}：${reason}。`, 'social', { actorId: person.id, action: 'task-cancel', reason });
  },

  startMeeting(person) {
    if (person.longTask || person.plan || person.age < SOCIAL.childWorkAgeMonths || person.socialNeed < SOCIAL.seekNeed || person.hunger >= 60) return false;
    const known = this.people.filter(other => other.id !== person.id && person.knownPeople.includes(other.id) && other.health > 0);
    const candidates = known.filter(other => !this.closeKin(person, other) && (!person.partnerId ? other.sex !== person.sex && !other.partnerId && other.age >= HUMAN.fertilityAgeMin && other.age < HUMAN.fertilityAgeMax : other.id === person.partnerId));
    const target = (candidates.length ? candidates : known).sort((a, b) => distance(person, a) - distance(person, b))[0];
    if (target && distance(person, target) <= SOCIAL.contactRadius) return false;
    // Shared public meeting point prevents both agents from chasing each other's old residence.
    const meeting = this.village;
    person.longTask = { id: ++this.id, type: 'meet', targetId: target?.id ?? null, x: meeting.x, y: meeting.y, createdDay: this.absoluteDay(), expiresDay: this.absoluteDay() + SOCIAL.taskDays, status: 'active', progress: 0 };
    this.log(target ? `${person.id} 號村民打算在聚落中心與 ${target.id} 號村民相會。` : `${person.id} 號村民前往聚落中心尋找同伴。`, 'social', { actorId: person.id, targetId: target?.id ?? null, x: meeting.x, y: meeting.y, action: 'meet-plan' });
    return true;
  },

  recordContact(a, b) {
    const day = this.absoluteDay();
    if (this.relation(a, b) && day - this.relation(a, b).lastContactDay < SOCIAL.contactCooldownDays) return;
    for (const [source, target] of [[a, b], [b, a]]) {
      const key = relationKey(source.id, target.id);
      const first = !this.relationships[key];
      const relation = this.relationships[key] ||= { sourceId: source.id, targetId: target.id, familiarity: 0, trust: 0, contacts: 0, lastContactDay: -1 };
      if (relation.lastContactDay === day) continue;
      relation.familiarity = Math.min(100, relation.familiarity + SOCIAL.familiarityPerContact);
      relation.trust = Math.min(100, relation.trust + SOCIAL.trustPerContact);
      relation.contacts++;
      relation.lastContactDay = day;
      if (!source.knownPeople.includes(target.id)) source.knownPeople.push(target.id);
      source.socialNeed = Math.max(0, source.socialNeed - SOCIAL.contactNeedRelief);
      source.lastSocialContactDay = day;
      if (source.longTask?.type === 'meet' && (source.longTask.targetId === target.id || source.longTask.targetId == null)) {
        source.longTask.progress++;
        if (source.longTask.progress >= 4) { source.longTask = null; source.onExpedition = false; }
      }
      if (first) this.log(`${source.id} 號村民認識了 ${target.id} 號村民。`, 'social', { actorId: source.id, targetId: target.id, action: 'first-contact' });
    }
    this.tryPartner(a, b);
  },

  tryPartner(a, b) {
    if (a.partnerId || b.partnerId || a.sex === b.sex || this.closeKin(a, b) || a.age < HUMAN.fertilityAgeMin || b.age < HUMAN.fertilityAgeMin || a.age >= HUMAN.fertilityAgeMax || b.age >= HUMAN.fertilityAgeMax) return false;
    const ab = this.relation(a, b), ba = this.relation(b, a);
    if (!ab || !ba || ab.familiarity < SOCIAL.partnerFamiliarity || ba.familiarity < SOCIAL.partnerFamiliarity || ab.trust < SOCIAL.partnerTrust || ba.trust < SOCIAL.partnerTrust || this.rand() >= SOCIAL.partnerChancePerContact) return false;
    a.partnerId = b.id; b.partnerId = a.id;
    for (const previous of this.households) previous.memberIds = previous.memberIds.filter(id => id !== a.id && id !== b.id);
    this.households = this.households.filter(previous => previous.memberIds.length);
    const household = { id: ++this.id, memberIds: [a.id, b.id], formedMonth: this.month };
    this.households.push(household);
    a.householdId = household.id; b.householdId = household.id;
    this.log(`${a.id} 與 ${b.id} 號村民在多次接觸後成為伴侶。`, 'social', { actorId: a.id, targetId: b.id, householdId: household.id, action: 'partner' });
    return true;
  },

  eligibleConceptionPartner(person) {
    const partner = this.people.find(other => other.id === person.partnerId);
    if (!partner || partner.partnerId !== person.id || partner.sex !== 'm' || partner.age < HUMAN.fertilityAgeMin || partner.hunger >= HUMAN.mateHungerBelow || partner.health <= HUMAN.mateHealthAbove || this.closeKin(person, partner)) return null;
    const contact = this.relation(person, partner)?.lastContactDay ?? -1;
    if (contact < 0 || this.absoluteDay() - contact > SOCIAL.contactValidDays || contact <= person.lastConceptionContactDay) return null;
    return partner;
  },

  advanceSocialDay() {
    const primary = this.village;
    for (const person of this.people) {
      if (person.health <= 0) continue;
      this.village = this.settlementOf(person);
      if (person.expeditionId != null) { person.onExpedition = true; continue; }
      if (person.conflictId != null && this.conflicts.some(conflict => conflict.id === person.conflictId && conflict.status === 'active')) { person.onExpedition = true; continue; }
      person.socialNeed = clamp(person.socialNeed + SOCIAL.dailyNeedGain, 0, 100);
      if (person.longTask && this.absoluteDay() > person.longTask.expiresDay) this.cancelLongTask(person, '會面或搬遷期限已到');
      if (!person.longTask && !person.plan) {
        if (!person.homeId) this.startRelocation(person);
        if (!person.longTask) this.startMeeting(person);
        if (!person.longTask && person.partnerId) this.startRelocation(person);
      }
      const task = person.longTask;
      if (!task) continue;
      if (person.hunger >= 75 || person.health < 35) { task.status = 'paused'; person.onExpedition = false; continue; }
      task.status = 'active';
      if (task.type === 'leadAnimal') { person.onExpedition = true; this.advanceLeading(person); continue; }
      if (task.type === 'approachAnimal') { person.onExpedition = true; this.advanceApproach(person); continue; }
      if (task.type === 'carePen') { person.onExpedition = true; this.advancePenCare(person); continue; }
      person.onExpedition = true;
      if (task.type === 'meet' && task.targetId != null && !this.people.some(other => other.id === task.targetId)) { this.cancelLongTask(person, '相會對象已不在'); continue; }
      if (task.type === 'relocate' && !this.village.houses.some(house => house.id === task.targetId)) { this.cancelLongTask(person, '房屋已不存在'); continue; }
      if (distance(person, task) > 1) {
        for (let step = 0; step < SOCIAL.meetingTravel && distance(person, task) > 1; step++) this.moveToward(person, task, 1);
        person.onExpedition = true;
        person.task = task.type === 'meet' ? '前往會面地點' : '搬遷途中';
      } else if (task.type === 'relocate') this.finishRelocation(person);
    }
    this.village = primary;
    const buckets = new Map();
    for (const person of this.people) {
      if (person.health <= 0) continue;
      const key = `${person.x},${person.y}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(person);
    }
    for (const person of this.people) {
      if (person.health <= 0) continue;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        for (const other of buckets.get(`${person.x + dx},${person.y + dy}`) || []) {
          if (other.id > person.id && distance(person, other) <= SOCIAL.contactRadius) this.recordContact(person, other);
        }
      }
    }
  },

  onPersonDeath(person) {
    this.peopleArchive.push({ id: person.id, sex: person.sex, bornMonth: this.month - person.age, diedMonth: this.month, motherId: person.motherId, fatherId: person.fatherId, partnerId: person.partnerId });
    const place = this.settlementOf(person);
    place.reservations = place.reservations.filter(item => item.personId !== person.id);
    if (person.longTask?.type === 'leadAnimal') this.cancelLongTask(person, '牽引者死亡');
    for (const other of this.people) {
      if (other.partnerId === person.id) other.partnerId = null;
      if (other.knownPeople?.includes(person.id)) other.knownPeople = other.knownPeople.filter(id => id !== person.id);
      if (other.caregiverId === person.id) other.caregiverId = this.people.find(candidate => candidate.id !== person.id && candidate.id === other.fatherId && candidate.health > 0)?.id ?? null;
      if (other.longTask?.targetId === person.id && other.longTask.type === 'meet') this.cancelLongTask(other, '相會對象已死亡');
    }
    for (const household of this.households) household.memberIds = household.memberIds.filter(id => id !== person.id);
    this.households = this.households.filter(household => household.memberIds.length > 0);
    for (const [key, relation] of Object.entries(this.relationships)) if (relation.sourceId === person.id || relation.targetId === person.id) delete this.relationships[key];
  }
};
