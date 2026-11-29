import { WEATHER, CLIMATE, ACTIONS, FOOD, STORAGE, BUILDINGS } from '../../../rules/index.js';
import { distance } from '../math.js';

export const storageSystem = {
  storageCapacity() { return this.village.houses.reduce((sum, house) => sum + BUILDINGS[house.type].storage, 0) + (this.village.camp ? 10 : 0); },

  totalFood() { return this.village.storage.reduce((sum, batch) => sum + batch.amount, 0); },

  foodByType() { return Object.fromEntries(Object.keys(FOOD).map(type => [type, this.village.storage.filter(batch => batch.type === type).reduce((sum, batch) => sum + batch.amount, 0)])); },

  foodFreshness() { return Object.fromEntries(Object.keys(FOOD).map(type => { const batches = this.village.storage.filter(batch => batch.type === type); const amount = batches.reduce((sum, batch) => sum + batch.amount, 0); return [type, amount ? Math.round(batches.reduce((sum, batch) => sum + batch.amount * batch.quality, 0) / amount) : 0]; })); },

  storedNutrition() { return this.village.storage.reduce((sum, batch) => sum + batch.amount * FOOD[batch.type].nutrition * (0.5 + batch.quality / 200), 0); },

  nearestHouse(agent) { return this.village.houses.reduce((best, house) => !best || distance(agent, house) < distance(agent, best) ? house : best, null); },

  storeFood(type, amount, source = null) {
    if (!FOOD[type] || amount <= 0) return 0;
    const stored = Math.min(amount, Math.max(0, this.storageCapacity() - this.totalFood()));
    this.foodWasteThisMonth += amount - stored;
    this.village.foodWasteThisMonth = (this.village.foodWasteThisMonth || 0) + amount - stored;
    if (stored <= 0) return 0;
    const current = this.village.storage.find(batch => batch.type === type && batch.month === this.month && batch.quality === 100 && (batch.source?.animalId ?? null) === (source?.animalId ?? null));
    if (current) current.amount += stored;
    else this.village.storage.push({ type, amount: stored, quality: 100, month: this.month, ...(source ? { source } : {}) });
    this.village.foodInThisMonth = (this.village.foodInThisMonth || 0) + stored * FOOD[type].nutrition;
    return stored;
  },

  eatStoredFood(person) {
    const house = this.shelterOf(person);
    if (!house || distance(person, house) > ACTIONS.eatStoredFood.houseReach || this.totalFood() <= 0) return 0;
    let remaining = STORAGE.maximumUnitsPerMeal;
    let nourishment = 0;
    this.village.storage.sort((a, b) => FOOD[b.type].nutrition * b.quality - FOOD[a.type].nutrition * a.quality);
    for (const batch of this.village.storage) {
      if (person.hunger <= STORAGE.mealTargetHunger || remaining <= 0) break;
      const nutrition = FOOD[batch.type].nutrition * (0.5 + batch.quality / 200);
      const eaten = Math.min(batch.amount, remaining, (person.hunger - STORAGE.mealTargetHunger) / nutrition);
      batch.amount -= eaten;
      remaining -= eaten;
      nourishment += eaten * nutrition;
      person.hunger -= eaten * nutrition;
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
    if (nourishment > 0) { this.mealsThisMonth++; this.nutritionEatenThisMonth += nourishment; this.village.eatenNutritionThisMonth = (this.village.eatenNutritionThisMonth || 0) + nourishment; person.task = '在房子進食'; }
    return nourishment;
  },

  updateStorage() {
    const temperature = WEATHER[this.weather].temperature + CLIMATE.seasonTemperatureOffset[this.season];
    const climate = temperature >= STORAGE.hotTemperature ? STORAGE.warmSpoilageMultiplier : temperature <= STORAGE.coldTemperature ? STORAGE.coldSpoilageMultiplier : 1;
    for (const batch of this.village.storage) {
      const smoking = batch.type === 'meat' && this.technology.fire ? STORAGE.smokedMeatMultiplier : 1;
      const granary = batch.type === 'grain' && this.village.houses.some(house => house.type === 'granary') ? STORAGE.granaryGrainSpoilageMultiplier : 1;
      batch.quality -= FOOD[batch.type].freshnessLossPerMonth * climate * smoking * granary;
      if (batch.quality <= STORAGE.discardBelowFreshness) { this.foodWasteThisMonth += batch.amount; this.village.foodWasteThisMonth = (this.village.foodWasteThisMonth || 0) + batch.amount; batch.amount = 0; }
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
    this.enforceStorageCapacity();
  },

  enforceStorageCapacity() {
    let excess = Math.max(0, this.totalFood() - this.storageCapacity());
    if (!excess) return;
    this.village.storage.sort((a, b) => a.quality - b.quality);
    for (const batch of this.village.storage) {
      const discarded = Math.min(batch.amount, excess);
      batch.amount -= discarded;
      excess -= discarded;
      this.foodWasteThisMonth += discarded;
      this.village.foodWasteThisMonth = (this.village.foodWasteThisMonth || 0) + discarded;
      if (excess <= 0) break;
    }
    this.village.storage = this.village.storage.filter(batch => batch.amount > 0.0001);
  }
};
