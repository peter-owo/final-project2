export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
