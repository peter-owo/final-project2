// Seeded gradient noise: smooth local slopes with independent octaves.
function hash(x, y, seed) {
  let value = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  value = Math.imul(value ^ value >>> 13, 1274126177);
  return (value ^ value >>> 16) >>> 0;
}

const fade = value => value * value * value * (value * (value * 6 - 15) + 10);
const lerp = (a, b, amount) => a + (b - a) * amount;

function gradient(x, y, seed, dx, dy) {
  const direction = hash(x, y, seed) & 7;
  const gx = [1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071][direction];
  const gy = [0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071][direction];
  return gx * dx + gy * dy;
}

export function perlin(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fade(fx), v = fade(fy);
  const low = lerp(gradient(ix, iy, seed, fx, fy), gradient(ix + 1, iy, seed, fx - 1, fy), u);
  const high = lerp(gradient(ix, iy + 1, seed, fx, fy - 1), gradient(ix + 1, iy + 1, seed, fx - 1, fy - 1), u);
  return Math.max(0, Math.min(1, 0.5 + lerp(low, high, v) * 0.9));
}

export function fractalNoise(x, y, seed, octaves = 4) {
  let total = 0, weight = 0, amplitude = 1, frequency = 1;
  for (let i = 0; i < octaves; i++) {
    total += (perlin(x * frequency, y * frequency, seed + i * 193) * 2 - 1) * amplitude;
    weight += amplitude;
    amplitude *= 0.52;
    frequency *= 2;
  }
  return total / weight;
}
