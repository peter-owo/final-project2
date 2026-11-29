export const PERFORMANCE = {
  chunkSize: 16,
  pathfinding: { maxSearchesPerTick: 32, maxExpansionsPerTick: 20000, cacheLimit: 2048, cacheLifetimeDays: 10, unreachableCooldownDays: 3 },
  history: { detailedEventLimit: 5000, detailedEventMonths: 24, monthlyHistoryMonths: 120, annualHistoryYears: 100, olderHistoryBucketYears: 10 },
  simulation: { batchBudgetMs: 8, maxTicksPerBatch: 64 },
  render: { targetFPS: 30, overlayRefreshMs: 500 },
  profiling: { enabled: false, sampleLimit: 120 },
  ui: { globalRefreshMs: 1000, settlementSnapshotAutoRefresh: false, maxVisibleProjects: 3, historyPageSize: 50, settlementPanelWidth: 320 }
};
