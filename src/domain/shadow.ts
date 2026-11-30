import { cross, dot, normalize, type Vec3 } from "@domain/vec3";

/**
 * Shadow maps built from the splats themselves: rasterise the occluders as seen from the light
 * into a depth grid, then a point is in shadow if something in its cell sits closer to the light.
 */
export interface Occluder {
  readonly position: Vec3;
  /** Footprint radius in world units (roughly the splat's standard deviation). */
  readonly radius: number;
}

/** Directional light (sun, moon): an orthographic depth grid looking down the light ray. */
export function directionalShadow(casters: readonly Occluder[], toLight: Vec3, cell = 0.06, bias = 0.15): (p: Vec3) => boolean {
  const l = normalize(toLight);
  const u = normalize(cross(l, Math.abs(l[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = cross(l, u);
  if (casters.length === 0) return () => false;
  let [minU, minV, maxU, maxV] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const c of casters) {
    const [pu, pv] = [dot(c.position, u), dot(c.position, v)];
    minU = Math.min(minU, pu - c.radius);
    minV = Math.min(minV, pv - c.radius);
    maxU = Math.max(maxU, pu + c.radius);
    maxV = Math.max(maxV, pv + c.radius);
  }
  const w = Math.ceil((maxU - minU) / cell) + 1;
  const h = Math.ceil((maxV - minV) / cell) + 1;
  const depth = new Float32Array(w * h).fill(-Infinity); // larger = nearer the light
  for (const c of casters) {
    const [pu, pv, d] = [dot(c.position, u), dot(c.position, v), dot(c.position, l)];
    const x0 = Math.max(0, Math.floor((pu - c.radius - minU) / cell));
    const x1 = Math.min(w - 1, Math.floor((pu + c.radius - minU) / cell));
    const y0 = Math.max(0, Math.floor((pv - c.radius - minV) / cell));
    const y1 = Math.min(h - 1, Math.floor((pv + c.radius - minV) / cell));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (d > depth[y * w + x]!) depth[y * w + x] = d;
  }
  return (p) => {
    const x = Math.floor((dot(p, u) - minU) / cell);
    const y = Math.floor((dot(p, v) - minV) / cell);
    if (x < 0 || y < 0 || x >= w || y >= h) return false;
    return depth[y * w + x]! > dot(p, l) + bias;
  };
}

/** Point light (a fire, a candle): an equirectangular depth map of distances around the light. */
export interface PointShadow {
  readonly light: Vec3;
  readonly cols: number;
  readonly rows: number;
  readonly depth: Float32Array;
}

export function createPointShadow(light: Vec3, rows = 180): PointShadow {
  const cols = rows * 2;
  return { light, cols, rows, depth: new Float32Array(cols * rows).fill(Infinity) };
}

export const clonePointShadow = (m: PointShadow): PointShadow => ({ ...m, depth: m.depth.slice() });

/** Which cell of the map a point falls in, and how far it is from the light. */
export function pointCell(m: PointShadow, p: Vec3): { cell: number; dist: number } {
  const [dx, dy, dz] = [p[0] - m.light[0], p[1] - m.light[1], p[2] - m.light[2]];
  const dist = Math.hypot(dx, dy, dz) || 1e-6;
  const row = Math.min(m.rows - 1, Math.floor(((Math.asin(dy / dist) + Math.PI / 2) / Math.PI) * m.rows));
  const col = Math.min(m.cols - 1, Math.floor(((Math.atan2(dz, dx) + Math.PI) / (2 * Math.PI)) * m.cols));
  return { cell: row * m.cols + col, dist };
}

/** Splat an occluder into the map: every cell its angular footprint covers keeps the nearest distance. */
export function stampPoint(m: PointShadow, p: Vec3, radius: number): void {
  const [dx, dy, dz] = [p[0] - m.light[0], p[1] - m.light[1], p[2] - m.light[2]];
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-6) return;
  const el = Math.asin(dy / dist);
  const az = Math.atan2(dz, dx);
  const ar = Math.asin(Math.min(1, radius / dist));
  const rowOf = (e: number) => Math.floor(((e + Math.PI / 2) / Math.PI) * m.rows);
  const r0 = Math.max(0, rowOf(el - ar));
  const r1 = Math.min(m.rows - 1, rowOf(el + ar));
  for (let r = r0; r <= r1; r++) {
    const rowEl = ((r + 0.5) / m.rows) * Math.PI - Math.PI / 2;
    const azr = ar / Math.max(0.05, Math.cos(rowEl));
    const span = Math.min(m.cols, Math.ceil((azr / Math.PI) * m.cols) + 1);
    const c0 = Math.floor(((az - azr + Math.PI) / (2 * Math.PI)) * m.cols);
    for (let k = 0; k < span; k++) {
      const c = (((c0 + k) % m.cols) + m.cols) % m.cols;
      const i = r * m.cols + c;
      if (dist < m.depth[i]!) m.depth[i] = dist;
    }
  }
}
