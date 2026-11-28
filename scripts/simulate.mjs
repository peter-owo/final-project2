import { World } from '../src/simulation/World.js';
import { validateWorld } from '../src/simulation/validate.js';

const flags = new Map(process.argv.slice(2).map(argument => argument.split('=', 2)));
const seed = Number(flags.get('--seed') ?? 42);
const months = Number(flags.get('--months') ?? 120);
if (!Number.isInteger(seed) || !Number.isInteger(months) || months < 0 || months > 12000) throw new Error('Use --seed=<integer> and --months=<0..12000>');
const world = new World(seed);
for (let month = 0; month < months; month++) world.step();
validateWorld(world);
process.stdout.write(`${JSON.stringify({ seed, months, ...world.summary(), events: world.logs.length })}\n`);
