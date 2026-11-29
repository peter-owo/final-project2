import { PERFORMANCE } from '../../../rules/index.js';
import { distance } from '../math.js';

const key = (x, y) => `${x},${y}`;

export const spatialSystem = {
  ensureSpatialIndex() {
    const previous = this._spatialIndex;
    if (previous && previous.peopleRef === this.people && previous.animalsRef === this.animals && previous.peopleCount === this.people.length && previous.animalCount === this.animals.length) return previous;
    const size = PERFORMANCE.chunkSize;
    const index = { peopleRef: this.people, animalsRef: this.animals, peopleCount: this.people.length, animalCount: this.animals.length, people: new Map(), animals: new Map(), order: new Map() };
    for (const [kind, items] of [['people', this.people], ['animals', this.animals]]) items.forEach((item, position) => {
      const chunk = key(Math.floor(item.x / size), Math.floor(item.y / size));
      if (!index[kind].has(chunk)) index[kind].set(chunk, new Set());
      index[kind].get(chunk).add(item);
      index.order.set(`${kind}:${item.id}`, position);
    });
    if (previous) this._spatialIndex = index;
    else Object.defineProperty(this, '_spatialIndex', { value: index, writable: true, configurable: true });
    return index;
  },
  updateSpatialIndex(agent, fromX, fromY) {
    const index = this._spatialIndex;
    if (!index || index.peopleRef !== this.people || index.animalsRef !== this.animals) return;
    const size = PERFORMANCE.chunkSize;
    const before = key(Math.floor(fromX / size), Math.floor(fromY / size));
    const after = key(Math.floor(agent.x / size), Math.floor(agent.y / size));
    if (before === after) return;
    const chunks = agent.species ? index.animals : index.people;
    chunks.get(before)?.delete(agent);
    if (!chunks.has(after)) chunks.set(after, new Set());
    chunks.get(after).add(agent);
  },
  spatialNearby(list, agent, radius, predicate) {
    const kind = list === this.people ? 'people' : list === this.animals ? 'animals' : null;
    if (!kind) return list.filter(item => item.id !== agent.id && distance(item, agent) <= radius && predicate(item));
    const index = this.ensureSpatialIndex();
    const size = PERFORMANCE.chunkSize, chunks = index[kind], result = [];
    for (let cy = Math.floor((agent.y - radius) / size); cy <= Math.floor((agent.y + radius) / size); cy++) for (let cx = Math.floor((agent.x - radius) / size); cx <= Math.floor((agent.x + radius) / size); cx++) {
      for (const item of chunks.get(key(cx, cy)) || []) if (item.id !== agent.id && distance(item, agent) <= radius && predicate(item)) result.push(item);
    }
    return result.sort((a, b) => index.order.get(`${kind}:${a.id}`) - index.order.get(`${kind}:${b.id}`));
  }
};
