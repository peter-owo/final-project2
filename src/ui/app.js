import { World, SPECIES } from '../simulation/World.js';
import { renderWorld, renderChart, tileFromPointer, invalidateTerrainCache } from './render.js';
import { renderWorldIsometric, isoTileFromPointer, invalidateIsometricCache } from './isometric.js';
import { settlementsAt, createSettlementSnapshot } from './settlement-snapshot.js';
import { createObserverUI, renderSnapshot } from './observer-ui.js';
import { WORLD, TERRAIN, EVENTS, BUILDINGS, KNOWLEDGE, PERFORMANCE } from '../../rules/index.js';
import { saveWorld, loadWorld } from '../simulation/persistence.js';

const $ = id => document.getElementById(id);
let world = new World();
world.enableVisualSteps();
let speed = 1;
let selected = null;
let selectedSettlementId = null;
let settlementSnapshot = null;
let mapLayer = 'terrain';
const isometricLayers = new Set(['terrain', 'height', 'water', 'soil', 'vegetation', 'temperature', 'hazards', 'resources']);
let projection = 'iso';
let mapZoom = 1, mapPanX = 0, mapPanY = 0, drag = null, wasDragged = false;
let pendingEvent = null;
let lastFrame = performance.now();
let accumulator = 0;
let lastDraw = 0;
let lastGlobalUpdate = 0;
let visibleLogCount = PERFORMANCE.ui.historyPageSize;
const TICK_MS = 80;
const eventLabels = { ...Object.fromEntries(Object.entries(EVENTS).map(([key, value]) => [key, value.name])), dinosaur: '放出恐龍' };
const layerPicker = document.createElement('select');
layerPicker.setAttribute('aria-label', '地圖圖層');
layerPicker.className = 'map-layer-select';
layerPicker.style.cssText = 'background:#17343d;color:#f0d49f;border:1px solid #45616a;border-radius:6px;padding:7px 9px;';
for (const [value, label] of [['terrain', '地形'], ['height', '高度'], ['water', '水文'], ['soil', '土壤'], ['vegetation', '植被'], ['temperature', '溫度'], ['hazards', '災害'], ['resources', '\u8cc7\u6e90'], ['landUse', '\u571f\u5730\u4f7f\u7528'], ['control', '\u5730\u57df\u63a7\u5236'], ['owner', '土地所有權'], ['polity', '政體'], ['conflict', '衝突'], ['activity', '活動強度'], ['development', '開發程度'], ['security', '安全程度'], ['value', '土地價值'], ['contest', '地域爭議']]) {
  const option = document.createElement('option'); option.value = value; option.textContent = label; layerPicker.append(option);
}
layerPicker.addEventListener('change', () => {
  mapLayer = layerPicker.value;
  if (!isometricLayers.has(mapLayer)) { projection = 'top'; viewButton.textContent = '2.5D'; }
  refresh();
});
const viewButton = document.createElement('button');
viewButton.type = 'button'; viewButton.className = 'text-button'; viewButton.textContent = '俯視圖';
viewButton.addEventListener('click', () => {
  projection = projection === 'iso' ? 'top' : 'iso';
  if (projection === 'iso' && !isometricLayers.has(mapLayer)) { mapLayer = 'terrain'; layerPicker.value = 'terrain'; }
  viewButton.textContent = projection === 'iso' ? '俯視圖' : '2.5D'; refresh();
});
document.querySelector('.stage-toolbar').append(viewButton);
const resetView = document.createElement('button');
resetView.type = 'button'; resetView.className = 'text-button'; resetView.textContent = '重設視角';
resetView.addEventListener('click', () => { mapZoom = 1; mapPanX = 0; mapPanY = 0; applyMapTransform(); });
document.querySelector('.stage-toolbar').append(resetView);
function applyMapTransform() { $('worldCanvas').style.transform = `translate(${mapPanX}px, ${mapPanY}px) scale(${mapZoom})`; }

