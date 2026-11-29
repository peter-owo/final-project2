import { FRONTIER, DEVELOPMENT, FOOD, LIFE, SOCIAL, KNOWLEDGE, CIVILIZATION } from '../../../rules/index.js';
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
  colonyReadiness(place) {
    const residents = this.residents(place);
    const adults = residents.filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health > 60 && person.hunger < 60 && !person.longTask && !person.expeditionId);
    const farmers = adults.filter(person => this.knows(person, 'farming'));
    const reserve = this.withSettlement(place, () => this.storedNutrition());
    const rule = CIVILIZATION.colony;
    const recent = (place.economyHistory || []).slice(-12);
    const actualMonthlyNeed = recent.length >= 3 ? Math.max(CIVILIZATION.population.minimumMonthlyNutritionPerPerson, recent.reduce((total, entry) => total + entry.eaten, 0) / recent.length / Math.max(1, residents.length)) : DEVELOPMENT.expectedNutritionPerPerson;
    const travelNutrition = rule.minimumPeople * FRONTIER.colonyTeam.foodPerPerson * FOOD.grain.nutrition * rule.foodSafetyFactor;
    const needed = Math.max(0, residents.length - rule.minimumPeople) * actualMonthlyNeed * 3 + travelNutrition;
    const knownSites = this.nearbyCells(place, FRONTIER.targetDistanceMax, cell => distance(cell, place) >= FRONTIER.targetDistanceMin && cell.fertility >= FRONTIER.settlementFertility && !cell.ownerSettlementId && cell.contestation < 0.4 && residents.some(person => person.exploration?.[`${cell.x},${cell.y}`])).length;
    const blockers = [];
    const reserveDays = this.actualFoodReserveDays(place);
    const stableMonths = (place.populationHistory || []).slice(-rule.stableMonths).filter(entry => entry.reserveDays >= rule.sourceReserveDays && entry.population >= rule.minimumOriginPeople).length;
    const dependentCount = this.settlements.filter(child => child.parentId === place.id && child.polityId === place.polityId && child.status !== 'abandoned' && child.stage !== 'independent').length;
    if (residents.length < rule.minimumOriginPeople || adults.length - rule.minimumWorkers < rule.minimumWorkers || Math.floor(residents.length * rule.maximumDepartureFraction) < rule.minimumPeople) blockers.push('母聚落人口不足');
    if (reserveDays < rule.sourceReserveDays || stableMonths < rule.stableMonths) blockers.push('糧食儲備尚未連續穩定');
    if (dependentCount >= rule.maximumDependentColonies || this.month - (place.lastColonyMonth ?? -1000) < rule.cooldownMonths) blockers.push('殖居冷卻或附屬地尚未成熟');
    if (farmers.length < DEVELOPMENT.minimumColonyFarmers + 2) blockers.push('農耕知識或人力不足');
    if (reserve < needed) blockers.push('糧食儲備不足');
    if (place.wood < FRONTIER.colonyTeam.wood + 15 || place.thatch < FRONTIER.colonyTeam.thatch + 10 || place.seeds < FRONTIER.colonyTeam.seeds + 2) blockers.push('建材與種子不足');
    if (!knownSites) blockers.push('尚無已探索的合適地點');
    return { ready: !blockers.length, blockers, availableWorkers: adults.length, farmers: farmers.length, knownSites, reserve: Math.round(reserve) };
  },
  planExpeditions() {
    for (const place of this.settlements) {
      if (this.expeditions.some(team => team.originId === place.id && ['outbound', 'camping', 'returning'].includes(team.status))) continue;
      const lastTrip = [...this.expeditions].reverse().find(team => team.originId === place.id);
      if (lastTrip && this.month - lastTrip.startedMonth < FRONTIER.settlementReviewMonths) continue;
      const residents = this.residents(place).filter(person => person.health > 65 && person.hunger < 55 && person.age >= SOCIAL.childWorkAgeMonths && !person.expeditionId && !person.longTask && !person.plan && !person.cargo?.length && distance(person, place) < 7);
      const crisis = place.houses.length === 0 && !place.camp || this.withSettlement(place, () => this.storedNutrition()) < residents.length * 3 && this.getCell(place.x, place.y)?.hazard;
      const reserveMonths = place.development?.farm?.reserveMonths ?? this.withSettlement(place, () => this.storedNutrition()) / Math.max(1, this.residents(place).length * DEVELOPMENT.expectedNutritionPerPerson);
      if (!crisis && reserveMonths < 1.25) continue;
      if (residents.length < FRONTIER.minimumOriginResidents && !crisis || this.rand() >= FRONTIER.planningChancePerMonth) continue;
      const readiness = this.colonyReadiness(place);
      const scoutTrips = this.expeditions.filter(team => team.originId === place.id && team.type === 'scout').length;
      const type = crisis ? 'evacuation' : readiness.ready ? 'colonize' : place.wood < 20 ? 'resource' : scoutTrips < 2 ? 'scout' : 'explore';
      const rule = type === 'colonize' ? FRONTIER.colonyTeam : type === 'resource' ? FRONTIER.resourceTeam : type === 'evacuation' ? FRONTIER.evacuationTeam : type === 'scout' ? FRONTIER.scoutTeam : FRONTIER.explorationTeam;
      const willingness = residents.filter(person => type === 'evacuation' || person.traits.curiosity >= (type === 'colonize' ? 0.35 : FRONTIER.minimumCuriosity) && person.riskTolerance >= (type === 'colonize' ? 0.2 : FRONTIER.minimumRiskTolerance)).sort((a, b) => b.traits.curiosity - a.traits.curiosity);
      const farmers = willingness.filter(person => this.knows(person, 'farming'));
      const colonyMinimum = Math.max(rule.min, CIVILIZATION.colony.minimumPeople);
      const colonyLimit = Math.min(rule.max, Math.floor(residents.length * CIVILIZATION.colony.maximumDepartureFraction));
      const willing = type === 'colonize' ? [...farmers.slice(0, DEVELOPMENT.minimumColonyFarmers), ...willingness.filter(person => !farmers.slice(0, DEVELOPMENT.minimumColonyFarmers).includes(person))].slice(0, colonyLimit) : willingness.slice(0, Math.min(rule.max, Math.max(rule.min, Math.floor(residents.length * 0.18))));
      if (willing.length < (type === 'colonize' ? colonyMinimum : rule.min) || type === 'colonize' && willing.filter(person => this.knows(person, 'farming')).length < DEVELOPMENT.minimumColonyFarmers) continue;
      const foodUnits = type === 'colonize' ? Math.ceil(willing.length * rule.foodPerPerson * CIVILIZATION.colony.foodSafetyFactor) : rule.food || FRONTIER.foodUnits;
      const wood = type === 'colonize' ? rule.wood : FRONTIER.campWood + 2;
      const thatch = type === 'colonize' ? rule.thatch : FRONTIER.campThatch + 3;
      const seeds = type === 'colonize' ? rule.seeds : 0;
      if (place.wood < wood || place.thatch < thatch || place.seeds < seeds || place.storage.reduce((sum, batch) => sum + batch.amount, 0) < foodUnits + (crisis ? 0 : residents.length * 0.4)) continue;
      const range = type === 'scout' ? FRONTIER.scoutRange : type === 'resource' ? FRONTIER.resourceRange : type === 'evacuation' ? FRONTIER.evacuationRange : { min: FRONTIER.targetDistanceMin, max: FRONTIER.targetDistanceMax };
      const possible = this.nearbyCells(place, range.max, cell => distance(cell, place) >= range.min && !this.settlements.some(other => other !== place && distance(other, cell) < 12) && (type !== 'colonize' || willing.some(person => person.exploration?.[`${cell.x},${cell.y}`])) && (type !== 'colonize' || cell.ownerSettlementId == null && cell.contestation < 0.4 && (cell.development || 0) < 20));
      if (!possible.length) continue;
      possible.sort((a, b) => (b.fertility + b.berries / 100 + b.security / 200 - b.contestation) - (a.fertility + a.berries / 100 + a.security / 200 - a.contestation));
      const target = type === 'colonize' ? possible[0] : possible[Math.floor(this.rand() * Math.min(possible.length, 20))];
      const packed = this.takeExpeditionFood(place, foodUnits);
      place.wood -= wood; place.thatch -= thatch; place.seeds -= seeds;
      const team = { id: ++this.id, type, originId: place.id, coordinatorId: willing[0].id, memberIds: willing.map(person => person.id), target: { x: target.x, y: target.y }, provisions: packed, wood, thatch, seeds, status: 'outbound', startedMonth: this.month, deadlineDay: this.absoluteDay() + FRONTIER.journeyDays, camp: null, route: [], rejectedSites: [] };
      this.expeditions.push(team);
      if (type === 'colonize') place.lastColonyMonth = this.month;
      for (const member of willing) { member.expeditionId = team.id; member.onExpedition = true; member.task = '準備遠征'; }
      this.log(`${willing.length} 名村民帶著實際糧食與材料，自${place.name}組織${type}隊 #${team.id}。`, 'expedition', { action: 'expedition-start', expeditionId: team.id, expeditionType: type, settlementId: place.id, memberIds: team.memberIds, x: place.x, y: place.y });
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
      if (!['colonize', 'evacuation'].includes(team.type)) {
        if (team.type === 'resource') {
          const gathered = Math.min(cell.berries, members.length * 2);
          cell.berries -= gathered;
          if (gathered) team.provisions.push({ type: 'berries', amount: gathered, quality: 100, month: this.month });
          if (cell.tree && cell.tree.size >= 20) { cell.tree.health -= 50; team.wood += 3; if (cell.tree.health <= 0) cell.tree = null; }
          if (cell.stoneDeposit >= 2) { cell.stoneDeposit -= 2; team.stone = (team.stone || 0) + 2; }
        }
        team.status = 'returning';
        this.log(`遠征隊 #${team.id} 記錄地形並帶著實際採得的物資返程。`, 'expedition', { action: 'expedition-returning', expeditionId: team.id, reason: 'survey-complete' });
        continue;
      }
      const resources = this.nearbyCells(team.camp, 4);
      const minimum = team.type === 'colonize' ? CIVILIZATION.colony.minimumPeople : FRONTIER.evacuationTeam.min;
      const viable = members.length >= minimum && members.filter(person => this.knows(person, 'farming')).length >= (team.type === 'colonize' ? DEVELOPMENT.minimumColonyFarmers : 1) && team.provisions.reduce((sum, batch) => sum + batch.amount, 0) >= members.length * 0.4 && team.wood >= 4 && team.thatch >= 4 && cell.fertility >= FRONTIER.settlementFertility && resources.some(item => item.berries > 0) && resources.some(item => item.tree || item.thatch > 2) && !cell.hazard && !cell.ownerSettlementId && cell.contestation < 0.4 && !this.settlements.some(place => distance(place, cell) < 12);
      if (viable) this.foundSettlement(team, members);
      else {
        (team.rejectedSites ||= []).push(`${cell.x},${cell.y}`);
        const alternative = this.nearbyCells(cell, 3, item => item.fertility >= FRONTIER.settlementFertility && !item.hazard && !item.ownerSettlementId && item.contestation < 0.4 && !this.settlements.some(place => distance(place, item) < 12) && !team.rejectedSites.includes(`${item.x},${item.y}`) && this.nearbyCells(item, 4).some(resource => resource.berries > 0) && this.nearbyCells(item, 4).some(resource => resource.tree || resource.thatch > 2))[0];
        if (alternative && team.wood >= FRONTIER.campWood && team.thatch >= FRONTIER.campThatch && this.absoluteDay() + 10 < team.deadlineDay) {
          team.target = { x: alternative.x, y: alternative.y }; team.camp = null; team.status = 'outbound';
          this.log(`遠征隊 #${team.id} 放棄原址，改往 (${alternative.x}, ${alternative.y})。`, 'expedition', { action: 'expedition-retarget', expeditionId: team.id, x: alternative.x, y: alternative.y });
        } else { team.status = 'returning'; this.log(`遠征隊 #${team.id} 實地評估後放棄定居。`, 'expedition', { action: 'site-rejected', expeditionId: team.id, x: cell.x, y: cell.y }); }
      }
    }
  },
  foundSettlement(team, members) {
    if (!['colonize', 'evacuation'].includes(team.type)) { team.status = 'returning'; return; }
    const minimum = team.type === 'colonize' ? CIVILIZATION.colony.minimumPeople : FRONTIER.evacuationTeam.min;
    const settlers = [...members];
    const origin = this.settlements.find(place => place.id === team.originId);
    if (settlers.length < minimum || team.type === 'colonize' && (!origin || this.residents(origin).length - settlers.length < 8)) { team.status = 'returning'; return; }
    const returners = members.filter(person => !settlers.includes(person));
    const returnShare = returners.length / members.length;
    const returningFood = team.provisions.map(batch => ({ ...batch, amount: batch.amount * returnShare }));
    const returningWood = Math.floor(team.wood * returnShare), returningThatch = Math.floor(team.thatch * returnShare), returningSeeds = Math.floor(team.seeds * returnShare);
    const place = { id: ++this.id, name: `新聚落 ${this.settlements.length + 1}`, color: ['#b6d78e', '#d9a1a7', '#9bc7d9', '#c7b0e4'][this.settlements.length % 4], parentId: team.originId, stage: 'dependent', foundedMonth: this.month, x: team.camp.x, y: team.camp.y, camp: team.camp, storage: team.provisions.map((batch, i) => ({ ...batch, amount: batch.amount - (returningFood[i]?.amount || 0) })).filter(batch => batch.amount > 0), houses: [], construction: [], fields: [], reservations: [], enclosures: [], penConstruction: [], defenseProjects: [], economyHistory: [], development: { projects: [], goal: '建立糧食生產', needs: {}, jobs: {}, farm: {} }, knowledgeSummary: {}, wood: team.wood - returningWood, stone: team.stone || 0, thatch: team.thatch - returningThatch, seeds: team.seeds - returningSeeds, farmPlots: 0, soil: Math.round(this.getCell(team.camp.x, team.camp.y).fertility * 100) };
    place.polityId = this.settlements.find(parent => parent.id === place.parentId)?.polityId ?? this.polities[0].id;
    place.populationHistory = [];
    place.lastResidentIds = [];
    this.polities.find(polity => polity.id === place.polityId)?.settlementIds.push(place.id);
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
    place.wood += team.wood; place.thatch += team.thatch; place.seeds += team.seeds; place.stone += team.stone || 0;
    this.withSettlement(place, () => { for (const batch of team.provisions) this.storeFood(batch.type, batch.amount); });
    team.provisions = []; team.wood = 0; team.thatch = 0; team.seeds = 0;
    team.status = 'returned';
    this.log(`遠征隊 #${team.id} 返回${place.name}，帶回剩餘物資。`, 'expedition', { action: 'expedition-returned', expeditionId: team.id, settlementId: place.id });
  },
  planSupportConvoys() {
    for (const child of this.settlements.filter(place => place.parentId && ['dependent', 'semi-independent', 'annexed'].includes(place.stage) && this.residents(place).length)) {
      if (this.supportConvoys.some(convoy => convoy.destinationId === child.id && ['outbound', 'returning'].includes(convoy.status))) continue;
      const parent = this.settlements.find(place => place.id === child.parentId);
      if (!parent || distance(parent, child) > FRONTIER.targetDistanceMax + 6) continue;
      const parentPeople = this.residents(parent), childPeople = this.residents(child);
      const parentFood = this.withSettlement(parent, () => this.storedNutrition());
      const childFood = this.withSettlement(child, () => this.storedNutrition());
      if (parentFood < parentPeople.length * DEVELOPMENT.expectedNutritionPerPerson * 1.5 || childFood >= childPeople.length * DEVELOPMENT.expectedNutritionPerPerson * 1.5) continue;
      const courier = parentPeople.find(person => person.age >= SOCIAL.childWorkAgeMonths && person.health > 65 && person.hunger < 45 && !person.expeditionId && !person.supportId && !person.longTask && !person.plan && !person.cargo?.length && distance(person, parent) < 5);
      if (!courier || parent.storage.reduce((sum, batch) => sum + batch.amount, 0) < DEVELOPMENT.supportFoodUnits + 4) continue;
      const cargo = this.takeExpeditionFood(parent, DEVELOPMENT.supportFoodUnits);
      const rations = this.takeExpeditionFood(parent, 2);
      const wood = child.wood < 10 && parent.wood >= DEVELOPMENT.supportWood + 12 ? DEVELOPMENT.supportWood : 0;
      const seeds = child.seeds < 3 && parent.seeds >= DEVELOPMENT.supportSeeds + 3 ? DEVELOPMENT.supportSeeds : 0;
      parent.wood -= wood; parent.seeds -= seeds;
      const convoy = { id: ++this.id, originId: parent.id, destinationId: child.id, courierId: courier.id, cargo, rations, wood, seeds, status: 'outbound', startedDay: this.absoluteDay(), deadlineDay: this.absoluteDay() + DEVELOPMENT.supportTravelDays, route: [] };
      this.supportConvoys.push(convoy);
      courier.supportId = convoy.id; courier.onExpedition = true;
      this.log(`${parent.name}派出 #${courier.id} 運送實際糧食與材料支援${child.name}。`, 'expedition', { action: 'support-start', convoyId: convoy.id, settlementId: parent.id, destinationId: child.id });
    }
  },
  advanceSupportDay() {
    for (const convoy of this.supportConvoys.filter(item => ['outbound', 'returning'].includes(item.status))) {
      const courier = this.people.find(person => person.id === convoy.courierId && person.health > 0);
      const origin = this.settlements.find(place => place.id === convoy.originId);
      const destination = this.settlements.find(place => place.id === convoy.destinationId);
      if (!courier || !origin || !destination) { convoy.status = 'failed'; if (courier) courier.supportId = null; continue; }
      if (this.absoluteDay() > convoy.deadlineDay) convoy.status = 'returning';
      const target = convoy.status === 'outbound' ? destination : origin;
      for (let step = 0; step < FRONTIER.travelStepsPerDay && distance(courier, target) > 1; step++) {
        const before = { x: courier.x, y: courier.y };
        this.moveToward(courier, target, 1);
        if (before.x === courier.x && before.y === courier.y) break;
        courier.hunger = clamp(courier.hunger + FRONTIER.hungerPerStep, 0, LIFE.maximumHunger);
      }
      courier.onExpedition = true;
      if (courier.hunger > 55) {
        const ration = convoy.rations?.find(batch => batch.amount >= 0.5);
        if (ration) { ration.amount -= 0.5; courier.hunger = Math.max(0, courier.hunger - FOOD[ration.type].nutrition * 0.5); }
      }
      courier.task = convoy.status === 'outbound' ? '運送子聚落物資' : '支援返程';
      convoy.route.push({ x: courier.x, y: courier.y });
      if (convoy.route.length > 150) convoy.route.shift();
      if (distance(courier, target) > 1) continue;
      if (convoy.status === 'outbound') {
        this.withSettlement(destination, () => {
          for (const batch of convoy.cargo) {
            const moved = Math.min(batch.amount, Math.max(0, this.storageCapacity() - this.totalFood()));
            if (moved > 0) { destination.storage.push({ ...batch, amount: moved }); batch.amount -= moved; }
          }
        });
        destination.wood += convoy.wood; destination.seeds += convoy.seeds;
        convoy.wood = 0; convoy.seeds = 0; convoy.status = 'returning';
        this.log(`${destination.name}收到實際運達的物資。`, 'expedition', { action: 'support-delivered', convoyId: convoy.id, settlementId: destination.id });
      } else {
        this.withSettlement(origin, () => { for (const batch of [...convoy.cargo, ...(convoy.rations || [])]) if (batch.amount > 0) this.storeFood(batch.type, batch.amount); });
        courier.supportId = null; courier.onExpedition = false; convoy.status = 'returned'; convoy.cargo = [];
      }
    }
  },
  updateTerritory() {
    for (const [key, influence] of Object.entries(this.territory)) {
      for (const id of Object.keys(influence)) { influence[id] *= FRONTIER.territoryDecay; if (influence[id] < 0.1) delete influence[id]; }
      if (!Object.keys(influence).length) delete this.territory[key];
    }
    for (const place of this.settlements) {
      place.knowledgeSummary = Object.fromEntries(Object.keys(KNOWLEDGE).map(kind => [kind, this.residents(place).filter(person => this.knows(person, kind)).length]));
      const residents = this.residents(place);
      if (!residents.length && place.status !== 'abandoned') { place.status = 'abandoned'; place.abandonedSinceMonth = this.month; this.log(`${place.name}失去最後一名居民，地域影響逐漸消退。`, 'loss', { action: 'settlement-abandoned', settlementId: place.id }); }
      if (residents.length) {
        place.status = 'active';
        if (place.parentId && place.stage !== 'independent' && place.stage !== 'annexed') {
          const reserve = this.withSettlement(place, () => this.storedNutrition());
          place.stage = place.houses.length && place.fields.length >= 2 && reserve >= residents.length * 15 ? 'semi-independent' : 'dependent';
        }
      } else place.stage = 'abandoned';
      const activity = residents.length ? [...residents.filter(person => !person.expeditionId), ...place.houses, ...place.fields, place] : [];
      for (const source of activity) for (const cell of this.nearbyCells(source, 2)) {
        const key = `${cell.x},${cell.y}`;
        const influence = this.territory[key] ||= {};
        influence[place.id] = Math.min(100, (influence[place.id] || 0) + FRONTIER.territoryGain / (distance(cell, source) + 1));
      }
    }
    this.updateLandTenure();
  },
  territoryAt(x, y) {
    const values = this.territory[`${x},${y}`];
    return values ? Object.entries(values).sort((a, b) => b[1] - a[1]).map(([id, strength]) => ({ settlementId: Number(id), strength })) : [];
  }
};
