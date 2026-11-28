import { FRONTIER, LIFE, SOCIAL, KNOWLEDGE } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const frontierSystem = {
  takeExpeditionFood(place, amount) {
    let left = amount;
    const packed = [];
    for (const batch of place.storage) {
      if (left <= 0) break;
      const taken = Math.min(left, batch.amount);
      if (taken > 0) { packed.push({ type: batch.type, amount: taken, quality: batch.quality, month: batch.month }); batch.amount -= taken; left -= taken; }
    }
    place.storage = place.storage.filter(batch => batch.amount > 0.0001);
    return packed;
  },
  planExpeditions() {
    for (const place of this.settlements) {
      if (this.expeditions.some(team => team.originId === place.id && ['outbound', 'camping', 'returning'].includes(team.status))) continue;
      const residents = this.residents(place).filter(person => person.health > 65 && person.hunger < 55 && person.age >= SOCIAL.childWorkAgeMonths && !person.expeditionId && !person.longTask && !person.plan && !person.cargo?.length && distance(person, place) < 7);
      if (residents.length < FRONTIER.minimumOriginResidents || place.wood < FRONTIER.wood + 4 || place.thatch < FRONTIER.thatch || place.seeds < FRONTIER.seeds || place.storage.reduce((sum, batch) => sum + batch.amount, 0) < FRONTIER.foodUnits + residents.length * 0.4 || this.rand() >= FRONTIER.planningChancePerMonth) continue;
      const willing = residents.filter(person => person.traits.curiosity >= FRONTIER.minimumCuriosity && person.riskTolerance >= FRONTIER.minimumRiskTolerance).sort((a, b) => b.traits.curiosity - a.traits.curiosity).slice(0, FRONTIER.teamSize);
      if (willing.length < 2) continue;
      const possible = this.nearbyCells(place, FRONTIER.targetDistanceMax, cell => distance(cell, place) >= FRONTIER.targetDistanceMin && !this.settlements.some(other => distance(other, cell) < 12));
      if (!possible.length) continue;
      const target = possible[Math.floor(this.rand() * possible.length)];
      const packed = this.takeExpeditionFood(place, FRONTIER.foodUnits);
      place.wood -= FRONTIER.wood; place.thatch -= FRONTIER.thatch; place.seeds -= FRONTIER.seeds;
      const team = { id: ++this.id, originId: place.id, coordinatorId: willing[0].id, memberIds: willing.map(person => person.id), target: { x: target.x, y: target.y }, provisions: packed, wood: FRONTIER.wood, thatch: FRONTIER.thatch, seeds: FRONTIER.seeds, status: 'outbound', startedMonth: this.month, deadlineDay: this.absoluteDay() + FRONTIER.journeyDays, camp: null, route: [], rejectedSites: [] };
      this.expeditions.push(team);
      for (const member of willing) { member.expeditionId = team.id; member.onExpedition = true; member.task = '準備遠征'; }
      this.log(`${willing.length} 名村民帶著實際糧食與材料，自${place.name}組織遠征隊 #${team.id}。`, 'expedition', { action: 'expedition-start', expeditionId: team.id, settlementId: place.id, memberIds: team.memberIds, x: place.x, y: place.y });
    }
  },
  exploreAt(person) {
    person.exploration ||= {};
    for (const cell of this.nearbyCells(person, 2)) {
      const key = `${cell.x},${cell.y}`;
      if (person.exploration[key]) continue;
      person.exploration[key] = { terrain: cell.terrain, fertility: Math.round(cell.fertility * 100), berries: Math.round(cell.berries), hazard: cell.hazard, month: this.month };
    }
  },
  consumeExpeditionFood(team, person) {
    if (person.hunger < 45) return;
    const batch = team.provisions.find(item => item.amount >= 0.5);
    if (!batch) return;
    batch.amount -= 0.5;
    person.hunger = Math.max(0, person.hunger - FRONTIER.foodRelief);
    person.task = '食用隨行糧食';
  },
  advanceExpeditionsDay() {
    for (const team of this.expeditions.filter(item => ['outbound', 'camping', 'returning'].includes(item.status))) {
      const members = team.memberIds.map(id => this.people.find(person => person.id === id && person.health > 0)).filter(Boolean);
      team.memberIds = members.map(person => person.id);
      const origin = this.settlements.find(place => place.id === team.originId);
      if (!origin || !members.length) { team.status = 'failed'; this.log(`遠征隊 #${team.id} 未能存活。`, 'loss', { action: 'expedition-failed', expeditionId: team.id }); continue; }
      if (this.absoluteDay() > team.deadlineDay && team.status !== 'returning') { team.status = 'returning'; this.log(`遠征隊 #${team.id} 因期限與補給壓力折返。`, 'expedition', { action: 'expedition-returning', expeditionId: team.id, reason: 'deadline' }); }
      const goal = team.status === 'returning' ? origin : team.target;
      const leader = members[0];
      for (let step = 0; step < FRONTIER.travelStepsPerDay && team.status !== 'camping' && distance(leader, goal) > 1; step++) {
        const before = { x: leader.x, y: leader.y };
        this.moveToward(leader, goal, 1);
        if (before.x === leader.x && before.y === leader.y) break;
        leader.hunger = clamp(leader.hunger + FRONTIER.hungerPerStep, 0, LIFE.maximumHunger);
      }
      for (const member of members.slice(1)) for (let step = 0; step < FRONTIER.travelStepsPerDay && distance(member, leader) > 1; step++) {
        const before = { x: member.x, y: member.y };
        this.moveToward(member, leader, 1);
        if (before.x === member.x && before.y === member.y) break;
        member.hunger = clamp(member.hunger + FRONTIER.hungerPerStep, 0, LIFE.maximumHunger);
      }
      for (const member of members) { member.onExpedition = true; this.exploreAt(member); this.consumeExpeditionFood(team, member); if (member.task !== '食用隨行糧食') member.task = team.status === 'returning' ? '遠征返程' : '探索未知地區'; }
      team.route.push({ x: leader.x, y: leader.y });
      if (team.route.length > 300) team.route.shift();
      if (team.status === 'returning' && distance(leader, origin) <= 1) { this.finishExpeditionReturn(team, origin); continue; }
      if (team.status === 'outbound' && distance(leader, team.target) <= 1) { team.status = 'camping'; this.log(`遠征隊 #${team.id} 抵達未知地區 (${leader.x}, ${leader.y})。`, 'expedition', { action: 'expedition-arrived', expeditionId: team.id, x: leader.x, y: leader.y }); }
      if (team.status !== 'camping') continue;
      if (!team.camp) {
        if (team.wood < FRONTIER.campWood || team.thatch < FRONTIER.campThatch) { team.status = 'returning'; continue; }
        team.wood -= FRONTIER.campWood; team.thatch -= FRONTIER.campThatch;
        team.camp = { id: ++this.id, type: 'camp', x: leader.x, y: leader.y, progress: 0, health: 40 };
      }
      team.camp.progress += members.filter(member => distance(member, team.camp) <= 1).length;
      if (team.camp.progress < FRONTIER.campWorkDays) continue;
      const cell = this.getCell(team.camp.x, team.camp.y);
      const resources = this.nearbyCells(team.camp, 4);
      const viable = members.length >= 2 && cell.fertility >= FRONTIER.settlementFertility && resources.some(item => item.berries > 0) && resources.some(item => item.tree || item.thatch > 2) && !cell.hazard;
      if (viable) this.foundSettlement(team, members);
      else {
        (team.rejectedSites ||= []).push(`${cell.x},${cell.y}`);
        const alternative = this.nearbyCells(cell, 3, item => item.fertility >= FRONTIER.settlementFertility && !item.hazard && !team.rejectedSites.includes(`${item.x},${item.y}`) && this.nearbyCells(item, 4).some(resource => resource.berries > 0) && this.nearbyCells(item, 4).some(resource => resource.tree || resource.thatch > 2))[0];
        if (alternative && team.wood >= FRONTIER.campWood && team.thatch >= FRONTIER.campThatch && this.absoluteDay() + 10 < team.deadlineDay) {
          team.target = { x: alternative.x, y: alternative.y }; team.camp = null; team.status = 'outbound';
          this.log(`遠征隊 #${team.id} 放棄原址，改往 (${alternative.x}, ${alternative.y})。`, 'expedition', { action: 'expedition-retarget', expeditionId: team.id, x: alternative.x, y: alternative.y });
        } else { team.status = 'returning'; this.log(`遠征隊 #${team.id} 實地評估後放棄定居。`, 'expedition', { action: 'site-rejected', expeditionId: team.id, x: cell.x, y: cell.y }); }
      }
    }
  },
  foundSettlement(team, members) {
    const settlers = members.filter(person => person.riskTolerance > 0.42 || person.traits.curiosity > 0.72);
    if (settlers.length < 2) { team.status = 'returning'; return; }
    const returners = members.filter(person => !settlers.includes(person));
    const returnShare = returners.length / members.length;
    const returningFood = team.provisions.map(batch => ({ ...batch, amount: batch.amount * returnShare }));
    const returningWood = Math.floor(team.wood * returnShare), returningThatch = Math.floor(team.thatch * returnShare), returningSeeds = Math.floor(team.seeds * returnShare);
    const place = { id: ++this.id, name: `新聚落 ${this.settlements.length + 1}`, color: ['#b6d78e', '#d9a1a7', '#9bc7d9', '#c7b0e4'][this.settlements.length % 4], x: team.camp.x, y: team.camp.y, camp: team.camp, storage: team.provisions.map((batch, i) => ({ ...batch, amount: batch.amount - (returningFood[i]?.amount || 0) })).filter(batch => batch.amount > 0), houses: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [], knowledgeSummary: {}, wood: team.wood - returningWood, stone: 0, thatch: team.thatch - returningThatch, seeds: team.seeds - returningSeeds, farmPlots: 0, soil: Math.round(this.getCell(team.camp.x, team.camp.y).fertility * 100) };
    this.settlements.push(place);
    for (const person of settlers) { person.settlementId = place.id; person.expeditionId = null; person.homeId = null; person.temporaryShelterId = null; person.onExpedition = false; person.task = '建立新聚落'; }
    team.memberIds = returners.map(person => person.id);
    team.provisions = returningFood;
    team.wood = returningWood; team.thatch = returningThatch; team.seeds = returningSeeds;
    team.status = returners.length ? 'returning' : 'settled';
    this.getCell(place.x, place.y).settlement = 1;
    this.log(`${settlers.length} 名遠征者在 (${place.x}, ${place.y}) 建立${place.name}；營地、人口與物資均來自遠征。`, 'settlement', { action: 'settlement-founded', expeditionId: team.id, settlementId: place.id, memberIds: settlers.map(person => person.id), x: place.x, y: place.y });
  },
  finishExpeditionReturn(team, place) {
    for (const id of team.memberIds) { const person = this.people.find(item => item.id === id); if (person) { person.expeditionId = null; person.onExpedition = false; } }
    place.wood += team.wood; place.thatch += team.thatch; place.seeds += team.seeds;
    this.withSettlement(place, () => { for (const batch of team.provisions) this.storeFood(batch.type, batch.amount); });
    team.provisions = []; team.wood = 0; team.thatch = 0; team.seeds = 0;
    team.status = 'returned';
    this.log(`遠征隊 #${team.id} 返回${place.name}，帶回剩餘物資。`, 'expedition', { action: 'expedition-returned', expeditionId: team.id, settlementId: place.id });
  },
  updateTerritory() {
    for (const [key, influence] of Object.entries(this.territory)) {
      for (const id of Object.keys(influence)) { influence[id] *= FRONTIER.territoryDecay; if (influence[id] < 0.1) delete influence[id]; }
      if (!Object.keys(influence).length) delete this.territory[key];
    }
    for (const place of this.settlements) {
      place.knowledgeSummary = Object.fromEntries(Object.keys(KNOWLEDGE).map(kind => [kind, this.residents(place).filter(person => this.knows(person, kind)).length]));
      const residents = this.residents(place);
      if (!residents.length && place.status !== 'abandoned') { place.status = 'abandoned'; this.log(`${place.name}失去最後一名居民，地域影響逐漸消退。`, 'loss', { action: 'settlement-abandoned', settlementId: place.id }); }
      if (residents.length) place.status = 'active';
      const activity = residents.length ? [...residents.filter(person => !person.expeditionId), ...place.houses, ...place.fields, place] : [];
      for (const source of activity) for (const cell of this.nearbyCells(source, 2)) {
        const key = `${cell.x},${cell.y}`;
        const influence = this.territory[key] ||= {};
        influence[place.id] = Math.min(100, (influence[place.id] || 0) + FRONTIER.territoryGain / (distance(cell, source) + 1));
      }
    }
  },
  territoryAt(x, y) {
    const values = this.territory[`${x},${y}`];
    return values ? Object.entries(values).sort((a, b) => b[1] - a[1]).map(([id, strength]) => ({ settlementId: Number(id), strength })) : [];
  }
};
