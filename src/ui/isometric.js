import { SPECIES } from '../../rules/index.js';

const HALF_W = 12;
const HALF_H = 6;
const LIFT = 24;
const COLORS = { water: '#295c70', sand: '#bbaa7d', grass: '#668a60', forest: '#3f7358', hill: '#748879', mountain: '#939c98', valley: '#78a476' };
const cache = new WeakMap();
export function invalidateIsometricCache(world) { cache.delete(world); }

export function isoDimensions(world) {
  return { width: (world.width + world.height) * HALF_W + 48, height: (world.width + world.height) * HALF_H + 112 };
}
export function projectIso(world, x, y, elevation = 0) {
  return { x: (x - y) * HALF_W + world.height * HALF_W + 24, y: (x + y) * HALF_H + 54 - elevation * LIFT };
}
export function unprojectIso(world, px, py) {
  const dx = (px - world.height * HALF_W - 24) / HALF_W;
  const dy = (py - 54) / HALF_H;
  const approximateX = Math.round((dx + dy) / 2);
  const approximateY = Math.round((dy - dx) / 2);
  let best = null, bestScore = Infinity;
  for (let y = Math.max(0, approximateY - 4); y <= Math.min(world.height - 1, approximateY + 4); y++) {
    for (let x = Math.max(0, approximateX - 4); x <= Math.min(world.width - 1, approximateX + 4); x++) {
      const cell = world.getCell(x, y);
      const point = projectIso(world, x, y, cell.elevation || 0);
      const score = Math.abs(px - point.x) / HALF_W + Math.abs(py - point.y) / HALF_H;
      if (score < bestScore) { bestScore = score; best = { x, y }; }
    }
  }
  return best;
}

function tile(ctx, point, color, depth = 0) {
  const { x, y } = point;
  if (depth > 0) {
    ctx.fillStyle = '#30494a';
    ctx.beginPath(); ctx.moveTo(x, y + HALF_H); ctx.lineTo(x + HALF_W, y); ctx.lineTo(x + HALF_W, y + depth); ctx.lineTo(x, y + HALF_H + depth); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#263e43';
    ctx.beginPath(); ctx.moveTo(x, y + HALF_H); ctx.lineTo(x - HALF_W, y); ctx.lineTo(x - HALF_W, y + depth); ctx.lineTo(x, y + HALF_H + depth); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x, y - HALF_H); ctx.lineTo(x + HALF_W, y); ctx.lineTo(x, y + HALF_H); ctx.lineTo(x - HALF_W, y); ctx.closePath(); ctx.fill();
}

function terrainLayer(world, layer, scale) {
  const existing = cache.get(world);
  const stamp = layer === 'terrain' || layer === 'height' ? world.month : world.month * 30 + world.day;
  if (existing?.stamp === stamp && existing?.topology === (world._pathTopology || 0) && existing?.layer === layer && existing?.scale === scale) return existing.canvas;
  const dimensions = isoDimensions(world);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(dimensions.width * scale);
  canvas.height = Math.ceil(dimensions.height * scale);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#17363e'; ctx.fillRect(0, 0, dimensions.width, dimensions.height);
  for (let depth = 0; depth < world.width + world.height - 1; depth++) {
    const start = Math.max(0, depth - world.height + 1), end = Math.min(world.width - 1, depth);
    for (let x = start; x <= end; x++) {
      const y = depth - x, cell = world.getCell(x, y);
      const point = projectIso(world, x, y, cell.elevation);
      let color = cell.waterKind === 'river' ? '#367a91' : cell.waterKind === 'lake' ? '#347c8b' : COLORS[cell.terrain];
      if (layer === 'height') color = 'hsl(195 12% ' + Math.round(23 + cell.elevation * 62) + '%)';
      else if (layer === 'water') color = cell.waterKind ? '#3388ae' : 'hsl(201 55% ' + Math.round(17 + Math.min(80, cell.moisture) * 0.35) + '%)';
      else if (layer === 'soil') color = 'hsl(32 35% ' + Math.round(20 + cell.soilNutrients * 0.5) + '%)';
      else if (layer === 'vegetation') color = 'hsl(112 42% ' + Math.round(19 + Math.min(100, cell.plants) * 0.4) + '%)';
      else if (layer === 'temperature') color = 'hsl(' + Math.round(Math.max(0, 240 - (cell.temperature + 15) * 5)) + ' 65% 43%)';
      else if (layer === 'hazards' && cell.hazard) color = cell.hazard === 'fire' ? '#e9753e' : cell.hazard === 'flood' ? '#4ba7c6' : '#75605c';
      else if (layer === 'resources') color = cell.stoneDeposit > 10 ? '#9b8e73' : cell.berries > 3 ? '#a07d5b' : color;
      tile(ctx, point, color, Math.max(0, cell.elevation * LIFT * 0.5));
      if (cell.waterKind === 'river' && layer === 'terrain') {
        ctx.strokeStyle = '#95d4d5'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(point.x - 5, point.y); ctx.lineTo(point.x + 4, point.y - 1); ctx.stroke();
      }
      if (cell.tree && layer === 'terrain') {
        const height = 3 + cell.tree.size / 12;
        ctx.fillStyle = '#624c3a'; ctx.fillRect(point.x - 1, point.y - height + 2, 2, height);
        ctx.fillStyle = cell.tree.health < 40 ? '#82906d' : '#2c6650';
        ctx.beginPath(); ctx.moveTo(point.x, point.y - height - 7); ctx.lineTo(point.x + 5, point.y - height + 3); ctx.lineTo(point.x - 5, point.y - height + 3); ctx.closePath(); ctx.fill();
      }
      if (cell.hazard === 'fire') { ctx.fillStyle = '#ffb657'; ctx.fillRect(point.x - 2, point.y - 4, 4, 5); }
    }
  }
  cache.set(world, { stamp, topology: world._pathTopology || 0, layer, scale, canvas });
  return canvas;
}

