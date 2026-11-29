import { BUILDINGS, DEVELOPMENT, FOOD, PERFORMANCE, SOCIAL } from '../../rules/index.js';

export function settlementsAt(world, x, y) {
  const cell = world.getCell(x, y);
  if (!cell || cell.terrain === 'water') return [];
  const ids = new Set();
  for (const place of world.settlements) {
    if (place.x === x && place.y === y || place.houses.some(item => item.x === x && item.y === y) || place.fields.some(item => item.x === x && item.y === y) || place.enclosures.some(pen => world.penCells(pen).some(tile => tile.x === x && tile.y === y))) ids.add(place.id);
  }
  if (cell.ownerSettlementId != null) ids.add(cell.ownerSettlementId);
  for (const claim of world.territoryAt(x, y).filter(item => item.strength >= 1).slice(0, 2)) ids.add(claim.settlementId);
  return world.settlements.filter(place => ids.has(place.id));
}

function controls(world, place, cell, assets) {
  if (cell.terrain === 'water') return false;
  if (assets.has(`${cell.x},${cell.y}`)) return true;
  if (cell.ownerSettlementId === place.id) return true;
  const influence = world.territory?.[`${cell.x},${cell.y}`];
  if (!influence || (influence[place.id] || 0) < 2) return false;
  const ranking = Object.entries(influence).sort((a, b) => b[1] - a[1]);
  return Number(ranking[0]?.[0]) === place.id && (ranking[0][1] - (ranking[1]?.[1] || 0) >= 1);
}

export function createSettlementSnapshot(world, place) {
  const assets = new Set([`${place.x},${place.y}`]);
  for (const item of [...place.houses, ...place.fields]) assets.add(`${item.x},${item.y}`);
  for (const pen of place.enclosures) for (const tile of world.penCells(pen)) assets.add(`${tile.x},${tile.y}`);
  const occupied = new Set();
  for (const row of world.cells) for (const cell of row) if (controls(world, place, cell, assets)) occupied.add(`${cell.x},${cell.y}`);
  const boundary = [];
  for (const key of occupied) {
    const [x, y] = key.split(',').map(Number);
    if (!occupied.has(`${x},${y - 1}`)) boundary.push([x, y, x + 1, y]);
    if (!occupied.has(`${x + 1},${y}`)) boundary.push([x + 1, y, x + 1, y + 1]);
    if (!occupied.has(`${x},${y + 1}`)) boundary.push([x, y + 1, x + 1, y + 1]);
    if (!occupied.has(`${x - 1},${y}`)) boundary.push([x, y, x, y + 1]);
  }
  const residents = world.residents(place);
  const stores = place.storage.map(batch => ({ ...batch }));
  const food = stores.reduce((sum, batch) => sum + batch.amount * (FOOD[batch.type]?.nutrition || 0) * (batch.quality ?? 100) / 100, 0);
  const plan = place.development || {};
  const projects = [
    ...(plan.projects || []).map(item => ({ name: item.kind, progress: item.progress || 0, work: item.work || 0, participants: item.participants?.length || 0 })),
    ...place.construction.map(item => ({ name: BUILDINGS[item.type]?.name || item.type, progress: item.progress || 0, work: item.work || 0, participants: item.participants?.length || 0 })),
    ...place.penConstruction.map(item => ({ name: item.expansionPenId ? '牧場擴建' : '建造牧場', progress: item.progress || 0, work: item.work || 0, participants: item.participants?.length || 0 })),
    ...place.defenseProjects.map(item => ({ name: '防禦工事', progress: item.progress || 0, work: item.work || 0, participants: item.participants?.length || 0 }))
  ];
  const history = (world.majorEvents || []).filter(entry => entry.settlementId === place.id).slice(0, PERFORMANCE.ui.historyPageSize).map(entry => ({ message: entry.message, month: entry.month }));
  const profiles = Object.fromEntries(Object.entries(place.production?.profiles || {}).map(([key, value]) => [key, { utility: value.utility, netOutput: value.netOutput, assetValue: value.assetValue, feedCoverage: value.feedCoverage }]));
  const polity = world.polities.find(item => item.id === place.polityId);
  const conflicts = world.conflicts.filter(item => ['proposed', 'negotiating', 'active'].includes(item.status) && [item.a, item.b].includes(place.polityId));
  return {
    id: place.id, name: place.name, color: place.color, x: place.x, y: place.y, month: world.month,
    stage: place.stage || 'independent', parentName: world.settlements.find(item => item.id === place.parentId)?.name || null,
    population: residents.length, availableLabor: plan.workforce?.available ?? residents.filter(person => person.age >= SOCIAL.childWorkAgeMonths && person.health >= DEVELOPMENT.workerHealthMinimum && person.hunger < DEVELOPMENT.workerHungerLimit).length, territoryTiles: occupied.size, boundary,
    food, reserveDays: world.actualFoodReserveDays(place), storage: stores, wood: place.wood, stone: place.stone, thatch: place.thatch, seeds: place.seeds,
    houses: place.houses.length, fields: place.fields.length, pens: place.enclosures.length,
    farmland: place.fields.map(field => ({ phase: field.phase, damage: field.damage || 0 })),
    goals: [plan.goal, place.production?.strategy].filter(Boolean), bottleneck: plan.bottleneck || '未評估',
    projects: projects.slice(0, PERFORMANCE.ui.maxVisibleProjects), projectCount: projects.length,
    production: { harvest: plan.farm?.harvest || 0, livestock: plan.farm?.livestock || 0, gap: plan.farm?.gap || 0, profiles },
    history,
    polityName: polity?.name || '未歸屬', polityId: place.polityId, polityStatus: polity?.status || 'unknown', autonomyScore: polity?.autonomyScore ?? null, polityGoals: [...(polity?.developmentGoals || [])], tier: place.tier || 'camp', tools: place.tools || 0,
    populationSummary: structuredClone(place.populationSummary || null), conflicts: conflicts.map(item => ({ id: item.id, status: item.status, border: item.border, months: world.month - (item.startedMonth ?? item.proposedMonth) }))
  };
}
