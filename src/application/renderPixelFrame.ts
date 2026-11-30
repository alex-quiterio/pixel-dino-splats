import { projectSplats, viewRotation, type Camera, type ProjectedSplats } from "@domain/gaussianProjection";
import { nearestColor, paletteColors, type Palette } from "@domain/palette";
import type { Splat } from "@domain/splat";

export interface PixelFrame {
  readonly width: number;
  readonly height: number;
  /** RGBA, row-major, un-premultiplied. */
  readonly data: Uint8ClampedArray;
}

export interface RenderOptions {
  readonly width: number;
  readonly height: number;
  readonly yaw: number;
  readonly pitch?: number;
  readonly zoom?: number;
  /** World point at the centre of the frame, and how many world units the frame width spans. */
  readonly target?: readonly [number, number, number];
  readonly span?: number;
  /** Only render rows [from, to) of the frame (to split one frame across workers). Defaults to all rows. */
  readonly rows?: readonly [number, number];
}

/** A pixel this transparent (what light still gets through) can't change once quantised. */
const OPAQUE = 1 / 255;
/** Never look further out than 3 sigma: past that a gaussian adds nothing a palette can show. */
const MAX_Q = 9;
const TILE_BITS = 2;
const TILE = 1 << TILE_BITS;
/** exp(-q/2) tabulated over 0..MAX_Q: the inner loop's only transcendental, now a lookup. */
const GAUSS_RES = 512;
const GAUSS = Float32Array.from({ length: MAX_Q * GAUSS_RES + 2 }, (_, i) => Math.exp((-0.5 * i) / GAUSS_RES));

/**
 * Software gaussian-splat rasteriser at pixel-art resolution:
 * project -> depth sort -> alpha-blend gaussians -> snap to palette -> outline.
 *
 * Blending runs front to back ("under" instead of "over"), which gives the same picture as the
 * classic back-to-front order but lets us skip every pixel that is already opaque. In dense scenes
 * most splats are hidden behind others, so most of the work disappears.
 */
export function renderPixelFrame(splats: readonly Splat[], palette: Palette, opts: RenderOptions): PixelFrame {
  return rasterRows(prepareFrame(splats, palette, opts), opts.rows);
}

/** Everything about a frame that doesn't depend on which rows you draw: projected, culled, depth-sorted splats. */
export interface PreparedFrame {
  readonly splats: readonly Splat[];
  readonly palette: Palette;
  readonly width: number;
  readonly height: number;
  readonly P: ProjectedSplats;
  readonly order: Uint32Array;
}

/** Project and sort once per frame; then any number of bands can be rasterised from it (e.g. by parallel workers). */
export function prepareFrame(splats: readonly Splat[], palette: Palette, opts: RenderOptions): PreparedFrame {
  const { width, height } = opts;
  const camera: Camera = {
    yaw: opts.yaw,
    pitch: opts.pitch ?? 0.18,
    target: opts.target ?? [-1.2, 2.1, 0],
    pixelsPerUnit: (width / (opts.span ?? 12.6)) * (opts.zoom ?? 1),
    width,
    height,
  };
  const P = projectSplats(splats, viewRotation(camera.yaw, camera.pitch), camera, OPAQUE);
  return { splats, palette, width, height, P, order: sortNearFirst(P) };
}