export function renderWorldIsometric(canvas, world, selected = null, aim = false, layer = 'terrain', snapshot = null) {
  const dimensions = isoDimensions(world);
  const scale = Math.min(1, 128 / world.width, 96 / world.height);
  const width = Math.ceil(dimensions.width * scale), height = Math.ceil(dimensions.height * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  canvas.dataset.mapProjection = 'iso';
  canvas.dataset.logicalWidth = dimensions.width;
  canvas.dataset.logicalHeight = dimensions.height;
  canvas.style.aspectRatio = width + ' / ' + height;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.drawImage(terrainLayer(world, layer, scale), 0, 0, dimensions.width, dimensions.height);
  for (const row of world.cells) for (const cell of row) {
    if (cell.hazard !== 'fire' && cell.hazard !== 'flood' && cell.smoke < 2) continue;
    const point = projectIso(world, cell.x, cell.y, cell.elevation);
    if (cell.hazard === 'flood') { ctx.fillStyle = 'rgba(70,166,201,.55)'; ctx.fillRect(point.x - 7, point.y - 2, 14, 5); }
    if (cell.hazard === 'fire') {
      ctx.fillStyle = '#f29847'; ctx.beginPath(); ctx.moveTo(point.x - 3, point.y + 1); ctx.lineTo(point.x, point.y - 9 - cell.fireIntensity * 2); ctx.lineTo(point.x + 4, point.y + 1); ctx.fill();
    }
    if (cell.smoke >= 2) { ctx.fillStyle = 'rgba(91,99,106,.4)'; ctx.beginPath(); ctx.arc(point.x + 2, point.y - 12, Math.min(5, 2 + cell.smoke / 8), 0, Math.PI * 2); ctx.fill(); }
  }
  const drawAsset = (item, color, height = 7) => {
    const cell = world.getCell(item.x, item.y);
    if (!cell) return;
    const point = projectIso(world, item.x, item.y, cell.elevation);
    ctx.fillStyle = '#263039'; ctx.fillRect(point.x - 4, point.y - height + 2, 8, height);
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(point.x, point.y - height - 4); ctx.lineTo(point.x + 6, point.y - height + 2); ctx.lineTo(point.x - 6, point.y - height + 2); ctx.closePath(); ctx.fill();
  };
  for (const place of world.settlements) {
    for (const field of place.fields) drawAsset(field, field.phase === 'ripe' ? '#dfc16e' : '#9bb56b', 2);
    for (const house of place.houses) drawAsset(house, house.type === 'stone' ? '#c2beb2' : '#d5ac77', 8);
    for (const pen of place.enclosures) drawAsset(pen, '#c39b68', 3);
    drawAsset(place, place.color, 11);
  }
  for (const animal of world.animals) {
    const cell = world.getCell(animal.x, animal.y), point = projectIso(world, animal.x, animal.y, cell.elevation);
    ctx.fillStyle = SPECIES[animal.species]?.color || '#c7b38d';
    ctx.beginPath(); ctx.arc(point.x + animal.id % 5 - 2, point.y - 4 - animal.id % 3, animal.species === 'dinosaur' ? 3.7 : 2, 0, Math.PI * 2); ctx.fill();
  }
  for (const person of world.people) {
    const cell = world.getCell(person.x, person.y), point = projectIso(world, person.x, person.y, cell.elevation);
    ctx.fillStyle = '#f2d6a5'; ctx.beginPath(); ctx.arc(point.x + person.id % 4 - 2, point.y - 7 - person.id % 3, 2, 0, Math.PI * 2); ctx.fill();
  }
  if (snapshot?.boundary) {
    ctx.strokeStyle = snapshot.color; ctx.lineWidth = 1;
    for (const [x1, y1, x2, y2] of snapshot.boundary) {
      const a = world.getCell(Math.min(world.width - 1, x1), Math.min(world.height - 1, y1));
      const b = world.getCell(Math.min(world.width - 1, x2), Math.min(world.height - 1, y2));
      const p = projectIso(world, x1, y1, a?.elevation || 0), q = projectIso(world, x2, y2, b?.elevation || 0);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
  }
  if (selected) {
    const cell = world.getCell(selected.x, selected.y);
    if (cell) { ctx.strokeStyle = aim ? '#ff9f63' : '#fff0ba'; ctx.lineWidth = 2; tile(ctx, projectIso(world, selected.x, selected.y, cell.elevation), 'rgba(255,233,163,.22)'); }
  }
  if (world.phase === 'night') { ctx.fillStyle = 'rgba(11,23,46,.28)'; ctx.fillRect(0, 0, dimensions.width, dimensions.height); }
  else if (world.season === '冬') { ctx.fillStyle = 'rgba(203,220,230,.08)'; ctx.fillRect(0, 0, dimensions.width, dimensions.height); }
}

export function isoTileFromPointer(canvas, event, world) {
  const rect = canvas.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width * Number(canvas.dataset.logicalWidth);
  const py = (event.clientY - rect.top) / rect.height * Number(canvas.dataset.logicalHeight);
  return unprojectIso(world, px, py);
}