const settlementPanel = document.createElement('section');
settlementPanel.className = 'panel';
settlementPanel.innerHTML = '<div class="section-heading"><span class="eyebrow">SETTLEMENTS & EXPEDITIONS</span><h2>聚落與遠征</h2></div><div id="settlementList" class="world-facts"></div>';
document.querySelector('.left-sidebar').append(settlementPanel);
const observer = createObserverUI(layerPicker);
function updateGlobal() {
  observer.global.textContent = `第 ${world.year} 年 · ${world.season} · 第 ${world.day + 1} 天　│　人口 ${world.people.length}　│　聚落 ${world.settlements.length}　│　共同體 ${world.polities.filter(item => item.status !== 'extinct').length}　│　${speed ? `${speed}×` : '暫停'}`;
  $('stageTitle').textContent = pendingEvent ? `選擇${eventLabels[pendingEvent]}的發生位置` : speed ? `${world.phase === 'night' ? '夜晚' : '白天'} · 第 ${world.day + 1} 天` : '時間已暫停';
  if (observer.debug.open) {
    world.profile('UI Update', () => { updateStats(); updateDetails(); });
    observer.profile.textContent = world.performanceReport().map(row => `${row.section}: 平均 ${row.averageMs} ms / 最大 ${row.maxMs} ms（${row.samples} 次）`).join('\n') || '尚無量測資料';
  }
  if (observer.history.open) updateLog();
}
function chooseSettlement(place) {
  selectedSettlementId = place?.id ?? null;
  settlementSnapshot = place ? createSettlementSnapshot(world, place) : null;
  renderSnapshot(observer, settlementSnapshot);
  observer.chooser.hidden = true;
}
observer.refresh.addEventListener('click', () => chooseSettlement(world.settlements.find(place => place.id === selectedSettlementId)));
observer.close.addEventListener('click', () => { chooseSettlement(null); drawMap(); });
document.addEventListener('keydown', event => { if (event.key === 'Escape' && selectedSettlementId != null) { chooseSettlement(null); drawMap(); } });
observer.debug.addEventListener('toggle', () => { if (observer.debug.open) updateGlobal(); });
observer.history.addEventListener('toggle', () => { if (observer.history.open) updateLog(); });
observer.profileToggle.addEventListener('change', () => world.enablePerformanceDebug(observer.profileToggle.checked));


