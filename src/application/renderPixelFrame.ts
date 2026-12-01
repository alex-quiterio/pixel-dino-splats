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
  /**
   * Only render rows [from, to) of the frame (to split one frame across workers). Defaults to all rows.
   * prepareFrame then drops splats that can't reach those rows, so a frame prepared for some rows can only
   * rasterise rows inside them.
   */
  readonly rows?: readonly [number, number];
}

/** A pixel this transparent (what light still gets through) can't change once quantised. */
const OPAQUE = 1 / 255;
/** Never look further out than 3 sigma: past that a gaussian adds nothing a palette can show. */
const MAX_Q = 9;
/** Tiles are 16x16: small enough that a tile's colour and light buffers stay in L1 cache. */
const TILE_BITS = 4;
const TILE = 1 << TILE_BITS;
const TILE_PX = TILE * TILE;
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
    // one row of margin each side, which the outline pass reads
    ...(opts.rows ? { rows: [Math.max(0, opts.rows[0] - 1), Math.min(height, opts.rows[1] + 1)] as const } : {}),
  };
  const P = projectSplats(splats, viewRotation(camera.yaw, camera.pitch), camera, OPAQUE);
  return { splats, palette, width, height, P, order: sortNearFirst(P) };
}

/** Rasterise rows [from, to) of a prepared frame (all rows by default). */
export function rasterRows(frame: PreparedFrame, rows?: readonly [number, number]): PixelFrame {
  const { palette, width, height } = frame;
  // A horizontal band of the frame, plus one row of margin each side so the outline is seamless across bands.
  const [r0, r1] = rows ?? [0, height];
  const e0 = Math.max(0, r0 - 1);
  const e1 = Math.min(height, r1 + 1);
  const bh = e1 - e0;
  const { rgb, trans } = blendBand(frame, e0, e1);

  // Quantise to the palette, hard-threshold alpha: this is what makes it pixel art.
  const { colors, isExtra, snap } = quantiser(palette);
  const data = new Uint8ClampedArray(width * bh * 4);
  const water = new Uint8Array(width * bh);
  const solid = (i: number) => trans[i]! <= 0.5;
  for (let i = 0; i < width * bh; i++) {
    const tr = trans[i]!;
    if (tr > 0.5) continue;
    const a = 1 - tr;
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
 * Blend rows [e0, e1) the way GPU splatters do: bin splats into 16x16 tiles once, then finish one tile at a
 * time in small cache-hot buffers, front to back, stopping a tile the moment every pixel in it is opaque.
 *
 * Tiles sit on a fixed grid anchored at the frame's top-left, and each pixel's maths doesn't depend on where
 * a span starts, so a pixel sees the same splats in the same order with the same arithmetic in any band:
 * bands rendered apart stitch into exactly the whole frame.
 */
function blendBand(frame: PreparedFrame, e0: number, e1: number): { rgb: Float32Array; trans: Float32Array } {
  const { splats, width, P, order } = frame;
  const bh = e1 - e0;
  const rgb = new Float32Array(width * bh * 3);
  const trans = new Float32Array(width * bh).fill(1); // light still getting through each pixel
  const n = order.length;
  const tilesX = (width + TILE - 1) >> TILE_BITS;
  const tileY0 = e0 >> TILE_BITS;
  const tilesY = ((e1 - 1) >> TILE_BITS) - tileY0 + 1;

  // Pass 1: each splat's cutoff and the tiles its (cutoff-shrunk) ellipse box touches, inside this band.
  const cut = new Float32Array(n);
  const yrad = new Float32Array(n);
  const box = new Int32Array(n * 4); // tx0, tx1, ty0, ty1 (ty relative to tileY0); tx0 > tx1 means "skip"
  const counts = new Uint32Array(tilesX * tilesY + 1);
  for (let k = 0; k < n; k++) {
    const j = order[k]!;
    const op = P.opacity[j]!;
    const q = Math.min(MAX_Q, 2 * Math.log(255 * op)); // beyond this, alpha < 1/255
    box[k * 4] = 1;
    box[k * 4 + 1] = 0;
    if (q <= 0) continue;
    const shrink = Math.sqrt(q / MAX_Q);
    const yr = P.ry[j]! * shrink;
    const xr = P.rx[j]! * shrink;
    const px = P.x[j]!;
    const py = P.y[j]!;
    const y0 = Math.max(e0, Math.ceil(py - yr - 0.5));
    const y1 = Math.min(e1 - 1, Math.floor(py + yr - 0.5));
    const x0 = Math.max(0, Math.ceil(px - xr - 0.5));
    const x1 = Math.min(width - 1, Math.floor(px + xr - 0.5));
    if (y0 > y1 || x0 > x1) continue;
    cut[k] = q;
    yrad[k] = yr;
    const tx0 = x0 >> TILE_BITS;
    const tx1 = x1 >> TILE_BITS;
    const ty0 = (y0 >> TILE_BITS) - tileY0;
    const ty1 = (y1 >> TILE_BITS) - tileY0;
    box[k * 4] = tx0;
    box[k * 4 + 1] = tx1;
    box[k * 4 + 2] = ty0;
    box[k * 4 + 3] = ty1;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) counts[ty * tilesX + tx]!++;
  }
  // Pass 2: per-tile lists, filled in sorted order, so each list is already nearest first.
  let total = 0;
  for (let t = 0; t < tilesX * tilesY; t++) {
    const c = counts[t]!;
    counts[t] = total;
    total += c;
  }
  counts[tilesX * tilesY] = total;
  const cursor = counts.slice();
  const lists = new Uint32Array(total);
  for (let k = 0; k < n; k++) {
    const tx0 = box[k * 4]!;
    const tx1 = box[k * 4 + 1]!;
    if (tx0 > tx1) continue;
    const ty0 = box[k * 4 + 2]!;
    const ty1 = box[k * 4 + 3]!;
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) lists[cursor[ty * tilesX + tx]!++] = k;
  }

  // Pass 3: finish each tile in its own small buffers.
  const tRgb = new Float32Array(TILE_PX * 3);
  const tTrans = new Float32Array(TILE_PX);
  const rowOpen = new Int32Array(TILE); // per tile row: pixels still letting light through
  for (let ty = 0; ty < tilesY; ty++) {
    const top = Math.max(e0, (ty + tileY0) << TILE_BITS);
    const bottom = Math.min(e1 - 1, ((ty + tileY0) << TILE_BITS) + TILE - 1);
    const tileTop = (ty + tileY0) << TILE_BITS;
    for (let tx = 0; tx < tilesX; tx++) {
      const t = ty * tilesX + tx;
      const from = counts[t]!;
      const to = counts[t + 1]!;
      if (from === to) continue;
      const left = tx << TILE_BITS;
      const right = Math.min(width - 1, left + TILE - 1);
      let open = (bottom - top + 1) * (right - left + 1); // pixels still letting light through
      tRgb.fill(0);
      tTrans.fill(1);
      rowOpen.fill(0);
      for (let y = top; y <= bottom; y++) rowOpen[y - tileTop] = right - left + 1;
      for (let l = from; l < to && open > 0; l++) {
        const k = lists[l]!;
        const j = order[k]!;
        const A = P.a[j]!;
        const B = P.b[j]!;
        const C = P.c[j]!;
        const op = P.opacity[j]!;
        const px = P.x[j]!;
        const py = P.y[j]!;
        const q = cut[k]!;
        const yr = yrad[k]!;
        const y0 = Math.max(top, Math.ceil(py - yr - 0.5));
        const y1 = Math.min(bottom, Math.floor(py + yr - 0.5));
        const color = splats[P.source[j]!]!.color;
        const cr = color[0];
        const cg = color[1];
        const cb = color[2];
        for (let y = y0; y <= y1; y++) {
          if (rowOpen[y - tileTop] === 0) continue; // this row of the tile is already opaque
          const dy = y + 0.5 - py;
          const disc = B * B * dy * dy - A * (C * dy * dy - q);
          if (disc < 0) continue;
          const root = Math.sqrt(disc);
          const x0 = Math.max(left, Math.ceil(px + (-B * dy - root) / A - 0.5));
          const x1 = Math.min(right, Math.floor(px + (-B * dy + root) / A - 0.5));
          const bdy = 2 * B * dy;
          const cdy = C * dy * dy;
          const row = (y - tileTop) << TILE_BITS;
          for (let x = x0; x <= x1; x++) {
            const i = row + x - left;
            const tr = tTrans[i]!;
            if (tr < OPAQUE) continue;
            const dx = x + 0.5 - px;
            const qx = (A * dx + bdy) * dx + cdy;
            if (qx > q) continue;
            const a = op * GAUSS[qx > 0 ? (qx * GAUSS_RES + 0.5) | 0 : 0]!;
            const w = a * tr;
            const i3 = i * 3;
            tRgb[i3] = tRgb[i3]! + cr * w;
            tRgb[i3 + 1] = tRgb[i3 + 1]! + cg * w;
            tRgb[i3 + 2] = tRgb[i3 + 2]! + cb * w;
            const nt = tr * (1 - a);
            tTrans[i] = nt;
            if (nt < OPAQUE) {
              open--;
              rowOpen[y - tileTop]!--;
            }
          }
        }
      }
      for (let y = top; y <= bottom; y++) {
        const src = (y - tileTop) << TILE_BITS;
        const dst = (y - e0) * width + left;
        trans.set(tTrans.subarray(src, src + right - left + 1), dst);
        rgb.set(tRgb.subarray(src * 3, (src + right - left + 1) * 3), dst * 3);
      }
    }
  }
  return { rgb, trans };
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
  // Open-addressed hash table on typed arrays: a frame snaps ~1M pixels, and a Map lookup per pixel showed up.
  let size = 1 << 14;
  let keys = new Int32Array(size).fill(-1);
  let vals = new Uint8Array(size);
  let used = 0;
  const slot = (key: number) => {
    let h = Math.imul(key, 0x9e3779b1) >>> (32 - Math.log2(size));
    while (keys[h] !== -1 && keys[h] !== key) h = (h + 1) & (size - 1);
    return h;
  };
  const snap = (r: number, g: number, b: number) => {
    const ri = Math.round(r);
    const gi = Math.round(g);
    const bi = Math.round(b);
    const key = (Math.min(511, Math.max(0, ri)) << 18) | (Math.min(511, Math.max(0, gi)) << 9) | Math.min(511, Math.max(0, bi));
    let h = slot(key);
    if (keys[h] === key) return vals[h]!;
    const ci = colors.indexOf(nearestColor(colors, ri, gi, bi));
    if (++used * 2 > size) {
      const [oldKeys, oldVals] = [keys, vals];
      size *= 2;
      keys = new Int32Array(size).fill(-1);
      vals = new Uint8Array(size);
      for (let i = 0; i < oldKeys.length; i++) {
        if (oldKeys[i] === -1) continue;
        const s2 = slot(oldKeys[i]!);
        keys[s2] = oldKeys[i]!;
        vals[s2] = oldVals[i]!;
      }
      h = slot(key);
    }
    keys[h] = key;
    vals[h] = ci;
    return ci;
  };
  const q = { colors, isExtra, snap };
  QUANTISERS.set(palette, q);
  return q;
}
