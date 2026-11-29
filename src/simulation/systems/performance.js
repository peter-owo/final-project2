import { PERFORMANCE } from '../../../rules/index.js';

export const performanceSystem = {
  enablePerformanceDebug(enabled = true) {
    if (!this._performanceDebug) Object.defineProperty(this, '_performanceDebug', { value: { enabled: false, samples: new Map() }, configurable: true });
    this._performanceDebug.enabled = enabled;
  },
  profile(section, work) {
    const debug = this._performanceDebug;
    if (!debug?.enabled) return work();
    const start = performance.now();
    try { return work(); }
    finally {
      const samples = debug.samples.get(section) || [];
      samples.push(performance.now() - start);
      if (samples.length > PERFORMANCE.profiling.sampleLimit) samples.shift();
      debug.samples.set(section, samples);
    }
  },
  performanceReport() {
    const rows = [...(this._performanceDebug?.samples || new Map())].map(([section, samples]) => ({ section, samples: samples.length, averageMs: Number((samples.reduce((sum, ms) => sum + ms, 0) / samples.length).toFixed(2)), maxMs: Number(Math.max(...samples).toFixed(2)) }));
    return rows.sort((a, b) => b.averageMs - a.averageMs);
  }
};