function updateSettlementStats() {
  const list = $('settlementList');
  list.replaceChildren();
  for (const place of world.settlements) {
    const row = document.createElement('div');
    const label = document.createElement('span');
    const value = document.createElement('strong');
    label.textContent = place.name;
    label.style.color = place.color;
    const food = place.storage.reduce((sum, batch) => sum + batch.amount, 0);
    const plan = place.development || {};
    const parent = world.settlements.find(other => other.id === place.parentId);
    const polity = world.polities.find(item => item.id === place.polityId);
    value.textContent = `${world.residents(place).length} 人 · ${place.stage || '獨立'}${parent ? `（${parent.name}）` : ''} · ${polity?.name || '未歸屬'} · 食物 ${food.toFixed(1)} · 農田 ${place.fields.length} · 畜欄 ${place.enclosures.length} · 土地壓力 ${place.pressureMonths || 0} 月`;
    row.append(label, value); list.append(row);
    if (plan.month != null) {
      const note = document.createElement('div');
      note.className = 'settlement-plan-note';
      const active = [...(plan.projects || []).map(project => ({ ...project, label: project.kind === 'farm' ? '開田' : project.kind === 'prepare' ? '整地' : '清地' })), ...place.construction.map(project => ({ ...project, label: BUILDINGS[project.type].name })), ...place.penConstruction.map(project => ({ ...project, label: project.expansionPenId ? '畜欄擴建' : '畜欄' })), ...place.defenseProjects.map(project => ({ ...project, label: '防禦' }))];
      const projects = active.map(project => `${project.label} ${project.progress}/${project.work}（${project.participants?.length || 0} 人）`).join('、') || '無';
      const roles = plan.workforce?.roles || {};
      note.textContent = `${plan.goal}｜瓶頸：${plan.bottleneck}｜儲糧約 ${plan.farm?.reserveMonths ?? 0} 月｜每月需求 ${plan.farm?.demand ?? 0}、農產 ${plan.farm?.harvest ?? 0}、畜產 ${plan.farm?.livestock ?? 0}、缺口 ${plan.farm?.gap ?? 0}｜每工日產值：農 ${plan.production?.farmYieldPerLabor ?? 0}、牧 ${plan.production?.livestockYieldPerLabor ?? 0}｜可用人力 ${plan.workforce?.available ?? 0}（耕作 ${roles.farm || 0}、施工 ${(roles.project || 0) + (roles.build || 0)}、狩獵 ${roles.hunt || 0}）｜擴田 ${plan.needs?.farm ?? 0}、畜牧 ${plan.needs?.husbandry ?? 0}、防禦 ${plan.needs?.defense ?? 0}｜工程 ${projects}｜殖居：${plan.colony?.ready ? '可準備' : plan.colony?.blockers?.[0] || '未評估'}`;
      list.append(note);
    }
  }
  for (const team of world.expeditions.filter(item => ['outbound', 'camping', 'returning'].includes(item.status))) {
    const row = document.createElement('div');
    row.textContent = `遠征隊 #${team.id} · ${team.type || '探索'} · ${team.memberIds.length} 人 · ${team.status} · 目標 ${team.target.x},${team.target.y}`;
    list.append(row);
  }
  for (const convoy of world.supportConvoys?.filter(item => ['outbound', 'returning'].includes(item.status)) || []) {
    const row = document.createElement('div'); row.textContent = `支援運輸 #${convoy.id} · ${convoy.status} · ${convoy.cargo.reduce((sum, batch) => sum + batch.amount, 0).toFixed(1)} 份食物`;
    list.append(row);
  }
}

function updateStats() {
  const summary = world.summary();
  const places = world.settlements;
  const total = key => places.reduce((sum, place) => sum + place[key], 0);
  const allHouses = places.flatMap(place => place.houses);
  const allFood = places.flatMap(place => place.storage);
  const foodAmount = type => allFood.filter(batch => batch.type === type).reduce((sum, batch) => sum + batch.amount, 0);
  const freshness = type => foodAmount(type) ? Math.round(allFood.filter(batch => batch.type === type).reduce((sum, batch) => sum + batch.amount * batch.quality, 0) / foodAmount(type)) : 0;
  $('date').textContent = `第 ${summary.year} 年 · ${summary.season} · 第 ${summary.day} 天`;
  $('weather').textContent = `${summary.weather.icon} ${summary.weather.name} · ${summary.temperature}°C`;
  $('food').textContent = `${allFood.reduce((sum, batch) => sum + batch.amount, 0).toFixed(1)} / ${places.reduce((sum, place) => sum + world.withSettlement(place, () => world.storageCapacity()), 0)}`;
  $('foodTypes').textContent = `${foodAmount('berries').toFixed(1)} / ${foodAmount('grain').toFixed(1)} / ${foodAmount('meat').toFixed(1)}`;
  $('foodFreshness').textContent = `${freshness('berries')}% / ${freshness('grain')}% / ${freshness('meat')}%`;
  $('houses').textContent = `${allHouses.filter(house => house.type !== 'granary').length}（${allHouses.filter(house => house.type === 'thatch').length} / ${allHouses.filter(house => house.type === 'wood').length} / ${allHouses.filter(house => house.type === 'stone').length}）· 穀倉 ${allHouses.filter(house => house.type === 'granary').length}`;
  $('housing').textContent = `${summary.people - summary.homeless} / ${allHouses.reduce((sum, house) => sum + BUILDINGS[house.type].residents, 0)} · 露宿 ${summary.homeless}`;
  $('building').textContent = places.reduce((sum, place) => sum + place.construction.length, 0);
  $('materials').textContent = `${total('wood').toFixed(1)} / ${total('seeds').toFixed(1)}`;
  $('buildingMaterials').textContent = `${total('thatch').toFixed(1)} / ${total('stone').toFixed(1)}`;
  $('wildFood').textContent = `${summary.berries} / ${summary.fertility}%`;
  $('farmPlots').textContent = `${places.reduce((sum, place) => sum + place.fields.length, 0)} / ${summary.soil}`;
  $('treeCount').textContent = summary.trees;
  $('households').textContent = `${summary.households} / ${summary.couples}`;
  $('pregnancies').textContent = `${summary.pregnancies} / ${summary.availableBeds}`;
  $('enclosures').textContent = `${world.allPens().length} / ${summary.captiveAnimals}`;
  $('feedUsed').textContent = `${summary.feedUsed} 份穀物`;
  $('era').textContent = Object.entries(summary.technology).filter(([, known]) => known).map(([kind]) => KNOWLEDGE[kind].name).join('・') || '尚無技術傳承';
  $('humanCount').textContent = summary.people;
  for (const key of Object.keys(SPECIES)) $(`${key}Count`).textContent = summary.animals[key];
  $('dinosaurRow').hidden = !summary.animals.dinosaur && !world.history.some(h => h.dinosaur > 0);
  $('births').textContent = summary.births;
  $('deaths').textContent = summary.deaths;
  $('averageHealth').textContent = summary.humanHealth;
  $('averageHunger').textContent = summary.humanHunger;
  $('stageTitle').textContent = pendingEvent ? `選擇${eventLabels[pendingEvent]}的發生位置` : speed ? `${summary.phase === 'night' ? '夜晚：村民返家休息' : '白天：村民外出工作'} · 第 ${summary.day} 天` : '時間已暫停';
  $('coordinate').textContent = `${world.width} × ${world.height} 格`;
  updateSettlementStats();
  renderChart($('chart'), world.history);
}

