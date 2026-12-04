import { performance } from 'node:perf_hooks';
import { World, SPECIES } from '../src/simulation/World.js';
import { validateWorld } from '../src/simulation/validate.js';

const options = Object.fromEntries(process.argv.slice(2).map(argument => {
  const [key, value] = argument.replace(/^--/, '').split('=');
  return [key, value];
}));
const list = (value, fallback) => (value || fallback).split(',').map(item => item.trim()).filter(Boolean);
const seeds = list(options.seeds, '7,29,42').map(Number);
const presets = list(options.presets, 'island,dry,cold');
const years = list(options.years, '1,10,50,100').map(Number).sort((a, b) => a - b);
const width = Number(options.width || 32), height = Number(options.height || 24);
if (!seeds.every(Number.isInteger) || !years.every(year => Number.isInteger(year) && year > 0 && year <= 100) || !presets.length) throw new Error('Invalid seeds, presets or years');

function measure(world, seed, preset, year, started, births, deaths, peakHeap, peakRss) {
  const land = world.landCells();
  const sum = (items, get) => items.reduce((total, item) => total + get(item), 0);
  return {
    seed, preset, year, months: world.month,
    species: Object.fromEntries(Object.keys(SPECIES).map(kind => [kind, world.population(kind)])),
    animalBirths: { ...births }, animalDeaths: { ...deaths },
    animalDeathCauses: { ...world.animalDeathCauses },
    plantBiomass: Math.round(sum(land, cell => cell.plants)),
    seedBank: Math.round(sum(land, cell => Object.values(cell.flora).reduce((total, plant) => total + plant.seeds, 0))),
    estimatedPlantCapacity: Math.round(sum(land, cell => Math.max(12, 110 * cell.fertility * (1 - cell.erosion / 200)))),
    water: Math.round(world.waterQuantity()), waterLedgerError: Number(world.waterLedger.error.toFixed(7)),
    averageFertility: Number((sum(land, cell => cell.fertility) / land.length).toFixed(4)),
    wildBerries: Math.round(sum(land, cell => cell.berries)),
    organicLitter: Math.round(sum(land, cell => cell.litter)),
    fireTiles: land.filter(cell => cell.hazard === 'fire').length,
    floodTiles: land.filter(cell => cell.hazard === 'flood').length,
    elapsedMs: Math.round(performance.now() - started),
    heapMiB: Number((process.memoryUsage().heapUsed / 1048576).toFixed(1)),
    peakHeapMiB: Number((peakHeap / 1048576).toFixed(1)),
    peakRssMiB: Number((peakRss / 1048576).toFixed(1))
  };
}

for (const seed of seeds) for (const preset of presets) {
  const world = new World(seed, { width, height, preset });
  world.people = [];
  const births = Object.fromEntries(Object.keys(SPECIES).map(kind => [kind, 0]));
  const deaths = { ...births };
  const started = performance.now();
  let peakHeap = 0, peakRss = 0;
  for (let month = 1; month <= years.at(-1) * 12; month++) {
    world.step();
    const memory = process.memoryUsage();
    peakHeap = Math.max(peakHeap, memory.heapUsed);
    peakRss = Math.max(peakRss, memory.rss);
    const record = world.monthlyRecords.at(-1);
    for (const kind of Object.keys(SPECIES)) {
      births[kind] += record.animalBirths[kind] || 0;
      deaths[kind] += record.animalDeaths[kind] || 0;
    }
    if (years.includes(month / 12)) {
      validateWorld(world);
      process.stdout.write(JSON.stringify(measure(world, seed, preset, month / 12, started, births, deaths, peakHeap, peakRss)) + '\n');
    }
  }
}
