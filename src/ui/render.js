import { WIDTH, HEIGHT, SPECIES } from '../simulation/World.js';
import { PERFORMANCE } from '../../rules/index.js';

const TILE = 20;
const terrainCache = new WeakMap();
const overlayCache = new WeakMap();
const COLORS = { water: '#204c59', sand: '#c7b78c', grass: '#698e65', forest: '#3f7359', hill: '#738475', mountain: '#8b908a', valley: '#80a46d' };

function prepare(canvas, width, height) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  canvas.style.aspectRatio = `${width} / ${height}`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

export function invalidateTerrainCache(world) { terrainCache.delete(world); overlayCache.delete(world); }

function terrainCanvas(world) {
  const existing = terrainCache.get(world);
  if (existing?.month === world.month && existing.topology === (world._pathTopology || 0)) return existing.canvas;
  const canvas = existing?.canvas || document.createElement('canvas');
  const scale = Math.min(1, 128 / world.width, 96 / world.height);
  if (canvas.width !== Math.round(world.width * TILE * scale)) canvas.width = Math.round(world.width * TILE * scale);
  if (canvas.height !== Math.round(world.height * TILE * scale)) canvas.height = Math.round(world.height * TILE * scale);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = false;
  for (const row of world.cells) for (const cell of row) {
    ctx.fillStyle = cell.terrain === 'water' && cell.waterKind !== 'sea' ? '#326978' : COLORS[cell.terrain];
    ctx.fillRect(cell.x * TILE, cell.y * TILE, TILE, TILE);
  }
  terrainCache.set(world, { month: world.month, topology: world._pathTopology || 0, canvas });
  return canvas;
}

