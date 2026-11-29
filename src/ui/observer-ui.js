import { PERFORMANCE } from '../../rules/index.js';

const node = (tag, className, content) => {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (content != null) item.textContent = content;
  return item;
};

export function createObserverUI(layerPicker) {
  const stage = document.querySelector('.world-stage');
  const layout = document.querySelector('.layout');
  const toolbar = stage.querySelector('.stage-toolbar');
  const topbar = document.querySelector('.topbar');
  const global = node('div', 'global-strip');
  global.setAttribute('aria-live', 'off');
  topbar.insertBefore(global, topbar.querySelector('.top-actions'));

  const layerControls = node('div', 'layer-controls');
  layerControls.append(node('span', 'eyebrow', '地圖圖層'), layerPicker);
  toolbar.append(layerControls);

  const drawers = node('div', 'observer-drawers');
  const tools = node('details', 'observer-drawer tools-drawer');
  tools.append(node('summary', '', '事件與操作'));
  tools.append(document.querySelector('.intervention-panel'));
  const history = node('details', 'observer-drawer history-drawer');
  history.append(node('summary', '', '文明歷史'));
  document.getElementById('downloadLog').textContent = '下載歷史摘要與事件';
  history.append(document.querySelector('.history-panel'));
  const debug = node('details', 'observer-drawer debug-drawer');
  debug.append(node('summary', '', '詳細資料與效能'));
  const debugBody = node('div', 'debug-body');
  debugBody.append(document.querySelector('.left-sidebar'), document.querySelector('.details-panel'));
  const profile = node('pre', 'profile-report');
  const profileToggle = node('label', 'profile-toggle');
  const checkbox = node('input'); checkbox.type = 'checkbox';
  profileToggle.append(checkbox, document.createTextNode(' 啟用效能量測'));
  debugBody.prepend(profileToggle, profile);
  debug.append(debugBody);
  drawers.append(tools, history, debug);
  stage.append(drawers);

  const panel = node('aside', 'settlement-snapshot');
  panel.id = 'settlementSnapshot'; panel.hidden = true;
  const header = node('div', 'snapshot-header');
  const title = node('h2', '', '聚落');
  const actions = node('div', 'snapshot-actions');
  const refresh = node('button', 'text-button', '更新資料'); refresh.type = 'button';
  const close = node('button', 'icon-button', '×'); close.type = 'button'; close.setAttribute('aria-label', '關閉聚落資訊');
  actions.append(refresh, close); header.append(title, actions);
  const stamp = node('p', 'snapshot-stamp');
  const body = node('div', 'snapshot-body');
  panel.append(header, stamp, body);
  layout.append(panel);

  const chooser = node('div', 'settlement-chooser'); chooser.hidden = true; toolbar.append(chooser);
  return { global, tools, history, debug, profile, profileToggle: checkbox, panel, title, stamp, body, refresh, close, chooser };
}

