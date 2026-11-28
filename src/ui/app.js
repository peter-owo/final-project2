import { World, SPECIES } from '../simulation/World.js';
import { renderWorld, renderChart, tileFromPointer } from './render.js';
import { WORLD, TERRAIN, EVENTS, BUILDINGS, KNOWLEDGE } from '../../rules/index.js';
import { saveWorld, loadWorld } from '../simulation/persistence.js';

const $ = id => document.getElementById(id);
let world = new World();
let speed = 1;
let selected = null;
let pendingEvent = null;
let lastFrame = performance.now();
let accumulator = 0;
let lastDraw = 0;
let visibleLogCount = 20;
const TICK_MS = 80;
const eventLabels = { ...Object.fromEntries(Object.entries(EVENTS).map(([key, value]) => [key, value.name])), dinosaur: '放出恐龍' };

function updateStats() {
  const summary = world.summary();
  $('date').textContent = `第 ${summary.year} 年 · ${summary.season} · 第 ${summary.day} 天`;
  $('weather').textContent = `${summary.weather.icon} ${summary.weather.name} · ${summary.temperature}°C`;
  $('food').textContent = `${summary.food} / ${summary.foodCapacity}`;
  $('foodTypes').textContent = `${summary.foodByType.berries} / ${summary.foodByType.grain} / ${summary.foodByType.meat}`;
  $('foodFreshness').textContent = `${summary.foodFreshness.berries}% / ${summary.foodFreshness.grain}% / ${summary.foodFreshness.meat}%`;
  $('houses').textContent = `${summary.houses}（${summary.houseTypes.thatch} / ${summary.houseTypes.wood} / ${summary.houseTypes.stone}）`;
  $('housing').textContent = `${summary.people - summary.homeless} / ${summary.housingCapacity} · 露宿 ${summary.homeless}`;
  $('building').textContent = summary.construction;
  $('materials').textContent = `${summary.wood} / ${summary.seeds}`;
  $('buildingMaterials').textContent = `${summary.thatch} / ${summary.stone}`;
  $('wildFood').textContent = `${summary.berries} / ${summary.fertility}%`;
  $('farmPlots').textContent = `${summary.farmPlots} / ${summary.soil}`;
  $('treeCount').textContent = summary.trees;
  $('households').textContent = `${summary.households} / ${summary.couples}`;
  $('pregnancies').textContent = `${summary.pregnancies} / ${summary.availableBeds}`;
  $('enclosures').textContent = `${summary.enclosures} / ${summary.captiveAnimals}`;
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
  renderChart($('chart'), world.history);
}

