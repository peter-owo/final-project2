// Work is counted in worker days. Barriers are individual occupied tiles.
export const DEFENSE = {
  trampling: 0.12,
  grazing: 0.08,
  threatMemoryMonths: 72,
  farmLossToAct: 1,
  attackToAct: 1,
  projectWorkers: 3,
  projectWork: 12,
  workerHunger: 0.35,
  repairWork: 5,
  wearPerMonth: 0.12,
  animalDamage: 9,
  kinds: {
    cropFence: { name: '農田柵欄', wood: 3, thatch: 2, stone: 0, health: 35 },
    houseBarrier: { name: '住宅屏障', wood: 5, thatch: 0, stone: 1, health: 55 },
    wall: { name: '聚落圍牆', wood: 5, thatch: 0, stone: 3, health: 80 },
    gate: { name: '出入口', wood: 4, thatch: 0, stone: 2, health: 60 }
  }
};
