import { World } from '../src/simulation/World.js';
import { validateWorld } from '../src/simulation/validate.js';

const flags = new Map(process.argv.slice(2).map(argument => argument.split('=', 2)));
const seeds = (flags.get('--seeds') || '1,7,42,91,1234').split(',').map(Number);
const months = Number(flags.get('--months') ?? 120);
if (!seeds.length || seeds.some(seed => !Number.isInteger(seed)) || !Number.isInteger(months) || months < 1 || months > 12000) throw new Error('Use --seeds=1,7,42 and --months=<1..12000>');

const runs = [];
for (const seed of seeds) {
  const start = performance.now();
  const world = new World(seed);
  const initialPopulation = world.people.length;
  for (let month = 0; month < months; month++) world.step();
  validateWorld(world);
  const ordered = [...world.logs].reverse();
  const first = predicate => ordered.find(predicate)?.month ?? null;
  runs.push({
    seed, months, map: `${world.cells[0].length}x${world.cells.length}`, initialPopulation,
    finalPopulation: world.people.length, food: Number(world.totalFood().toFixed(1)),
    discoveredFarmingMonth: first(event => event.knowledgeId === 'farming' && event.outcome === 'success'),
    firstFarmMonth: first(event => event.action === 'open-farm'),
    firstHarvestMonth: first(event => event.action === 'harvest'),
    teachingEvents: ordered.filter(event => event.learnerId != null).length,
    experimentFailures: ordered.filter(event => event.outcome === 'failure').length,
    survivingKnowledgeHolders: world.people.filter(person => world.knows(person, 'farming')).length,
    households: world.households.length,
    couples: world.people.filter(person => person.partnerId != null).length / 2,
    births: world.births,
    identifiedParentChildren: world.people.filter(person => person.motherId != null && person.fatherId != null).length,
    firstPartnerMonth: first(event => event.action === 'partner'),
    firstRelocationMonth: first(event => event.action === 'relocate-complete'),
    firstPregnancyMonth: first(event => event.action === 'pregnancy'),
    firstPenMonth: first(event => event.action === 'pen-complete'),
    firstCaptureMonth: first(event => event.action === 'capture'),
    firstEnclosureMonth: first(event => event.action === 'enclosed'),
    firstCaptiveBirthMonth: first(event => event.action === 'captive-birth'),
    captureFailures: ordered.filter(event => event.action === 'capture-fail').length,
    captiveBirths: ordered.filter(event => event.action === 'captive-birth').length,
    captiveDeathsByCause: Object.fromEntries([...new Set(ordered.filter(event => event.action === 'captive-death').map(event => event.cause))].map(cause => [cause, ordered.filter(event => event.action === 'captive-death' && event.cause === cause).length])),
    slaughtered: ordered.filter(event => event.action === 'slaughter').length,
    meatFromHusbandry: Number(ordered.filter(event => event.action === 'slaughter').reduce((sum, event) => sum + event.stored, 0).toFixed(1)),
    penRepairs: ordered.filter(event => event.action === 'pen-repair').length,
    abandonedPens: ordered.filter(event => event.action === 'pen-abandoned').length,
    destroyedPens: ordered.filter(event => event.action === 'pen-destroyed').length,
    enclosures: world.village.enclosures.length,
    captiveAnimals: world.animals.filter(animal => animal.enclosureId != null).length,
    totalFeedUsed: Number(world.monthlyRecords.reduce((sum, record) => sum + (record.feedUsed || 0), 0).toFixed(2)),
    elapsedMs: Math.round(performance.now() - start)
  });
}
const count = key => runs.filter(run => run[key] != null).length;
process.stdout.write(`${JSON.stringify({ runs, aggregate: { seeds: runs.length, farmingDiscoveryRate: count('discoveredFarmingMonth') / runs.length, farmAdoptionRate: count('firstFarmMonth') / runs.length, harvestRate: count('firstHarvestMonth') / runs.length, partnerFormationRate: count('firstPartnerMonth') / runs.length, enclosureRate: count('firstEnclosureMonth') / runs.length, captiveBirthRate: count('firstCaptiveBirthMonth') / runs.length, extinctions: runs.filter(run => run.finalPopulation === 0).length }, heapMB: Number((process.memoryUsage().heapUsed / 1048576).toFixed(1)) }, null, 2)}\n`);