function updateLog() {
  const log = $('eventLog');
  const totalEvents = world.logs.length + (world.majorEvents?.length || 0);
  const visible = world.logs.slice(0, visibleLogCount);
  if (visible.length < visibleLogCount) visible.push(...[...(world.majorEvents || [])].sort((a, b) => b.month - a.month || b.day - a.day).slice(0, visibleLogCount - visible.length));
  $('historyCount').textContent = `${totalEvents} \u4ef6 \u00b7 ${Object.values(world.eventSummaries || {}).reduce((sum, count) => sum + count, 0)} \u4ef6\u5f59\u6574`;
  $('loadMoreLog').hidden = totalEvents <= visibleLogCount;
  log.replaceChildren(...visible.map(entry => {
    const item = document.createElement('li');
    item.className = `log-${entry.type}`;
    const stamp = document.createElement('span');
    stamp.textContent = `第 ${Math.floor(entry.month / WORLD.monthsPerYear) + 1} 年 · ${['春', '夏', '秋', '冬'][Math.floor((entry.month % WORLD.monthsPerYear) / (WORLD.monthsPerYear / 4))]} · 第 ${entry.day || 1} 天`;
    const message = document.createElement('p');
    message.textContent = entry.message;
    item.append(stamp, message);
    return item;
  }));
}

