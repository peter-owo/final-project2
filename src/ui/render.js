import { WIDTH, HEIGHT, SPECIES } from '../simulation/World.js';

const TILE = 20;
const COLORS = { water: '#204c59', sand: '#c7b78c', grass: '#698e65', forest: '#3f7359', hill: '#738475' };

function prepare(canvas, width, height) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.aspectRatio = `${width} / ${height}`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

export function renderWorld(canvas, world, selected = null, aim = false) {
  const width = WIDTH * TILE;
  const height = HEIGHT * TILE;
  const ctx = prepare(canvas, width, height);
  ctx.fillStyle = '#1c4654';
  ctx.fillRect(0, 0, width, height);
  const time = performance.now() / 1000;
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
    ctx.fillStyle = COLORS[cell.terrain];
    ctx.fillRect(x, y, TILE + 0.5, TILE + 0.5);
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
    if (cell.terrain === 'hill') {
      ctx.fillStyle = '#a9aa8d';
      ctx.beginPath(); ctx.moveTo(x + 3, y + 15); ctx.lineTo(x + 9, y + 5); ctx.lineTo(x + 17, y + 15); ctx.fill();
    }
    if (cell.hazard) {
      ctx.fillStyle = { fire: 'rgba(234,93,45,.58)', flood: 'rgba(68,161,187,.56)', crater: 'rgba(42,36,37,.56)' }[cell.hazard];
      ctx.fillRect(x, y, TILE, TILE);
      if (cell.hazard === 'fire') { ctx.fillStyle = '#ffd57d'; ctx.beginPath(); ctx.arc(x + 10, y + 10, 3, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  for (const field of world.village.fields) {
    const x = field.x * TILE, y = field.y * TILE;
    ctx.fillStyle = '#806944'; ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = field.phase === 'ripe' ? '#dfc16e' : field.phase === 'growing' ? '#8fab65' : '#a08458';
    for (let i = 0; i < 3; i++) ctx.fillRect(x + 3 + i * 6, y + 3, 2, 14);
  }
  for (const pen of world.village.enclosures) {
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
  for (const site of world.village.penConstruction) {
    const x = site.x * TILE, y = site.y * TILE;
    ctx.strokeStyle = '#a17a53'; ctx.lineWidth = 2; ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
    ctx.fillStyle = '#e7c78b'; ctx.fillRect(x + 4, y + 9, Math.max(2, 12 * site.progress / 20), 3);
  }
  for (const house of world.village.houses) {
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
  for (const site of world.village.construction) {
    const x = site.x * TILE, y = site.y * TILE;
    ctx.fillStyle = '#70523e'; ctx.fillRect(x + 3, y + 12, 14, 5);
    ctx.fillStyle = '#e7c78b'; ctx.fillRect(x + 4, y + 9, Math.max(2, 12 * site.progress / Math.max(1, { thatch: 24, wood: 48, stone: 90 }[site.type])), 3);
  }
  const villageX = world.village.x * TILE, villageY = world.village.y * TILE;
  ctx.fillStyle = 'rgba(251,224,154,.23)';
  ctx.beginPath(); ctx.arc(villageX + 10, villageY + 10, 27, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f8da9c';
  ctx.beginPath(); ctx.moveTo(villageX + 2, villageY + 10); ctx.lineTo(villageX + 10, villageY + 2); ctx.lineTo(villageX + 18, villageY + 10); ctx.fill();
  ctx.fillStyle = '#704d38'; ctx.fillRect(villageX + 5, villageY + 10, 11, 9);
  ctx.fillStyle = '#f2c77f'; ctx.fillRect(villageX + 9, villageY + 13, 4, 6);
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
    ctx.fillStyle = person.disease ? '#7a5974' : '#b35f4a';
    ctx.fillRect(x - 2.5, y, 5, 5);
  }
  if (selected && world.isLand(selected.x, selected.y)) {
    ctx.strokeStyle = aim ? '#efb27c' : '#f7e0a8'; ctx.lineWidth = 2;
    ctx.strokeRect(selected.x * TILE + 1, selected.y * TILE + 1, TILE - 2, TILE - 2);
    if (aim) { ctx.strokeStyle = 'rgba(239,178,124,.7)'; ctx.beginPath(); ctx.arc(selected.x * TILE + 10, selected.y * TILE + 10, 45, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (world.weather === 'rain' || world.weather === 'storm') {
    ctx.fillStyle = world.weather === 'storm' ? 'rgba(14,30,47,.19)' : 'rgba(32,72,91,.09)';
    ctx.fillRect(0, 0, width, height);
  }
  if (world.phase === 'night') {
    ctx.fillStyle = 'rgba(14,26,52,.28)';
    ctx.fillRect(0, 0, width, height);
    for (const house of world.village.houses) if (world.people.some(person => person.homeId === house.id && person.sheltered)) {
      ctx.fillStyle = '#fbd783'; ctx.fillRect(house.x * TILE + 5, house.y * TILE + 11, 2, 3);
    }
  }
}

export function tileFromPointer(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return { x: Math.floor((event.clientX - rect.left) / rect.width * WIDTH), y: Math.floor((event.clientY - rect.top) / rect.height * HEIGHT) };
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