/** Rasterise rows [from, to) of a prepared frame (all rows by default). */
export function rasterRows(frame: PreparedFrame, rows?: readonly [number, number]): PixelFrame {
  const { splats, palette, width, height, P, order } = frame;
  // A horizontal band of the frame, plus one row of margin each side so the outline is seamless across bands.
  const [r0, r1] = rows ?? [0, height];
  const e0 = Math.max(0, r0 - 1);
  const e1 = Math.min(height, r1 + 1);
  const bh = e1 - e0;

  const rgb = new Float32Array(width * bh * 3);
  const trans = new Float32Array(width * bh).fill(1); // light still getting through each pixel
  // Coarse occlusion: count opaque pixels per 4x4 tile, so hidden splats and covered tiles are skipped wholesale.
  const tw = (width + TILE - 1) >> TILE_BITS;
  const th = (bh + TILE - 1) >> TILE_BITS;
  const tileLeft = new Int32Array(tw * th); // pixels per tile still letting light through
  for (let ty = 0; ty < th; ty++) {
    for (let tx = 0; tx < tw; tx++) tileLeft[ty * tw + tx] = (Math.min(TILE, width - tx * TILE)) * (Math.min(TILE, bh - ty * TILE));
  }
  for (let k = 0; k < order.length; k++) {
    const j = order[k]!;
    const [A, B, C, op, px, py] = [P.a[j]!, P.b[j]!, P.c[j]!, P.opacity[j]!, P.x[j]!, P.y[j]!];
    const q = Math.min(MAX_Q, 2 * Math.log(255 * op)); // beyond this, alpha < 1/255
    if (q <= 0) continue;
    // Walk only the rows and, per row, the columns inside the ellipse A dx^2 + 2B dx dy + C dy^2 <= q.
    const shrink = Math.sqrt(q / MAX_Q);
    const yr = P.ry[j]! * shrink;
    const xr = P.rx[j]! * shrink;
    const y0 = Math.max(e0, Math.ceil(py - yr - 0.5));
    const y1 = Math.min(e1 - 1, Math.floor(py + yr - 0.5));
    const bx0 = Math.max(0, Math.ceil(px - xr - 0.5));
    const bx1 = Math.min(width - 1, Math.floor(px + xr - 0.5));
    if (y0 > y1 || bx0 > bx1) continue;
    // Fully hidden behind what's already drawn? Then this splat can't change a single pixel.
    let visible = false;
    for (let ty = (y0 - e0) >> TILE_BITS; ty <= (y1 - e0) >> TILE_BITS && !visible; ty++) {
      for (let tx = bx0 >> TILE_BITS; tx <= bx1 >> TILE_BITS; tx++) {
        if (tileLeft[ty * tw + tx]! > 0) {
          visible = true;
          break;
        }
      }
    }
    if (!visible) continue;
    const [cr, cg, cb] = splats[P.source[j]!]!.color;
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - py;
      const disc = B * B * dy * dy - A * (C * dy * dy - q);
      if (disc < 0) continue;
      const root = Math.sqrt(disc);
      const x0 = Math.max(0, Math.ceil(px + (-B * dy - root) / A - 0.5));
      const x1 = Math.min(width - 1, Math.floor(px + (-B * dy + root) / A - 0.5));
      const row = (y - e0) * width;
      const tileRow = ((y - e0) >> TILE_BITS) * tw;
      for (let x = x0; x <= x1; ) {
        const tile = tileRow + (x >> TILE_BITS);
        const tileEnd = Math.min(x1, (x | (TILE - 1)));
        if (tileLeft[tile] === 0) {
          x = tileEnd + 1; // the whole tile is already opaque
          continue;
        }
        // q(dx) = A dx^2 + 2B dx dy + C dy^2, stepped one pixel at a time: q(dx+1) = q(dx) + A(2dx+1) + 2B dy
        let dx = x + 0.5 - px;
        let qx = A * dx * dx + 2 * B * dx * dy + C * dy * dy;
        let step = A * (2 * dx + 1) + 2 * B * dy;
        for (; x <= tileEnd; x++, qx += step, step += 2 * A, dx++) {
          const i = row + x;
          const t = trans[i]!;
          if (t < OPAQUE || qx > q) continue;
          const a = op * GAUSS[qx > 0 ? (qx * GAUSS_RES + 0.5) | 0 : 0]!;
          const w = a * t;
          const i3 = i * 3;
          rgb[i3] = rgb[i3]! + cr * w;
          rgb[i3 + 1] = rgb[i3 + 1]! + cg * w;
          rgb[i3 + 2] = rgb[i3 + 2]! + cb * w;
          const nt = t * (1 - a);
          trans[i] = nt;
          if (nt < OPAQUE) tileLeft[tile]!--;
        }
      }
    }
  }

  // Quantise to the palette, hard-threshold alpha: this is what makes it pixel art.
  const { colors, isExtra, snap } = quantiser(palette);
  const data = new Uint8ClampedArray(width * bh * 4);
  const water = new Uint8Array(width * bh);
  const solid = (i: number) => trans[i]! <= 0.5;
  for (let i = 0; i < width * bh; i++) {
    if (!solid(i)) continue;
    const a = 1 - trans[i]!;
    const ci = snap(rgb[i * 3]! / a, rgb[i * 3 + 1]! / a, rgb[i * 3 + 2]! / a);
    const c = colors[ci]!;
    data[i * 4] = c[0];
    data[i * 4 + 1] = c[1];
    data[i * 4 + 2] = c[2];
    data[i * 4 + 3] = 255;
    water[i] = isExtra[ci]!;
  }
  // 1px outline around the silhouette. Only the creature casts one; scenery colours (extras) don't.
  const caster = (i: number) => solid(i) && !water[i];
  const o = palette.outline;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (solid(i)) continue;
      const near = (x > 0 && caster(i - 1)) || (x < width - 1 && caster(i + 1)) || (y > 0 && caster(i - width)) || (y < bh - 1 && caster(i + width));
      if (!near) continue;
      data[i * 4] = o[0];
      data[i * 4 + 1] = o[1];
      data[i * 4 + 2] = o[2];
      data[i * 4 + 3] = 255;
    }
  }
  if (e0 === r0 && e1 === r1) return { width, height: bh, data };
  return { width, height: r1 - r0, data: data.slice((r0 - e0) * width * 4, (r1 - e0) * width * 4) }; // drop the margin rows
}