export function renderWorld(canvas, world, selected = null, aim = false, layer = 'terrain', speed = 1, snapshot = null) {
  const scale = Math.min(1, 128 / world.width, 96 / world.height);
  const width = world.width * TILE * scale;
  const height = world.height * TILE * scale;
  const ctx = prepare(canvas, width, height);
  canvas.dataset.mapWidth = world.width;
  canvas.dataset.mapHeight = world.height;
  ctx.scale(scale, scale);
  const now = performance.now();
  let tileLayer = overlayCache.get(world);
  if (!tileLayer || tileLayer.month !== world.month || tileLayer.topology !== (world._pathTopology || 0) || tileLayer.layer !== layer || now - tileLayer.refreshed >= PERFORMANCE.render.overlayRefreshMs) {
    const layerCanvas = tileLayer?.canvas || document.createElement('canvas');
    if (layerCanvas.width !== Math.round(width)) layerCanvas.width = Math.round(width);
    if (layerCanvas.height !== Math.round(height)) layerCanvas.height = Math.round(height);
    tileLayer = { canvas: layerCanvas, month: world.month, topology: world._pathTopology || 0, layer, refreshed: now };
    overlayCache.set(world, tileLayer);
    const ctx = layerCanvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(terrainCanvas(world), 0, 0, world.width * TILE, world.height * TILE);
    const time = now / 1000;
    const placeById = new Map(world.settlements.map(place => [place.id, place]));
  for (const row of world.cells) for (const cell of row) {
    const x = cell.x * TILE, y = cell.y * TILE;
    if (cell.terrain === 'water') {
      if ((cell.x * 7 + cell.y * 13) % 9 === 0) {
        ctx.strokeStyle = `rgba(175,220,220,${0.14 + Math.sin(time * 1.8 + cell.x) * 0.055})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x + 5, y + 11); ctx.quadraticCurveTo(x + 10, y + 8, x + 15, y + 11); ctx.stroke();
      }
      continue;
    }
    if (layer !== 'terrain') {
      const value = layer === 'resources' ? Math.min(100, (cell.berries || 0) * 5 + (cell.stoneDeposit || 0) * 2 + (cell.tree?.size || 0)) : layer === 'landUse' ? (cell.landUse && cell.landUse !== 'wild' ? 80 : 10) : layer === 'control' ? Math.min(100, Math.max(...Object.values(world.territory?.[`${cell.x},${cell.y}`] || { none: 0 }))) : layer === 'activity' ? (cell.activityIntensity || 0) : layer === 'development' ? (cell.development || 0) : layer === 'security' ? (cell.security || 0) : layer === 'value' ? (cell.landValue || 0) : layer === 'contest' ? (cell.contestation || 0) * 100 : 0;
      if (layer === 'owner' || layer === 'polity') {
        const strongest = world.territory?.[`${cell.x},${cell.y}`];
        const influenceId = strongest && Object.entries(strongest).sort((a, b) => b[1] - a[1])[0]?.[0];
        const place = placeById.get(layer === 'owner' ? cell.ownerSettlementId : Number(influenceId));
        const polity = world.polities.find(item => item.id === place?.polityId);
        ctx.fillStyle = place ? `${layer === 'polity' ? (placeById.get(polity?.capitalId)?.color || place.color) : place.color}88` : 'rgba(25,38,39,.48)';
      } else if (layer === 'conflict') {
        const dispute = world.conflicts.find(item => ['proposed', 'negotiating', 'active'].includes(item.status) && Math.abs(item.border.x - cell.x) <= 2 && Math.abs(item.border.y - cell.y) <= 2);
        ctx.fillStyle = dispute ? dispute.status === 'active' ? 'rgba(220,65,72,.68)' : 'rgba(235,174,68,.52)' : `rgba(211,71,71,${Math.max(0.04, (cell.contestation || 0) * 0.4)})`;
      } else ctx.fillStyle = `rgba(${layer === 'security' || layer === 'control' ? '61,170,118' : layer === 'contest' ? '211,71,71' : layer === 'resources' ? '101,179,225' : '235,183,75'},${Math.max(0.06, value / 135)})`;
      ctx.fillRect(x, y, TILE, TILE);
    }
    const influence = layer !== 'terrain' && world.territory?.[`${cell.x},${cell.y}`];
    if (influence) {
      const [owner, strength] = Object.entries(influence).reduce((best, entry) => entry[1] > best[1] ? entry : best, ['', 0]);
      const place = placeById.get(Number(owner));
      if (place && strength > 1) { ctx.fillStyle = place.color + '18'; ctx.fillRect(x, y, TILE, TILE); }
    }
    if (cell.fertility < 0.35) { ctx.fillStyle = `rgba(92,75,55,${(0.35 - cell.fertility) * 0.9})`; ctx.fillRect(x, y, TILE, TILE); }
    if (cell.terrain === 'sand') {
      ctx.fillStyle = 'rgba(255,245,203,.15)';
      ctx.fillRect(x + 3, y + 3, 2, 2);
    }
    if (cell.terrain === 'grass' || cell.terrain === 'forest') {
      ctx.fillStyle = cell.plants < 12 ? 'rgba(63,67,49,.4)' : 'rgba(192,217,141,.45)';
      const amount = cell.plants > 35 ? 3 : cell.plants > 10 ? 2 : 1;
      for (let i = 0; i < amount; i++) {
        const px = x + 3 + ((cell.x * 13 + cell.y * 7 + i * 6) % 13);
        const py = y + 4 + ((cell.x * 3 + cell.y * 11 + i * 8) % 12);
        ctx.fillRect(px, py, 2, 3);
      }
      if (cell.berries >= 1) { ctx.fillStyle = '#c87957'; ctx.fillRect(x + 4, y + 12, 2, 2); }
      if (cell.thatch >= 4) { ctx.fillStyle = '#d6bd77'; ctx.fillRect(x + 15, y + 8, 1, 5); }
    }
    if (cell.tree) {
      const canopy = cell.tree.size >= 55 ? 12 : cell.tree.size >= 25 ? 8 : 5;
      const left = x + Math.floor((TILE - canopy) / 2);
      ctx.fillStyle = '#754d39'; ctx.fillRect(x + 9, y + 11, 3, 7);
      ctx.fillStyle = cell.tree.health < 40 ? '#7c8560' : cell.tree.size < 25 ? '#83ab69' : '#285b48';
      ctx.fillRect(left, y + 4, canopy, 5);
      ctx.fillRect(left + 2, y + 1, canopy - 4, 3);
      ctx.fillRect(left + 2, y + 9, canopy - 4, 3);
    }
    if (cell.terrain === 'hill' || cell.terrain === 'mountain') {
      ctx.fillStyle = '#a9aa8d';
      ctx.beginPath(); ctx.moveTo(x + 3, y + 15); ctx.lineTo(x + 9, y + 5); ctx.lineTo(x + 17, y + 15); ctx.fill();
    }
    if (cell.hazard) {
      ctx.fillStyle = { fire: 'rgba(234,93,45,.58)', flood: 'rgba(68,161,187,.56)', crater: 'rgba(42,36,37,.56)' }[cell.hazard];
      ctx.fillRect(x, y, TILE, TILE);
      if (cell.hazard === 'fire') { ctx.fillStyle = '#ffd57d'; ctx.beginPath(); ctx.arc(x + 10, y + 10, 3, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  }
  ctx.drawImage(tileLayer.canvas, 0, 0, world.width * TILE, world.height * TILE);
  for (const field of world.settlements.flatMap(place => place.fields)) {
    const x = field.x * TILE, y = field.y * TILE;
    ctx.fillStyle = (field.damage || 0) > 0.4 ? '#905848' : '#806944'; ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = field.phase === 'ripe' ? '#dfc16e' : field.phase === 'growing' ? '#8fab65' : '#a08458';
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 3 + i * 6, y + 3, 2, 14);
  }
  for (const cell of world.landCells()) if (cell.barrier) {
    const x = cell.x * TILE, y = cell.y * TILE;
    ctx.fillStyle = cell.barrier.kind === 'gate' ? '#e1c783' : cell.barrier.kind === 'wall' ? '#b0aaa0' : '#c79a66';
    ctx.fillRect(x + 3, y + 7, 14, 5);
    if (cell.barrier.kind === 'gate') { ctx.fillStyle = '#493e38'; ctx.fillRect(x + 8, y + 9, 4, 7); }
  }
  for (const project of world.settlements.flatMap(place => place.defenseProjects)) {
    ctx.strokeStyle = '#e8ba7b'; ctx.strokeRect(project.x * TILE + 3, project.y * TILE + 3, 14, 14);
  }
  for (const pen of world.allPens()) {
    for (const cell of world.penCells(pen)) {
      const x = cell.x * TILE, y = cell.y * TILE;
      ctx.fillStyle = 'rgba(142,105,62,.16)'; ctx.fillRect(x, y, TILE, TILE);
      ctx.strokeStyle = pen.health < 30 ? '#8d6753' : '#d4aa6d'; ctx.lineWidth = 2;
      if (!world.penCells(pen).some(other => other.x === cell.x - 1 && other.y === cell.y)) { ctx.beginPath(); ctx.moveTo(x + 1, y); ctx.lineTo(x + 1, y + TILE); ctx.stroke(); }
      if (!world.penCells(pen).some(other => other.x === cell.x + 1 && other.y === cell.y)) { ctx.beginPath(); ctx.moveTo(x + TILE - 1, y); ctx.lineTo(x + TILE - 1, y + TILE); ctx.stroke(); }
      if (!world.penCells(pen).some(other => other.x === cell.x && other.y === cell.y - 1)) { ctx.beginPath(); ctx.moveTo(x, y + 1); ctx.lineTo(x + TILE, y + 1); ctx.stroke(); }
      if (!world.penCells(pen).some(other => other.x === cell.x && other.y === cell.y + 1)) { ctx.beginPath(); ctx.moveTo(x, y + TILE - 1); ctx.lineTo(x + TILE, y + TILE - 1); ctx.stroke(); }
    }
    ctx.fillStyle = '#e5c68e'; ctx.fillRect(pen.x * TILE + 8, pen.y * TILE + 15, 5, 3);
  }
  for (const site of world.settlements.flatMap(place => place.penConstruction)) {
    const x = site.x * TILE, y = site.y * TILE;
    ctx.strokeStyle = '#a17a53'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = '#e7c78b'; ctx.fillRect(x + 4, y + 9, Math.max(2, 12 * site.progress / 20), 3);
  }
  for (const house of world.settlements.flatMap(place => place.houses)) {
    const x = house.x * TILE, y = house.y * TILE;
    ctx.fillStyle = house.health < 40 ? '#695f58' : { thatch: '#dfbe81', wood: '#a67854', stone: '#b8b9ac' }[house.type];
    ctx.fillRect(x + 3, y + 7, 14, 11);
    ctx.fillStyle = house.health < 40 ? '#574b48' : { thatch: '#aa8754', wood: '#714936', stone: '#7b827e' }[house.type];
    ctx.fillRect(x + 5, y + 4, 10, 3);
    ctx.fillRect(x + 7, y + 2, 6, 2);
    ctx.fillStyle = '#503f35';
    ctx.fillRect(x + 9, y + 12, 4, 6);
    ctx.fillStyle = '#f5e2a8';
    ctx.fillRect(x + 5, y + 11, 2, 3);
  }
  for (const site of world.settlements.flatMap(place => place.construction)) {
    const x = site.x * TILE, y = site.y * TILE;
    ctx.fillStyle = '#70523e'; ctx.fillRect(x + 3, y + 12, 14, 5);
    ctx.fillStyle = '#e7c78b'; ctx.fillRect(x + 4, y + 9, Math.max(2, 12 * site.progress / Math.max(1, { thatch: 24, wood: 48, stone: 90 }[site.type])), 3);
  }
  for (const place of world.settlements) {
    const villageX = place.x * TILE, villageY = place.y * TILE;
    ctx.fillStyle = place.color + '40';
    ctx.beginPath(); ctx.arc(villageX + 10, villageY + 10, 27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = place.color;
    ctx.beginPath(); ctx.moveTo(villageX + 2, villageY + 10); ctx.lineTo(villageX + 10, villageY + 2); ctx.lineTo(villageX + 18, villageY + 10); ctx.fill();
    ctx.fillStyle = '#704d38'; ctx.fillRect(villageX + 5, villageY + 10, 11, 9);
    ctx.fillStyle = place.color; ctx.fillRect(villageX + 9, villageY + 13, 4, 6);
  }
  for (const team of world.expeditions.filter(item => ['outbound', 'camping', 'returning'].includes(item.status))) {
    ctx.strokeStyle = '#f3d58d'; ctx.lineWidth = 2; ctx.beginPath();
    for (const [i, point] of team.route.entries()) i ? ctx.lineTo(point.x * TILE + 10, point.y * TILE + 10) : ctx.moveTo(point.x * TILE + 10, point.y * TILE + 10);
    ctx.stroke();
    ctx.strokeStyle = '#ffe9a4'; ctx.strokeRect(team.target.x * TILE + 4, team.target.y * TILE + 4, 12, 12);
    if (team.camp) { ctx.fillStyle = '#a46d4e'; ctx.fillRect(team.camp.x * TILE + 4, team.camp.y * TILE + 9, 12, 8); }
  }
  const movementTraces = world.consumeVisualSteps();
  if (speed >= 4) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (const trace of movementTraces) {
      ctx.strokeStyle = trace.species ? SPECIES[trace.species]?.color || '#d7c990' : '#f5dca3';
      ctx.beginPath();
      let drawing = false;
      for (const point of trace.points) {
        if (!point) { drawing = false; continue; }
        const x = point[0] * TILE + TILE / 2, y = point[1] * TILE + TILE / 2;
        if (drawing) ctx.lineTo(x, y); else { ctx.moveTo(x, y); drawing = true; }
      }
      ctx.stroke();
    }
    ctx.restore();
  }
  const counters = new Map();
  for (const animal of world.animals) {
    const key = `${animal.x},${animal.y}`;
    const count = counters.get(key) || 0; counters.set(key, count + 1);
    const x = animal.x * TILE + 7 + (count % 2) * 7, y = animal.y * TILE + 8 + Math.floor(count / 2) * 5;
    ctx.fillStyle = SPECIES[animal.species].color;
    ctx.beginPath(); ctx.ellipse(x, y, animal.species === 'dinosaur' ? 6 : 4.5, animal.species === 'dinosaur' ? 4.5 : 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(x + 2, y + 1, 1.5, 4);
    if (animal.species === 'deer') { ctx.strokeStyle = '#eee2b6'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 2, y - 2); ctx.lineTo(x - 4, y - 5); ctx.moveTo(x + 1, y - 2); ctx.lineTo(x + 3, y - 5); ctx.stroke(); }
  }
  counters.clear();
  for (const person of world.people) {
    const key = `${person.x},${person.y}`;
    const count = counters.get(key) || 0; counters.set(key, count + 1);
    const x = person.x * TILE + 5 + (count % 3) * 5, y = person.y * TILE + 9 + Math.floor(count / 3) * 5;
    ctx.fillStyle = person.disease ? '#b4a4b8' : '#f0d49f';
    ctx.beginPath(); ctx.arc(x, y - 3, 2.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = person.disease ? '#7a5974' : world.settlementOf(person).color;
    ctx.fillRect(x - 2.5, y, 5, 5);
  }
  if (snapshot?.boundary?.length) {
    ctx.save(); ctx.strokeStyle = snapshot.color; ctx.lineWidth = 2.5; ctx.shadowColor = snapshot.color; ctx.shadowBlur = 4;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of snapshot.boundary) { ctx.moveTo(x1 * TILE, y1 * TILE); ctx.lineTo(x2 * TILE, y2 * TILE); }
    ctx.stroke(); ctx.restore();
  }
  if (selected && world.isLand(selected.x, selected.y)) {
    ctx.strokeStyle = aim ? '#efb27c' : '#f7e0a8'; ctx.lineWidth = 2;
    ctx.strokeRect(selected.x * TILE + 1, selected.y * TILE + 1, TILE - 2, TILE - 2);
    if (aim) { ctx.strokeStyle = 'rgba(239,178,124,.7)'; ctx.beginPath(); ctx.arc(selected.x * TILE + 10, selected.y * TILE + 10, 45, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (world.weather === 'rain' || world.weather === 'storm') {
    ctx.fillStyle = world.weather === 'storm' ? 'rgba(14,30,47,.19)' : 'rgba(32,72,91,.09)';
    ctx.fillRect(0, 0, world.width * TILE, world.height * TILE);
  }
  if (world.phase === 'night') {
    ctx.fillStyle = 'rgba(14,26,52,.28)';
    ctx.fillRect(0, 0, world.width * TILE, world.height * TILE);
    for (const house of world.settlements.flatMap(place => place.houses)) if (world.people.some(person => person.homeId === house.id && person.sheltered)) {
      ctx.fillStyle = '#fbd783'; ctx.fillRect(house.x * TILE + 5, house.y * TILE + 11, 2, 3);
    }
  }
}

export function tileFromPointer(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return { x: Math.floor((event.clientX - rect.left) / rect.width * Number(canvas.dataset.mapWidth || WIDTH)), y: Math.floor((event.clientY - rect.top) / rect.height * Number(canvas.dataset.mapHeight || HEIGHT)) };
}

export function renderChart(canvas, history) {
  const width = 450, height = 145;
  const ctx = prepare(canvas, width, height);
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(213,221,202,.14)'; ctx.lineWidth = 1;
  for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(0, i * height / 4); ctx.lineTo(width, i * height / 4); ctx.stroke(); }
  if (history.length < 2) return;
  const series = [{ key: 'human', color: '#f4ce93' }, { key: 'deer', color: '#d9a75e' }, { key: 'boar', color: '#b38e78' }, { key: 'wolf', color: '#9fb9bd' }];
  const max = Math.max(20, ...history.flatMap(h => series.map(s => h[s.key]))) * 1.12;
  series.forEach(({ key, color }) => {
    ctx.strokeStyle = color; ctx.lineWidth = key === 'human' ? 2.8 : 1.8; ctx.beginPath();
    history.forEach((h, i) => {
      const x = i / (history.length - 1) * width;
      const y = height - h[key] / max * (height - 14) - 5;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    });
    ctx.stroke();
  });
}