export function renderSnapshot(ui, snapshot) {
  ui.panel.hidden = !snapshot;
  document.querySelector('.layout').classList.toggle('has-snapshot', !!snapshot);
  if (!snapshot) return;
  ui.title.textContent = snapshot.name;
  ui.title.style.color = snapshot.color;
  ui.stamp.textContent = `第 ${Math.floor(snapshot.month / 12) + 1} 年 · 第 ${snapshot.month % 12 + 1} 月的固定快照`;
  const body = ui.body; body.replaceChildren();
  let section = body;
  const add = (label, value) => {
    const row = node('div', 'snapshot-row');
    row.append(node('span', '', label), node('strong', '', String(value)));
    section.append(row);
  };
  const pop = snapshot.populationSummary;
  add('共同體', snapshot.polityName);
  add('人口 / 勞動力', `${snapshot.population} / ${snapshot.availableLabor}`);
  add('近一年出生 / 死亡', `${pop?.year.births ?? 0} / ${pop?.year.deaths ?? 0}`);
  add('糧食儲備天數', snapshot.reserveDays.toFixed(1));
  add('承載估計（糧 / 屋）', `${pop?.carryingCapacity.food ?? '未知'} / ${pop?.carryingCapacity.housing ?? '未知'}`);
  add('住宅 / 農田 / 牧場', `${snapshot.houses} / ${snapshot.fields} / ${snapshot.pens}`);
  add('工具與建材', `${snapshot.tools} 件 · 木 ${snapshot.wood.toFixed(1)}`);
  add('邊境爭議', snapshot.conflicts.length ? snapshot.conflicts.map(item => item.status).join('、') : '無');
  add('成長限制', pop?.bottleneck || snapshot.bottleneck);
  const details = node('details', 'snapshot-more');
  details.append(node('summary', '', '詳細人口、生產與工程'));
  body.append(details);
  section = details;
  add('發展階段', ({ independent: '獨立聚落', dependent: '依賴殖居地', 'semi-independent': '半自給聚落', annexed: '附屬聚落', abandoned: '荒廢聚落' })[snapshot.stage] || snapshot.stage);
  add('聚落層級', snapshot.tier);
  add('政治狀態 / 自治能力', `${snapshot.polityStatus} / ${snapshot.autonomyScore ?? '未知'}`);
  add('共同體發展目標', snapshot.polityGoals.join('、') || '未設定');
  if (snapshot.parentName) add('母聚落', snapshot.parentName);
  if (pop) {
    add('近十年出生 / 死亡', `${pop.decade.births} / ${pop.decade.deaths}`);
    add('近一年遷入 / 遷出', `${pop.year.arrivals} / ${pop.year.departures}`);
    add('兒童 / 成人 / 長者', `${pop.current.children} / ${pop.current.adults} / ${pop.current.elderly}`);
    add('可生育女性 / 近期伴侶接觸', `${pop.current.fertileWomen} / ${pop.current.partneredWomen}`);
    add('照護容量估計', pop.carryingCapacity.care ?? '未知');
    add('成長限制明細', pop.current.blockers.join('、') || '無');
  }
  add('人口 / 可用勞動力', `${snapshot.population} / ${snapshot.availableLabor}`);
  add('實際控制地塊', snapshot.territoryTiles);
  add('糧食營養 / 儲備天數', `${snapshot.food.toFixed(1)} / ${snapshot.reserveDays.toFixed(1)}`);
  add('糧食缺口', snapshot.production.gap.toFixed(1));
  add('木材 / 茅草 / 石材 / 種子', `${snapshot.wood.toFixed(1)} / ${snapshot.thatch.toFixed(1)} / ${snapshot.stone.toFixed(1)} / ${snapshot.seeds.toFixed(1)}`);
  add('住宅 / 農田 / 牧場', `${snapshot.houses} / ${snapshot.fields} / ${snapshot.pens}`);
  add('近期農產 / 畜產', `${snapshot.production.harvest.toFixed(1)} / ${snapshot.production.livestock.toFixed(1)}`);
  add('發展目標', snapshot.goals.join('、') || '未設定');
  add('主要限制', snapshot.bottleneck);
  const profiles = Object.entries(snapshot.production.profiles);
  if (profiles.length) {
    section.append(node('h3', '', '生產方式'));
    for (const [name, value] of profiles) add(({ gathering: '採集', hunting: '狩獵', farming: '農業', husbandry: '畜牧' })[name] || name, `效用 ${value.utility} · 淨產 ${value.netOutput.toFixed(1)}${name === 'husbandry' ? ` · 資產 ${value.assetValue.toFixed(1)}` : ''}`);
  }
  section.append(node('h3', '', `共同工程（${snapshot.projectCount}）`));
  for (const item of snapshot.projects) add(item.name, `${item.progress}/${item.work} 工日 · ${item.participants} 人`);
  if (!snapshot.projects.length) section.append(node('p', 'snapshot-empty', '目前沒有共同工程'));
  if (snapshot.history.length) {
    section.append(node('h3', '', '重要歷史'));
    for (const item of snapshot.history.slice(0, PERFORMANCE.ui.maxVisibleProjects)) section.append(node('p', 'snapshot-history', item.message));
  }
}