function updateLog() {
  const log = $('eventLog');
  $('historyCount').textContent = `${world.logs.length} 件 · ${world.monthlyRecords.length} 月`;
  $('loadMoreLog').hidden = world.logs.length <= visibleLogCount;
  log.replaceChildren(...world.logs.slice(0, visibleLogCount).map(entry => {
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
    if (person.decision?.reason) add('決策原因', person.decision.reason);
    if (person.plan) add('長期計畫', `${KNOWLEDGE[person.plan.kind]?.name || person.plan.kind} · ${person.plan.progress}/${KNOWLEDGE[person.plan.kind]?.duration || '?'} 月 · ${person.plan.status}`);
    const knowledge = Object.entries(person.knowledge || {}).map(([kind, record]) => `${KNOWLEDGE[kind]?.name || kind}：${record.status}${record.status === 'learned' ? '' : ` (${record.evidence})`}`);
    add('個人知識', knowledge.join('、') || '尚無紀錄');
    if (person.decision?.candidates?.length) add('研究候選', person.decision.candidates.map(option => `${KNOWLEDGE[option.kind].name} ${option.utility}`).join('、'));
  }
  add('動物', animals.join(' · ') || '無');
  const house = world.village.houses.find(item => item.x === cell.x && item.y === cell.y);
  if (house) add('房子', `${BUILDINGS[house.type].name} · 生命 ${Math.round(house.health)} · 住戶 ${world.people.filter(person => person.homeId === house.id).length}/${BUILDINGS[house.type].residents} · 倉庫 ${BUILDINGS[house.type].storage}`);
  if (house) add('預約床位', world.reservedBeds(house.id));
  const pen = world.penAt(cell.x, cell.y);
  if (pen) {
    const herd = world.herdSummary(pen);
    const status = { damaged: '待修理', empty: '空置', 'feed-shortage': '飼料不足', overcrowded: '擁擠', breeding: '繁殖中', understocked: '待配對' }[herd.status];
    const goal = { 'secure-feed': '補足飼料', restock: '尋找動物', 'find-mate': '尋找配偶', 'reduce-herd': '降低密度', maintain: '維持族群' }[herd.managementGoal];
    add('木柵圈', `#${pen.id} · 耐久 ${Math.round(pen.health)} · ${world.penOccupancy(pen)}/3 隻 · ${status}`);
    add('族群', `雌 ${herd.femaleCount} · 雄 ${herd.maleCount} · 幼獸 ${herd.juvenileCount} · 懷孕 ${herd.pregnantCount}`);
    add('食物與管理', `牧草 ${Math.round(herd.forage)} · 穀物 ${herd.feedReserve.toFixed(1)} · ${goal}`);
    add('溫馴性與世代', `${Math.round(herd.averageDocility * 100)}% · 第 ${herd.highestGeneration} 代`);
  }
  const penSite = world.village.penConstruction.find(site => site.x === cell.x && site.y === cell.y);
  if (penSite) add('木柵圈施工', `${penSite.progress}/20 工日`);
  const construction = world.village.construction.find(site => site.x === cell.x && site.y === cell.y);
  if (construction) add('施工', `${BUILDINGS[construction.type].name} · ${construction.progress}/${BUILDINGS[construction.type].work} 工日`);
  const localAnimals = world.animals.filter(animal => animal.x === cell.x && animal.y === cell.y);
  if (localAnimals.length) add('動物平均生命 / 飢餓', `${Math.round(localAnimals.reduce((sum, animal) => sum + animal.health, 0) / localAnimals.length)} / ${Math.round(localAnimals.reduce((sum, animal) => sum + animal.hunger, 0) / localAnimals.length)}`);
  if (localAnimals.length) add('觀察中的動物', localAnimals.slice(0, 3).map(animal => `#${animal.id} ${SPECIES[animal.species].name} · 飢餓${Math.round(animal.hunger)} · 壓力${Math.round(animal.stress)} · ${animal.enclosureId ? `圈養於 #${animal.enclosureId}` : '野生'}`).join('、'));
  if (cell.hazard) add('環境', { fire: '野火', flood: '淹水', crater: '隕石坑' }[cell.hazard]);
  if (cell.settlement) add('地標', '人類聚落');
}

function refresh() { updateStats(); updateLog(); updateDetails(); renderWorld($('worldCanvas'), world, selected, !!pendingEvent); }

document.querySelectorAll('.speed-button').forEach(button => button.addEventListener('click', () => {
  speed = Number(button.dataset.speed);
  accumulator = 0;
  document.querySelectorAll('.speed-button').forEach(other => other.classList.toggle('active', other === button));
  updateStats();
}));

document.querySelectorAll('.event-button').forEach(button => button.addEventListener('click', () => {
  pendingEvent = pendingEvent === button.dataset.event ? null : button.dataset.event;
  document.querySelectorAll('.event-button').forEach(other => other.classList.toggle('active', other.dataset.event === pendingEvent));
  $('eventHint').textContent = pendingEvent ? `點選島上任一塊陸地，施放${eventLabels[pendingEvent]}。` : '事件會影響食物、健康與繁衍。';
  $('worldCanvas').classList.toggle('aiming', !!pendingEvent);
  refresh();
}));

$('worldCanvas').addEventListener('click', event => {
  const tile = tileFromPointer($('worldCanvas'), event);
  if (!world.getCell(tile.x, tile.y)) return;
  selected = tile;
  if (pendingEvent && world.isLand(tile.x, tile.y)) {
    world.trigger(pendingEvent, tile);
    pendingEvent = null;
    document.querySelectorAll('.event-button').forEach(button => button.classList.remove('active'));
    $('eventHint').textContent = '事件會影響食物、健康與繁衍。';
    $('worldCanvas').classList.remove('aiming');
  }
  refresh();
});

$('worldCanvas').addEventListener('pointermove', event => {
  const tile = tileFromPointer($('worldCanvas'), event);
  $('coordinate').textContent = world.getCell(tile.x, tile.y) ? `${tile.x}, ${tile.y} · ${world.isLand(tile.x, tile.y) ? '陸地' : '海洋'}` : `${WORLD.width} × ${WORLD.height} 格`;
});
$('worldCanvas').addEventListener('pointerleave', () => { $('coordinate').textContent = `${WORLD.width} × ${WORLD.height} 格`; });

$('resetBtn').addEventListener('click', () => {
  world = new World(); selected = null; pendingEvent = null; accumulator = 0; visibleLogCount = 20;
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
    world = restored; selected = null; pendingEvent = null; accumulator = 0; visibleLogCount = 20;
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
    let steps = 0;
    while (accumulator >= TICK_MS && steps < 12) { world.stepDay(); accumulator -= TICK_MS; steps++; }
    if (steps) { updateStats(); updateLog(); updateDetails(); }
  }
  if (now - lastDraw > 80) { renderWorld($('worldCanvas'), world, selected, !!pendingEvent); lastDraw = now; }
  requestAnimationFrame(animate);
}

refresh();
requestAnimationFrame(animate);
