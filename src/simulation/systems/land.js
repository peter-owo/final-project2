import { LAND } from '../../../rules/index.js';
import { clamp, distance } from '../math.js';

export const landSystem = {
  recordLandActivity(x, y, settlementId, effort = 1, use = null) {
    const cell = this.getCell(x, y);
    if (!cell || cell.terrain === 'water') return;
    cell.activityIntensity = clamp((cell.activityIntensity || 0) + effort, 0, 100);
    cell.lastUsedTime = this.month;
    if (use) cell.landUse = use;
    if (settlementId != null) {
      if (effort >= 1 && cell.ownerSettlementId != null && cell.ownerSettlementId !== settlementId) {
        const owner = this.settlements.find(place => place.id === cell.ownerSettlementId);
        if (owner) {
          for (const witness of this.residents(owner).filter(person => distance(person, cell) <= 5)) this.rememberThreat(witness, 'encroachment', cell, effort);
          if (this.month - (owner.lastIncursionLogMonth ?? -100) >= 3) {
            owner.lastIncursionLogMonth = this.month;
            this.log(`${owner.name}察覺其他聚落在已占用土地上活動。`, 'settlement', { action: 'land-incursion', settlementId: owner.id, intruderSettlementId: settlementId, x, y });
          }
        }
      }
      const influence = this.territory[`${x},${y}`] ||= {};
      influence[settlementId] = Math.min(100, (influence[settlementId] || 0) + effort * 0.6);
    }
  },
  updateLandTenure() {
    const assets = new Map();
    const settlementById = new Map(this.settlements.map(place => [place.id, place]));
    const predatorCells = new Set();
    for (const animal of this.animals) if (animal.species === 'wolf' && animal.health > 0) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.hypot(dx, dy) <= 2) predatorCells.add(`${animal.x + dx},${animal.y + dy}`);
    const keyOf = (x, y) => y * this.width + x;
    let exposed = this._exposureCache?.topology === (this._pathTopology || 0) ? this._exposureCache.exposed : null;
    if (!exposed) {
      exposed = new Set();
      const queue = [];
      const passable = cell => cell && cell.terrain !== 'water' && !cell.barrier;
      for (const cell of this.landCells()) {
        if (!passable(cell)) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !this.getCell(cell.x + dx, cell.y + dy) || this.getCell(cell.x + dx, cell.y + dy).terrain === 'water')) {
          exposed.add(keyOf(cell.x, cell.y)); queue.push(cell);
        }
      }
      for (let index = 0; index < queue.length; index++) {
        const cell = queue[index];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const neighbor = this.getCell(cell.x + dx, cell.y + dy), key = keyOf(cell.x + dx, cell.y + dy);
          if (passable(neighbor) && !exposed.has(key)) { exposed.add(key); queue.push(neighbor); }
        }
      }
      const cache = { topology: this._pathTopology || 0, exposed };
      if (this._exposureCache) this._exposureCache = cache;
      else Object.defineProperty(this, '_exposureCache', { value: cache, writable: true, configurable: true });
    }
    for (const place of this.settlements) {
      if (place.status === 'abandoned') continue;
      for (const house of place.houses) assets.set(`${house.x},${house.y}`, [place.id, 'residential']);
      for (const field of place.fields) assets.set(`${field.x},${field.y}`, [place.id, 'farm']);
      for (const pen of place.enclosures) for (const tile of pen.cells || []) assets.set(`${tile.x},${tile.y}`, [place.id, 'pasture']);
      assets.set(`${place.x},${place.y}`, [place.id, 'settlement']);
    }
    for (const cell of this.landCells()) {
      cell.activityIntensity = (cell.activityIntensity || 0) * LAND.monthlyActivityDecay;
      cell.development = (cell.development || 0) * LAND.monthlyDevelopmentDecay;
      const asset = assets.get(`${cell.x},${cell.y}`);
      if (asset) {
        cell.landUse = asset[1]; cell.ownerSettlementId = asset[0];
        cell.development = Math.max(cell.development, asset[1] === 'settlement' ? 90 : 55);
        cell.claimStrength = Math.max(cell.claimStrength || 0, 75);
        cell.lastUsedTime = this.month;
      } else if (cell.landUse === 'path' && cell.activityIntensity < LAND.pathThreshold * 0.45) cell.landUse = 'wild';
      else if (cell.landUse === 'wild' && cell.activityIntensity >= LAND.pathThreshold) cell.landUse = 'path';
      else if (!asset && ['gathering', 'logging', 'preparing'].includes(cell.landUse) && this.month - (cell.lastUsedTime ?? 0) > 18) cell.landUse = 'wild';
      else if (!asset && ['residential', 'farm', 'pasture', 'settlement'].includes(cell.landUse) && this.month - (cell.lastUsedTime ?? 0) > 18) cell.landUse = 'ruin';
      const influence = this.territory[`${cell.x},${cell.y}`];
      let first, second;
      if (influence) for (const [id, strength] of Object.entries(influence)) {
        const entry = { settlementId: Number(id), strength };
        if (!first || strength > first.strength) { second = first; first = entry; }
        else if (!second || strength > second.strength) second = entry;
      }
      cell.contestation = first && second ? Math.min(first.strength, second.strength) / Math.max(1, first.strength) : 0;
      const ownerStrength = influence?.[cell.ownerSettlementId] || 0;
      if (!asset && first && first.strength >= LAND.claimMinimum && first.strength - (second?.strength || 0) >= LAND.claimLead) {
        if (first.settlementId === cell.ownerSettlementId) { cell.claimMonths = 0; cell.claimStrength = first.strength; }
        else {
          cell.claimMonths = (cell.claimMonths || 0) + 1;
          if (cell.claimMonths >= LAND.takeoverMonths && (cell.ownerSettlementId == null || first.strength > ownerStrength + LAND.claimLead)) {
            cell.ownerSettlementId = first.settlementId; cell.claimStrength = first.strength; cell.claimMonths = 0;
          }
        }
      } else cell.claimMonths = 0;
      if (!asset && cell.ownerSettlementId != null && ownerStrength < 1 && this.month - (cell.lastUsedTime ?? 0) > 18) {
        cell.ownerSettlementId = null; cell.claimStrength = 0;
      }
      const hostile = predatorCells.has(`${cell.x},${cell.y}`);
      const ownerHome = settlementById.get(cell.ownerSettlementId);
      const nearHome = !!ownerHome && distance(ownerHome, cell) <= 4;
      const enclosed = !exposed.has(keyOf(cell.x, cell.y)) && !cell.barrier;
      cell.security = clamp((nearHome ? 45 : 20) + (enclosed ? 45 : 0) - (hostile ? 35 : 0) - (cell.hazard ? 35 : 0), 0, 100);
      cell.protectedAreaId = enclosed && cell.ownerSettlementId != null ? cell.ownerSettlementId : null;
      cell.landValue = Math.round(clamp(cell.fertility * 40 + cell.development * 0.3 + cell.security * 0.15 + Math.min(15, cell.activityIntensity * 0.2) + Math.min(12, cell.berries * 0.2) + (cell.tree ? 8 : 0) + (cell.stoneDeposit ? 5 : 0) - cell.contestation * 15, 0, 100));
    }
    this.updateSettlementPressure();
  },
  updateSettlementPressure() {
    for (const place of this.settlements) {
      if (place.stage === 'annexed' || place.status === 'abandoned') continue;
      const residents = this.residents(place);
      const local = this.nearbyCells(place, 4);
      const challengers = this.settlements.filter(other => other !== place && other.status !== 'abandoned').map(other => ({
        place: other,
        strength: local.reduce((sum, cell) => sum + (this.territory[`${cell.x},${cell.y}`]?.[other.id] || 0), 0),
        contested: local.filter(cell => cell.contestation > 0.6 && this.territory[`${cell.x},${cell.y}`]?.[other.id] > 15).length
      })).sort((a, b) => b.strength - a.strength);
      const rival = challengers[0];
      const food = this.withSettlement(place, () => this.storedNutrition());
      const vulnerable = residents.length > 0 && residents.length <= 4 && food < residents.length * 15 && rival && this.residents(rival.place).length >= 8 && rival.contested >= Math.ceil(local.length * 0.25);
      place.pressureMonths = vulnerable ? (place.pressureMonths || 0) + 1 : 0;
      if (place.pressureMonths >= 12) {
        place.parentId = rival.place.id; place.stage = 'annexed'; place.annexedMonth = this.month;
        this.log(`${place.name}在長期資源壓力下併入${rival.place.name}，原居民與物資仍留在原地。`, 'settlement', { action: 'settlement-annexed', settlementId: place.id, parentId: rival.place.id, x: place.x, y: place.y });
      }
    }
  }
};
