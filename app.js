import { World, SPECIES } from './sim.js';
import { renderWorld, renderChart, tileFromPointer } from './render.js';

const $ = id => document.getElementById(id);
let world = new World();
let speed = 1;
let selected = null;
let pendingEvent = null;
let lastFrame = performance.now();
let accumulator = 0;
let lastDraw = 0;
const TICK_MS = 900;
const eventLabels = { meteor: '隕石', dinosaur: '放出恐龍', plague: '瘟疫', fire: '野火', flood: '洪水', drought: '乾旱', storm: '暴風雨' };

function updateStats() {
  const summary = world.summary();
  $('date').textContent = `第 ${summary.year} 年 · ${summary.season}`;
  $('weather').textContent = `${summary.weather.icon} ${summary.weather.name}`;
  $('food').textContent = summary.food;
  $('era').textContent = summary.technology.farming ? '農耕聚落' : summary.technology.tools ? '石器時代' : summary.technology.fire ? '火種時代' : '原始聚落';
  $('humanCount').textContent = summary.people;
  for (const key of Object.keys(SPECIES)) $(`${key}Count`).textContent = summary.animals[key];
  $('dinosaurRow').hidden = !summary.animals.dinosaur && !world.history.some(h => h.dinosaur > 0);
  $('births').textContent = summary.births;
  $('deaths').textContent = summary.deaths;
  $('stageTitle').textContent = pendingEvent ? `選擇${eventLabels[pendingEvent]}的發生位置` : speed ? '正在觀察島嶼' : '時間已暫停';
  renderChart($('chart'), world.history);
}

function updateLog() {
  const log = $('eventLog');
  log.replaceChildren(...world.logs.slice(0, 8).map(entry => {
    const item = document.createElement('li');
    item.className = `log-${entry.type}`;
    const stamp = document.createElement('span');
    stamp.textContent = `第 ${Math.floor(entry.month / 12) + 1} 年 · ${['春', '夏', '秋', '冬'][Math.floor((entry.month % 12) / 3)]}`;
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
  const terrain = { water: '海洋', sand: '海岸', grass: '草地', forest: '森林', hill: '丘陵' }[cell.terrain];
  const localPeople = world.people.filter(p => p.x === cell.x && p.y === cell.y);
  const animals = Object.keys(SPECIES).map(key => `${SPECIES[key].name} ${world.animals.filter(a => a.species === key && a.x === cell.x && a.y === cell.y).length}`).filter(text => !text.endsWith(' 0'));
  const details = $('tileDetails');
  details.replaceChildren();
  const heading = document.createElement('div'); heading.className = 'detail-heading'; heading.textContent = `${terrain} · ${cell.x}, ${cell.y}`;
  const add = (label, value) => { const row = document.createElement('div'); row.className = 'detail-row'; const a = document.createElement('span'); a.textContent = label; const b = document.createElement('strong'); b.textContent = value; row.append(a, b); details.append(row); };
  details.append(heading);
  if (cell.terrain === 'water') { const note = document.createElement('p'); note.textContent = '海水環繞島嶼，陸地生命無法在這裡定居。'; details.append(note); return; }
  add('植被', `${Math.round(cell.plants)} / ${Math.round(cell.fertility * 100)}`);
  add('水分', `${Math.round(cell.moisture)}%`);
  add('人類', `${localPeople.length} 人`);
  add('動物', animals.join(' · ') || '無');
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
  $('coordinate').textContent = world.getCell(tile.x, tile.y) ? `${tile.x}, ${tile.y} · ${world.isLand(tile.x, tile.y) ? '陸地' : '海洋'}` : '44 × 32 格';
});
$('worldCanvas').addEventListener('pointerleave', () => { $('coordinate').textContent = '44 × 32 格'; });

$('resetBtn').addEventListener('click', () => {
  world = new World(); selected = null; pendingEvent = null; accumulator = 0;
  document.querySelectorAll('.event-button').forEach(button => button.classList.remove('active'));
  $('eventHint').textContent = '事件會影響食物、健康與繁衍。';
  $('tileDetails').innerHTML = '<span class="empty-icon">⌖</span><p>選擇地圖上的一格，查看地形、植被與生命。</p>';
  $('worldCanvas').classList.remove('aiming');
  refresh();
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
    while (accumulator >= TICK_MS && steps < 12) { world.step(); accumulator -= TICK_MS; steps++; }
    if (steps) { updateStats(); updateLog(); updateDetails(); }
  }
  if (now - lastDraw > 80) { renderWorld($('worldCanvas'), world, selected, !!pendingEvent); lastDraw = now; }
  requestAnimationFrame(animate);
}

refresh();
requestAnimationFrame(animate);