function updateDetails() {
  if (!selected) return;
  const cell = world.getCell(selected.x, selected.y);
  if (!cell) return;
  const terrain = TERRAIN[cell.terrain].name;
  const localPeople = world.people.filter(p => p.x === cell.x && p.y === cell.y);
  const animals = Object.keys(SPECIES).map(key => `${SPECIES[key].name} ${world.animals.filter(a => a.species === key && a.x === cell.x && a.y === cell.y).length}`).filter(text => !text.endsWith(' 0'));
  const details = $('tileDetails');
  details.replaceChildren();
  const heading = document.createElement('div'); heading.className = 'detail-heading'; heading.textContent = `${terrain} · ${cell.x}, ${cell.y}`;
  const add = (label, value) => { const row = document.createElement('div'); row.className = 'detail-row'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('strong'); b.textContent = value; row.append(a, b); details.append(row); };
  details.append(heading);
  if (cell.terrain === 'water') { const note = document.createElement('p'); note.textContent = '海水環繞島嶼，陸地生命無法在這裡定居。'; details.append(note); return; }
  add('植被', `${Math.round(cell.plants)} / ${Math.round(cell.fertility * 100)}`);
  add('野果 / 茅草 / 石材', `${cell.berries.toFixed(1)} / ${cell.thatch.toFixed(1)} / ${cell.stoneDeposit}`);
  add('水分', `${Math.round(cell.moisture)}%`);
  add('原始地形 / 土地用途', `${TERRAIN[cell.naturalTerrain || cell.terrain]?.name || cell.naturalTerrain} / ${cell.landUse || 'wild'}`);
  add('整備 / 開發 / 活動', `${Math.round(cell.landPreparation || 0)} / ${Math.round(cell.development || 0)} / ${Math.round(cell.activityIntensity || 0)}`);
  add('安全 / 價值', `${Math.round(cell.security || 0)} / ${Math.round(cell.landValue || 0)}`);
  add('土地所有者', world.settlements.find(place => place.id === cell.ownerSettlementId)?.name || '未劃定');
  add('主張 / 爭議', `${Math.round(cell.claimStrength || 0)} / ${Math.round((cell.contestation || 0) * 100)}%`);
  const field = world.settlements.flatMap(place => place.fields).find(item => item.x === cell.x && item.y === cell.y);
  if (field) add('農田', `${field.phase} · 存活 ${Math.round(field.viability * 100)}% · 動物損害 ${(field.damage || 0).toFixed(2)}`);
  if (cell.barrier) add('防禦工事', `${cell.barrier.kind} · 耐久 ${Math.round(cell.barrier.health)}`);
  add('樹木', cell.tree ? `${Math.round(cell.tree.age)} 月 · 生命 ${Math.round(cell.tree.health)} · 大小 ${Math.round(cell.tree.size)}` : '無');
  add('人類', `${localPeople.length} 人`);
  if (localPeople.length) {
    add('當地平均生命', Math.round(localPeople.reduce((sum, person) => sum + person.health, 0) / localPeople.length));
    add('當地平均飢餓', Math.round(localPeople.reduce((sum, person) => sum + person.hunger, 0) / localPeople.length));
    add('當地行動', localPeople.map(person => person.task).slice(0, 3).join('、'));
    const person = localPeople[0];
    add('觀察中的村民', `#${person.id} · ${Math.floor(person.age / WORLD.monthsPerYear)} 歲`);
    add('住家 / 家戶', `${person.homeId ?? '無'} / ${person.householdId ?? '無'}`);
    add('伴侶 / 父母', `${person.partnerId ?? '無'} / ${person.motherId ?? '無'}、${person.fatherId ?? '無'}`);
    if (person.longTask) add('持續任務', `${person.longTask.type} · ${person.longTask.status}`);
    add('社交接觸', `${person.knownPeople.length} 人 · 需求 ${Math.round(person.socialNeed)}`);
    add('目前決策', person.decision?.chosen || person.task);
    add('所屬聚落 / 探索', `${world.settlementOf(person).name} · 已知 ${Object.keys(person.exploration || {}).length} 格`);
    add('攜帶物資', person.cargo?.map(item => `${item.type} ${item.amount.toFixed(1)}`).join('、') || '無');
    if (person.expeditionId) add('遠征', `#${person.expeditionId} · 目標 ${world.expeditions.find(team => team.id === person.expeditionId)?.target.x},${world.expeditions.find(team => team.id === person.expeditionId)?.target.y}`);
    if (person.decision?.reason) add('決策原因', person.decision.reason);
    if (person.plan) add('長期計畫', `${KNOWLEDGE[person.plan.kind]?.name || person.plan.kind} · ${person.plan.progress}/${KNOWLEDGE[person.plan.kind]?.duration || '?'} 月 · ${person.plan.status}`);
    const knowledge = Object.entries(person.knowledge || {}).map(([kind, record]) => `${KNOWLEDGE[kind]?.name || kind}：${record.status}${record.status === 'learned' ? '' : ` (${record.evidence})`}`);
    add('個人知識', knowledge.join('、') || '尚無紀錄');
    if (person.decision?.candidates?.length) add('研究候選', person.decision.candidates.map(option => `${KNOWLEDGE[option.kind].name} ${option.utility}`).join('、'));
  }
  add('動物', animals.join(' · ') || '無');
  const house = world.settlements.flatMap(place => place.houses).find(item => item.x === cell.x && item.y === cell.y);
  if (house) add('房子', `${BUILDINGS[house.type].name} · 生命 ${Math.round(house.health)} · 住戶 ${world.people.filter(person => person.homeId === house.id).length}/${BUILDINGS[house.type].residents} · 倉庫 ${BUILDINGS[house.type].storage}`);
  if (house) add('預約床位', world.reservedBeds(house.id));
  const pen = world.penAt(cell.x, cell.y);
  if (pen) {
    const owner = world.settlements.find(place => place.enclosures.some(item => item.id === pen.id));
    const herd = world.withSettlement(owner, () => world.herdSummary(pen));
    const status = { damaged: '待修理', empty: '空置', 'feed-shortage': '飼料不足', overcrowded: '擁擠', breeding: '繁殖中', understocked: '待配對' }[herd.status];
    const goal = { 'secure-feed': '補足飼料', restock: '尋找動物', 'find-mate': '尋找配偶', 'reduce-herd': '降低密度', maintain: '維持族群' }[herd.managementGoal];
    add('木柵圈', `#${pen.id} · 耐久 ${Math.round(pen.health)} · ${world.penOccupancy(pen)}/${world.penCapacity(pen)} 隻 · ${status}`);
    add('族群', `雌 ${herd.femaleCount} · 雄 ${herd.maleCount} · 幼獸 ${herd.juvenileCount} · 懷孕 ${herd.pregnantCount}`);
    add('食物與管理', `牧草 ${Math.round(herd.forage)} · 穀物 ${herd.feedReserve.toFixed(1)} · ${goal}`);
    add('溫馴性與世代', `${Math.round(herd.averageDocility * 100)}% · 第 ${herd.highestGeneration} 代`);
  }
  const penSite = world.settlements.flatMap(place => place.penConstruction).find(site => site.x === cell.x && site.y === cell.y);
  if (penSite) add('木柵圈施工', `${penSite.progress}/${penSite.work} 工日`);
  const construction = world.settlements.flatMap(place => place.construction).find(site => site.x === cell.x && site.y === cell.y);
  if (construction) add('施工', `${BUILDINGS[construction.type].name} · ${construction.progress}/${BUILDINGS[construction.type].work} 工日`);
  const localAnimals = world.animals.filter(animal => animal.x === cell.x && animal.y === cell.y);
  if (localAnimals.length) add('動物平均生命 / 飢餓', `${Math.round(localAnimals.reduce((sum, animal) => sum + animal.health, 0) / localAnimals.length)} / ${Math.round(localAnimals.reduce((sum, animal) => sum + animal.hunger, 0) / localAnimals.length)}`);
  if (localAnimals.length) add('觀察中的動物', localAnimals.slice(0, 3).map(animal => `#${animal.id} ${SPECIES[animal.species].name} · 飢餓${Math.round(animal.hunger)} · 壓力${Math.round(animal.stress)} · ${animal.enclosureId ? `圈養於 #${animal.enclosureId}` : '野生'}`).join('、'));
  if (cell.hazard) add('環境', { fire: '野火', flood: '淹水', crater: '隕石坑' }[cell.hazard]);
  const localSettlement = world.settlements.find(place => place.x === cell.x && place.y === cell.y);
  if (localSettlement) add('地標', `${localSettlement.name} · ${world.residents(localSettlement).length} 人`);
  const territory = world.territoryAt(cell.x, cell.y);
  if (territory.length) add('地域影響', territory.slice(0, 2).map(entry => `${world.settlements.find(place => place.id === entry.settlementId)?.name || entry.settlementId} ${entry.strength.toFixed(1)}`).join(' / '));
}

function drawMap() { world.profile('Canvas Render', () => projection === 'iso' ? renderWorldIsometric($('worldCanvas'), world, selected, !!pendingEvent, mapLayer, settlementSnapshot) : renderWorld($('worldCanvas'), world, selected, !!pendingEvent, mapLayer, speed, settlementSnapshot)); }
function pointerTile(event) { return projection === 'iso' ? isoTileFromPointer($('worldCanvas'), event, world) : tileFromPointer($('worldCanvas'), event); }
function refresh() { $('coordinate').textContent = `${world.width} \u00d7 ${world.height} \u683c`; updateGlobal(); drawMap(); }

const speedControls = document.querySelector('.time-controls');
for (const rate of [24, 48]) {
  const button = document.createElement('button'); button.className = 'speed-button'; button.dataset.speed = String(rate); button.textContent = `${rate}×`;
  speedControls.append(button);
}
document.querySelectorAll('button[data-speed]').forEach(button => button.addEventListener('click', () => {
  speed = Number(button.dataset.speed);
  accumulator = 0;
  $('mapNote').textContent = speed >= 4 ? '加速時淡線標示實際經過的格子' : '點選島嶼地圖，查看當地生態';
  document.querySelectorAll('button[data-speed]').forEach(other => other.classList.toggle('active', other === button));
  updateGlobal();
}));

document.querySelectorAll('.event-button').forEach(button => button.addEventListener('click', () => {
  pendingEvent = pendingEvent === button.dataset.event ? null : button.dataset.event;
  document.querySelectorAll('.event-button').forEach(other => other.classList.toggle('active', other.dataset.event === pendingEvent));
  $('eventHint').textContent = pendingEvent ? `點選島上任一塊陸地，施放${eventLabels[pendingEvent]}。` : '事件會影響食物、健康與繁衍。';
  $('worldCanvas').classList.toggle('aiming', !!pendingEvent);
  refresh();
}));

$('worldCanvas').addEventListener('click', event => {
  if (wasDragged) { wasDragged = false; return; }
  const tile = pointerTile(event);
  if (!tile) return;
  if (!world.getCell(tile.x, tile.y)) return;
  selected = tile;
  const placingEvent = !!pendingEvent;
  if (pendingEvent && world.isLand(tile.x, tile.y)) {
    world.trigger(pendingEvent, tile);
    invalidateTerrainCache(world);
    invalidateIsometricCache(world);
    pendingEvent = null;
    document.querySelectorAll('.event-button').forEach(button => button.classList.remove('active'));
    $('eventHint').textContent = '事件會影響食物、健康與繁衍。';
    $('worldCanvas').classList.remove('aiming');
  }
  if (!placingEvent) {
    const places = settlementsAt(world, tile.x, tile.y);
    if (places.length === 1) chooseSettlement(places[0]);
    else if (places.length > 1) {
      observer.chooser.replaceChildren();
      observer.chooser.append(document.createTextNode('選擇聚落：'));
      for (const place of places) {
        const button = document.createElement('button'); button.type = 'button'; button.textContent = place.name;
        button.style.borderColor = place.color;
        button.addEventListener('click', () => { chooseSettlement(place); drawMap(); });
        observer.chooser.append(button);
      }
      observer.chooser.hidden = false;
    } else observer.chooser.hidden = true;
  }
  refresh();
});

$('worldCanvas').addEventListener('wheel', event => { event.preventDefault(); mapZoom = Math.max(0.65, Math.min(3.5, mapZoom * (event.deltaY < 0 ? 1.12 : 0.89))); applyMapTransform(); }, { passive: false });
$('worldCanvas').addEventListener('pointerdown', event => { drag = { x: event.clientX, y: event.clientY, panX: mapPanX, panY: mapPanY }; $('worldCanvas').setPointerCapture(event.pointerId); });
$('worldCanvas').addEventListener('pointerup', () => { drag = null; });
$('worldCanvas').addEventListener('pointercancel', () => { drag = null; });
$('worldCanvas').addEventListener('pointermove', event => {
  if (drag && event.buttons) {
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { mapPanX = drag.panX + dx; mapPanY = drag.panY + dy; wasDragged = true; applyMapTransform(); return; }
  }
  const tile = pointerTile(event);
  $('coordinate').textContent = world.getCell(tile.x, tile.y) ? `${tile.x}, ${tile.y} · ${world.isLand(tile.x, tile.y) ? '陸地' : '海洋'}` : `${world.width} × ${world.height} 格`;
});
$('worldCanvas').addEventListener('pointerleave', () => { $('coordinate').textContent = `${world.width} × ${world.height} 格`; });

$('resetBtn').addEventListener('click', () => {
  world = new World(); selected = null; pendingEvent = null; accumulator = 0; visibleLogCount = PERFORMANCE.ui.historyPageSize; chooseSettlement(null); world.enablePerformanceDebug(observer.profileToggle.checked);
  world.enableVisualSteps();
  document.querySelectorAll('.event-button').forEach(button => button.classList.remove('active'));
  $('eventHint').textContent = '事件會影響食物、健康與繁衍。';
  $('tileDetails').innerHTML = '<span class="empty-icon">⌖</span><p>選擇地圖上的一格，查看地形、植被與生命。</p>';
  $('worldCanvas').classList.remove('aiming');
  refresh();
});

$('loadMoreLog').addEventListener('click', () => { visibleLogCount += 50; updateLog(); });
$('downloadLog').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(world.exportChronicle(), null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = `island-chronicle-year-${world.year}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$('saveWorld').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(saveWorld(world))], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = `island-world-${world.seed}-month-${world.month}.json`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('loadWorld').addEventListener('click', () => $('loadFile').click());
$('loadFile').addEventListener('change', async event => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const restored = loadWorld(JSON.parse(await file.text()));
    world = restored; selected = null; pendingEvent = null; accumulator = 0; visibleLogCount = PERFORMANCE.ui.historyPageSize; chooseSettlement(null); world.enablePerformanceDebug(observer.profileToggle.checked);
    world.enableVisualSteps();
    document.querySelectorAll('.event-button').forEach(button => button.classList.remove('active'));
    $('eventHint').textContent = '事件會影響食物、健康與繁衍。';
    $('tileDetails').innerHTML = '<span class="empty-icon">⌖</span><p>選擇地圖上的一格，查看地形、植被與生命。</p>';
    $('worldCanvas').classList.remove('aiming');
    refresh();
  } catch (error) { window.alert(`無法讀取存檔：${error.message}`); }
  event.target.value = '';
});

$('helpBtn').addEventListener('click', () => $('helpDialog').showModal());
$('closeHelp').addEventListener('click', () => $('helpDialog').close());
$('helpDialog').addEventListener('click', event => { if (event.target === $('helpDialog')) $('helpDialog').close(); });

function animate(now) {
  const delta = Math.min(now - lastFrame, 150);
  lastFrame = now;
  if (speed) {
    accumulator += delta * speed;
    const batchStart = performance.now();
    let steps = 0;
    while (accumulator >= TICK_MS && steps < PERFORMANCE.simulation.maxTicksPerBatch && (steps === 0 || performance.now() - batchStart < PERFORMANCE.simulation.batchBudgetMs)) {
      world.stepDay();
      accumulator -= TICK_MS;
      steps++;
    }
  }
  if (now - lastGlobalUpdate >= PERFORMANCE.ui.globalRefreshMs) {
    updateGlobal();
    lastGlobalUpdate = now;
  }
  if (now - lastDraw >= 1000 / PERFORMANCE.render.targetFPS) {
    drawMap();
    lastDraw = now;
  }
  requestAnimationFrame(animate);
}

refresh();
requestAnimationFrame(animate);