/**
 * Indices into the projected splats, nearest first. An LSD radix sort on the float depth bits:
 * linear time and no comparator calls, which matters at 100k+ splats per frame.
 */
function sortNearFirst(P: ProjectedSplats): Uint32Array {
  const n = P.count;
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = -P.depth[i]!; // larger depth = nearer the camera
  const bits = new Uint32Array(f.buffer);
  for (let i = 0; i < n; i++) bits[i] = bits[i]! & 0x80000000 ? ~bits[i]! >>> 0 : (bits[i]! | 0x80000000) >>> 0; // floats -> sortable uints
  let idx = new Uint32Array(n);
  let tmp = new Uint32Array(n);
  for (let i = 0; i < n; i++) idx[i] = i;
  const count = new Uint32Array(65536);
  for (const shift of [0, 16]) {
    count.fill(0);
    for (let i = 0; i < n; i++) count[(bits[idx[i]!]! >>> shift) & 0xffff]!++;
    let sum = 0;
    for (let b = 0; b < 65536; b++) {
      const c = count[b]!;
      count[b] = sum;
      sum += c;
    }
    for (let i = 0; i < n; i++) {
      const j = idx[i]!;
      tmp[count[(bits[j]! >>> shift) & 0xffff]!++] = j;
    }
    [idx, tmp] = [tmp, idx];
  }
  return idx;
}

interface Quantiser {
  readonly colors: readonly (readonly [number, number, number])[];
  /** 1 for scenery colours (palette extras), which never get an outline. */
  readonly isExtra: Uint8Array;
  /** Nearest palette index for an RGB colour, memoised per (rounded) colour: scenes reuse few blends. */
  readonly snap: (r: number, g: number, b: number) => number;
}
const QUANTISERS = new WeakMap<Palette, Quantiser>();

function quantiser(palette: Palette): Quantiser {
  const hit = QUANTISERS.get(palette);
  if (hit) return hit;
  const colors = paletteColors(palette);
  const isExtra = new Uint8Array(colors.map((c) => (palette.extras.some((e) => e[0] === c[0] && e[1] === c[1] && e[2] === c[2]) ? 1 : 0)));
  const memo = new Map<number, number>();
  const snap = (r: number, g: number, b: number) => {
    const [ri, gi, bi] = [Math.round(r), Math.round(g), Math.round(b)];
    const key = (Math.min(511, Math.max(0, ri)) << 18) | (Math.min(511, Math.max(0, gi)) << 9) | Math.min(511, Math.max(0, bi));
    let ci = memo.get(key);
    if (ci === undefined) {
      ci = colors.indexOf(nearestColor(colors, ri, gi, bi));
      memo.set(key, ci);
    }
    return ci;
  };
  const q = { colors, isExtra, snap };
  QUANTISERS.set(palette, q);
  return q;
}
