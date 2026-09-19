import { hex, ramp, type Palette, type Rgb } from "@domain/palette";
import { createRng } from "@domain/rng";
import { clampBand, createSculptor, shadeBand, type ColorFn } from "@domain/sculpt";
import { quatAxis, quatMatrix, quatMul, type Quat, type Splat } from "@domain/splat";
import { cross, normalize, type Vec3 } from "@domain/vec3";

/**
 * body = Zeus's sun-browned skin, belly = Hades's pallid skin, plate = gold;
 * extras = [marble x4, basalt x4, lightning x3, hellfire x3, Zeus hair x2, Hades hair x2, Zeus cloth x2,
 *           Hades cloth x2, cloud x2, leaf x2, eagle x2, pomegranate, Cerberus fur x4, Zeus iris, Hades iris,
 *           Styx x2]
 */
interface Colours {
  zeus: string[];
  hades: string[];
  marble: string[];
  basalt: string[];
  bolt: string[];
  fire: string[];
  zhair: string[];
  hhair: string[];
  zcloth: string[];
  hcloth: string[];
  cloud: string[];
  leaf: string[];
  eagle: string[];
  pom: string;
  fur: string[];
  irises: [string, string];
  styx: string[];
}
const greekPalette = (name: string, c: Colours): Palette => ({
  name,
  body: ramp(...c.zeus),
  belly: ramp(...c.hades),
  plate: ramp("#6a4208", "#b07a14", "#e8b030", "#fff0a0"),
  outline: hex("#0c0a10"),
  eyeWhite: hex("#fffaf2"),
  pupil: hex("#06040a"),
  extras: [
    ...ramp(...c.marble),
    ...ramp(...c.basalt),
    ...ramp(...c.bolt),
    ...ramp(...c.fire),
    ...ramp(...c.zhair),
    ...ramp(...c.hhair),
    ...ramp(...c.zcloth),
    ...ramp(...c.hcloth),
    ...ramp(...c.cloud),
    ...ramp(...c.leaf),
    ...ramp(...c.eagle),
    hex(c.pom),
    ...ramp(...c.fur),
    hex(c.irises[0]),
    hex(c.irises[1]),
    ...ramp(...c.styx),
  ],
});

const BASE: Colours = {
  zeus: ["#8a5434", "#c08058", "#e2a87c", "#f8cca0"],
  hades: ["#34344a", "#62627c", "#9898b2", "#d0d0e4"],
  marble: ["#86869a", "#b8b8c6", "#e2e0e2", "#ffffff"],
  basalt: ["#0c0a12", "#1c1824", "#302a3a", "#4c4458"],
  bolt: ["#2a5ac8", "#7ad8ff", "#ffffff"],
  fire: ["#8a1a08", "#f06018", "#ffd060"],
  zhair: ["#a4a4b4", "#f2f2f6"],
  hhair: ["#08080e", "#282840"],
  zcloth: ["#1c4896", "#5a9ae0"],
  hcloth: ["#260c36", "#56287a"],
  cloud: ["#98a2c0", "#f4f6ff"],
  leaf: ["#34562a", "#78a04a"],
  eagle: ["#4a2c14", "#9a6a34"],
  pom: "#d0102e",
  fur: ["#08060a", "#181420", "#302838", "#544a5c"],
  irises: ["#4aa8ff", "#ffb040"],
  styx: ["#0a1a24", "#3a8c8c"],
};

export const ZEUS_HADES_PALETTES: readonly Palette[] = [
  greekPalette("olympus", BASE),
  greekPalette("titanomachy", {
    ...BASE,
    marble: ["#6a6880", "#9a98b0", "#cccadc", "#f4f2ff"],
    bolt: ["#5a24c0", "#c08aff", "#ffffff"],
    fire: ["#6a0a24", "#d42050", "#ff90b0"],
    cloud: ["#4a4a6c", "#9c9cc4"],
    zcloth: ["#5a1a1a", "#b0402c"],
    irises: ["#c08aff", "#ff6090"],
  }),
  greekPalette("asphodel", {
    ...BASE,
    hades: ["#2a3a36", "#566e66", "#8aa89c", "#c8e4d8"],
    bolt: ["#a86a10", "#ffd040", "#fffbe0"],
    fire: ["#0a4a2a", "#2ac070", "#c4ffd8"],
    hcloth: ["#0c2828", "#285a58"],
    zcloth: ["#e0dcd0", "#fffdf6"],
    styx: ["#06221a", "#3ac090"],
    irises: ["#ffd040", "#80ffb0"],
  }),
];

export const ZEUS_HADES_VIEW = { target: [0, 3.5, -0.3] as Vec3, span: 11.0, pitch: 0.12 };

// ---------------------------------------------------------------- layout
/** Top of the floating island: half Olympian marble, half underworld basalt. */
const F = 0.3;
const ISLAND_R = 4.7;
const GOD_SCALE = 1.22;
const HEAD_SCALE = 1.15;

interface Frame {
  readonly pos: Vec3;
  readonly yaw: number;
  readonly scale: number;
  /** Local y the scale grows about (the feet). */
  readonly floor: number;
}
const ZEUS: Frame = { pos: [-1.85, 0, 0.2], yaw: 0.36, scale: GOD_SCALE, floor: F };
const HADES: Frame = { pos: [2.05, 0, -0.45], yaw: -0.42, scale: GOD_SCALE, floor: F };
const CERB: Frame = { pos: [0.5, 0, 1.15], yaw: -0.5, scale: 1.3, floor: F };

const toWorld = (g: Frame, p: Vec3): Vec3 => {
  const [c, s] = [Math.cos(g.yaw) * g.scale, Math.sin(g.yaw) * g.scale];
  return [p[0] * c + p[2] * s + g.pos[0], g.floor + (p[1] - g.floor) * g.scale + g.pos[1], -p[0] * s + p[2] * c + g.pos[2]];
};
const dirToWorld = (g: Frame, d: Vec3): Vec3 => {
  const [c, s] = [Math.cos(g.yaw), Math.sin(g.yaw)];
  return [d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c];
};

/** Seated Hades sits this much lower than a standing figure, from the hips up. */
const SIT = -0.44;
const Z_NECK_L: Vec3 = [0, F + 2.86, 0.02];
const H_NECK_L: Vec3 = [0, F + 2.86 + SIT, 0.02];
const Z_SHOULDER_OUT_L: Vec3 = [-0.5, F + 2.55, 0];
const STORM: Vec3 = [-2.6, 8.15, -2.2];

// Cerberus: three heads on three necks
const C_NECK_ROOT_L: Vec3 = [0, F + 1.42, 0.16];
const C_HEADS: readonly { at: Vec3; yaw: number; pitch: number }[] = [
  { at: [-0.52, F + 1.86, 0.38], yaw: -0.65, pitch: 0.05 },
  { at: [0, F + 2.08, 0.5], yaw: 0, pitch: -0.1 },
  { at: [0.52, F + 1.86, 0.38], yaw: 0.65, pitch: 0.1 },
];
const C_TAIL_ROOT_L: Vec3 = [0, F + 0.45, -0.78];

// rig groups
const Z_HEAD = 1;
const Z_EYE = 2;
const Z_ARM = 3;
const Z_BOLT = 4;
const Z_CHEST = 5;
const Z_CLOTH = 6;
const H_HEAD = 10;
const H_EYE = 11;
const H_GLOW = 12;
const H_CHEST = 13;
const C_HEAD = 20; // + k
const C_JAW = 23; // + k
const C_TAIL = 27;
const C_CHEST = 28;
const EAGLE_HEAD = 30;
const EAGLE_WING_L = 31;
const EAGLE_WING_R = 32;
const LIGHTNING = 40;
const CLOUD = 41;
const STORM_CLOUD = 42;
const SOUL = 43;
const CRACK = 44;
const STYX_FLOW = 45;
const FALL = 46;
const BOAT = 47;
const LANTERN = 48;
const DRIP = 49;
const BRAZIER = 50;

const lerp3 = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const add3 = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const fract = (x: number) => x - Math.floor(x);
const hash2 = (i: number, j: number) => fract(Math.sin(i * 12.9898 + j * 78.233) * 43758.5453);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Rotate p about an arbitrary unit axis through pivot. */
function rotAbout(p: Vec3, pivot: Vec3, axis: Vec3, a: number): Vec3 {
  const m = quatMatrix(quatAxis(axis, a));
  const d = sub3(p, pivot);
  return [pivot[0] + m[0][0] * d[0] + m[0][1] * d[1] + m[0][2] * d[2], pivot[1] + m[1][0] * d[0] + m[1][1] * d[1] + m[1][2] * d[2], pivot[2] + m[2][0] * d[0] + m[2][1] * d[1] + m[2][2] * d[2]];
}
/** Turn a whole splat (its position and, if it is a stroke, its orientation). */
function turn(s: Splat, p: Vec3, pivot: Vec3, axis: Vec3, a: number): [Vec3, Quat | undefined] {
  return [rotAbout(p, pivot, axis, a), s.rotation ? quatMul(quatAxis(axis, a), s.rotation) : undefined];
}

/** Elbow for a two-bone arm from shoulder s to wrist w, bent toward `bend`. */
function elbowFor(s: Vec3, w: Vec3, l1: number, l2: number, bend: Vec3): Vec3 {
  const d = Math.hypot(w[0] - s[0], w[1] - s[1], w[2] - s[2]);
  const dir = normalize(sub3(w, s));
  const along = Math.max(0, Math.min(d, (d * d + l1 * l1 - l2 * l2) / (2 * d || 1)));
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bd = bend[0] * dir[0] + bend[1] * dir[1] + bend[2] * dir[2];
  const b = normalize([bend[0] - dir[0] * bd, bend[1] - dir[1] * bd, bend[2] - dir[2] * bd]);
  return [s[0] + dir[0] * along + b[0] * h, s[1] + dir[1] * along + b[1] * h, s[2] + dir[2] * along + b[2] * h];
}

/** Zeus's raised arm winds back and forth, ready to throw. */
const windUp = (t: number) => 0.16 * Math.sin(t * 0.9) + 0.05 * Math.sin(t * 2.3);
const Z_ARM_AXIS: Vec3 = dirToWorld(ZEUS, [1, 0, 0]);
const Z_SHOULDER = toWorld(ZEUS, Z_SHOULDER_OUT_L);
/** Where the thunderbolt's tip is, before the wind-up. */
const BOLT_TIP_L: Vec3 = [-0.72, F + 4.05, -0.42];
const STRIKE_PERIOD = 4.6;
const STRIKE_LEN = 0.42;

export function buildZeusHades(seed: number, palette: Palette): Splat[] {
  const rng = createRng(seed + 41000);
  const { splats, shell, dot, stroke, setDensity } = createSculptor(rng, 650);
  const X = palette.extras;
  const MARBLE = X.slice(0, 4);
  const BASALT = X.slice(4, 8);
  const BOLT = X.slice(8, 11);
  const FIRE = X.slice(11, 14);
  const [ZH_D, ZH_L] = [X[14]!, X[15]!];
  const [HH_D, HH_L] = [X[16]!, X[17]!];
  const [ZC_D, ZC_L] = [X[18]!, X[19]!];
  const [HC_D, HC_L] = [X[20]!, X[21]!];
  const [CLOUD_D, CLOUD_L] = [X[22]!, X[23]!];
  const [LEAF_D, LEAF_L] = [X[24]!, X[25]!];
  const [EAGLE_D, EAGLE_L] = [X[26]!, X[27]!];
  const POM = X[28]!;
  const FUR = X.slice(29, 33);
  const [Z_IRIS, H_IRIS] = [X[33]!, X[34]!];
  const [STYX_D, STYX_L] = [X[35]!, X[36]!];
  const GOLD = palette.plate;
  const INK = palette.pupil;
  const WHITE = palette.eyeWhite;

  const rig = (group: number, weight: number) => ({ group, weight });
  const tagFrom = (from: number, r: (s: Splat) => Splat["rig"]) => {
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      if (s.rig) continue;
      const g = r(s);
      if (g) splats[i] = { ...s, rig: g };
    }
  };
  /** Move everything sculpted since `from` out of a local frame into the world. */
  const place = (from: number, g: Frame, pre?: (i: number, p: Vec3) => [Vec3, number]) => {
    const q = quatAxis([0, 1, 0], g.yaw);
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      const [p, k0] = pre ? pre(i, s.position) : [s.position, 1];
      const k = k0 * g.scale;
      splats[i] = { ...s, position: toWorld(g, p), scale: [s.scale[0] * k, s.scale[1] * k, s.scale[2] * k], ...(s.rotation ? { rotation: quatMul(q, s.rotation) } : {}) };
    }
  };
  const gold: ColorFn = (n, p, b) => (Math.sin(p[0] * 40 + p[1] * 23 + p[2] * 31) > 0.93 ? WHITE : GOLD[clampBand(b)]!);
  const marble: ColorFn = (_n, p, b) => {
    const vein = Math.sin(p[0] * 7 + Math.sin(p[1] * 5 + p[2] * 3) * 3 + p[2] * 4);
    return Math.abs(vein) < 0.05 ? MARBLE[clampBand(b - 2)]! : MARBLE[clampBand(b + (b < 3 && Math.abs(vein) > 0.9 ? 1 : 0))]!;
  };
  const basalt: ColorFn = (_n, p, b) => (Math.sin(p[0] * 31 + p[1] * 17) * Math.sin(p[2] * 23 - p[1] * 11) > 0.8 ? BASALT[clampBand(b + 1)]! : BASALT[clampBand(b)]!);

  // ---------------------------------------------------------------- toolkit
  function tube(points: readonly Vec3[], r0: number, r1: number, colour: ColorFn): void {
    const lens = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1], p[2] - points[i]![2]));
    const total = lens.reduce((a, b) => a + b, 0);
    for (let d = 0; d <= total; ) {
      let acc = 0;
      let seg = 0;
      while (seg < lens.length - 1 && acc + lens[seg]! < d) acc += lens[seg++]!;
      const f = (d - acc) / (lens[seg] || 1);
      const r = r0 + (r1 - r0) * (d / total);
      shell(lerp3(points[seg]!, points[seg + 1]!, f), [r, r, r], colour, undefined, Math.min(0.028, r * 0.3));
      d += Math.max(0.015, r * 0.5);
    }
  }
  function box(c: Vec3, h: Vec3, dens: number, size: number, colour: ColorFn, mask = 0b111111): void {
    for (let f = 0; f < 6; f++) {
      if (!(mask & (1 << (5 - f)))) continue;
      const ax = f >> 1;
      const sg = f % 2 === 0 ? 1 : -1;
      const [j, k] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
      const count = Math.round(4 * h[j]! * h[k]! * dens);
      const n: [number, number, number] = [0, 0, 0];
      n[ax] = sg;
      for (let i = 0; i < count; i++) {
        const p: [number, number, number] = [0, 0, 0];
        p[ax] = c[ax]! + sg * h[ax]!;
        p[j] = c[j]! + rng.range(-h[j]!, h[j]!);
        p[k] = c[k]! + rng.range(-h[k]!, h[k]!);
        const sc: [number, number, number] = [size, size, size];
        sc[ax] = size * 0.45;
        splats.push({ position: p, scale: sc, color: colour(n, p, shadeBand(n)), opacity: rng.range(0.9, 1) });
      }
    }
  }
  function ring(c: Vec3, axis: Vec3, r: number, count: number, size: number, colour: (a: number) => Rgb): void {
    const ax = normalize(axis);
    const u = normalize(cross(ax, Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(ax, u);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      dot(add3(c, add3(mul3(u, Math.cos(a) * r), mul3(v, Math.sin(a) * r))), size, colour(a));
    }
  }
  /** A run of short strokes along a polyline, tapering w0 -> w1. */
  function line(pts: readonly Vec3[], w0: number, w1: number, colour: Rgb, opts: { rig?: Splat["rig"]; opacity?: number } = {}): void {
    for (let k = 0; k < pts.length - 1; k++) {
      const g = k / Math.max(1, pts.length - 2);
      stroke(pts[k]!, pts[k + 1]!, w0 + (w1 - w0) * g, colour, opts);
    }
  }
  const curve = (pts: readonly Vec3[], steps: number): Vec3[] => {
    // Catmull-Rom through the control points
    const out: Vec3[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)]!;
      const p1 = pts[i]!;
      const p2 = pts[i + 1]!;
      const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
      for (let s = 0; s < steps; s++) {
        const t = s / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        out.push([0, 1, 2].map((k) => 0.5 * (2 * p1[k]! + (-p0[k]! + p2[k]!) * t + (2 * p0[k]! - 5 * p1[k]! + 4 * p2[k]! - p3[k]!) * t2 + (-p0[k]! + 3 * p1[k]! - 3 * p2[k]! + p3[k]!) * t3)) as unknown as Vec3);
      }
    }
    out.push(pts[pts.length - 1]!);
    return out;
  };
  /** Fur, hair or feathers: flat strokes laid over an ellipsoid, combed along `flow`. */
  function pelt(c: Vec3, r: Vec3, dens: number, len: number, flow: Vec3, colour: ColorFn, keep?: (n: Vec3, p: Vec3) => boolean, rigAt?: (p: Vec3) => Splat["rig"]): void {
    const avg = (r[0] + r[1] + r[2]) / 3;
    const count = Math.round(4 * Math.PI * avg * avg * dens);
    for (let k = 0; k < count; k++) {
      const u = rng.onSphere();
      const n = normalize([u[0] / r[0], u[1] / r[1], u[2] / r[2]]);
      const q: Vec3 = [c[0] + u[0] * r[0], c[1] + u[1] * r[1], c[2] + u[2] * r[2]];
      if (keep && !keep(n, q)) continue;
      const fd = flow[0] * n[0] + flow[1] * n[1] + flow[2] * n[2];
      const t = normalize([flow[0] - n[0] * fd + n[0] * 0.2, flow[1] - n[1] * fd + n[1] * 0.2, flow[2] - n[2] * fd + n[2] * 0.2]);
      const L = len * rng.range(0.7, 1.3);
      let b = shadeBand(n);
      const j = rng.next();
      if (j < 0.12) b = clampBand(b + 1);
      else if (j < 0.24) b = clampBand(b - 1);
      const g = rigAt?.(q);
      stroke(q, add3(q, mul3(t, L)), len * 0.2, colour(n, q, b), { face: n, flat: 0.5, ...(g ? { rig: g } : {}) });
    }
  }
  /** A tight curl: a ring of strokes around the normal, the classic sculpted Greek lock. */
  function curl(c: Vec3, n: Vec3, r: number, colour: Rgb, colourHi: Rgb): void {
    const u = normalize(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const v = cross(n, u);
    const a0 = rng.range(0, Math.PI * 2);
    let prev: Vec3 | undefined;
    for (let k = 0; k <= 6; k++) {
      const a = a0 + (k / 6) * Math.PI * 1.7;
      const rr = r * (1 - k * 0.08);
      const p = add3(c, add3(mul3(u, Math.cos(a) * rr), mul3(v, Math.sin(a) * rr)));
      if (prev) stroke(prev, p, r * 0.45, Math.sin(a) > 0 ? colourHi : colour, { face: n, flat: 0.4 });
      prev = p;
    }
    dot(c, r * 0.45, colour);
  }

  // ---------------------------------------------------------------- shared human anatomy
  interface Body {
    skin: readonly Rgb[];
    dy: number;
    bare: boolean;
  }
  /** Skin, with the muscle lines Greek sculptors loved: linea alba, a six-pack, the iliac crest, the pecs' lower edge. */
  const skinFn = (S: readonly Rgb[], dy: number): ColorFn => (n, p, b) => {
    const y = p[1] - F - dy;
    let d = 0;
    if (n[2] > 0.45 && y > 1.86 && y < 2.22 && Math.abs(p[0]) < 0.16 && (Math.abs(p[0]) < 0.011 || fract((y - 1.86) / 0.12) < 0.13)) d = -1;
    if (n[2] > 0.35 && y > 2.25 && y < 2.3 && Math.abs(p[0]) > 0.04 && Math.abs(p[0]) < 0.3) d = -1;
    if (n[2] > 0.3 && Math.abs(y - 1.78 + Math.abs(p[0]) * 0.5) < 0.02 && Math.abs(p[0]) > 0.12 && Math.abs(p[0]) < 0.3) d = -1;
    return S[clampBand(b + d)]!;
  };
  function torso(body: Body, chestGroup: number): void {
    const from = splats.length;
    const skin = skinFn(body.skin, body.dy);
    const y = (v: number) => F + v + body.dy;
    shell([0, y(1.97), 0], [0.3, 0.3, 0.2], skin, undefined, 0.028);
    shell([0, y(2.32), -0.01], [0.42, 0.38, 0.23], skin, undefined, 0.028);
    shell([0, y(1.68), -0.02], [0.32, 0.2, 0.22], skin, undefined, 0.028);
    for (const sd of [-1, 1]) {
      shell([sd * 0.17, y(2.39), 0.12], [0.17, 0.12, 0.1], skin, undefined, 0.025);
      shell([sd * 0.47, y(2.54), 0], [0.15, 0.15, 0.15], skin, undefined, 0.025);
      shell([sd * 0.2, y(2.4), -0.12], [0.17, 0.2, 0.1], skin, undefined, 0.025);
      shell([sd * 0.25, y(1.98), 0.06], [0.09, 0.2, 0.12], skin, undefined, 0.025); // obliques
      dot([sd * 0.17, y(2.34), 0.215], 0.014, body.skin[0]!); // nipples
    }
    dot([0, y(1.88), 0.205], 0.014, body.skin[0]!);
    tube([[0, y(2.6), 0], [0, y(2.95), 0.03]], 0.13, 0.12, skin);
    for (const sd of [-1, 1]) tube([[sd * 0.04, y(2.86), 0.1], [sd * 0.13, y(2.62), 0.12]], 0.035, 0.03, skin); // sternocleidomastoid
    tagFrom(from, (s) => (s.position[1] > y(2.05) && s.position[1] < y(2.75) && Math.abs(s.position[0]) < 0.45 ? rig(chestGroup, 1) : undefined));
  }
  const L1 = 0.58;
  const L2 = 0.55;
  function arm(body: Body, sh: Vec3, wr: Vec3, bend: Vec3, cuff?: Rgb): Vec3 {
    const skin = skinFn(body.skin, body.dy);
    const el = elbowFor(sh, wr, L1, L2, bend);
    tube([sh, el], 0.125, 0.085, skin);
    tube([el, wr], 0.085, 0.06, skin);
    shell(lerp3(sh, el, 0.45), [0.1, 0.1, 0.1], skin, undefined, 0.025);
    shell(lerp3(el, wr, 0.3), [0.08, 0.08, 0.08], skin, undefined, 0.025);
    if (cuff) for (const f of [0.84, 0.9]) ring(lerp3(el, wr, f), sub3(wr, el), 0.08, 30, 0.018, () => (f === 0.84 ? cuff : GOLD[3]!));
    return el;
  }
  function fist(body: Body, c: Vec3, sd: number): void {
    const skin = skinFn(body.skin, body.dy);
    shell(c, [0.065, 0.08, 0.075], skin, undefined, 0.02);
    for (let k = 0; k < 4; k++) shell([c[0] - sd * 0.015, c[1] + 0.045 - k * 0.032, c[2] + 0.065], [0.028, 0.02, 0.025], skin, undefined, 0.012);
    shell([c[0] - sd * 0.05, c[1] + 0.05, c[2] + 0.04], [0.025, 0.04, 0.025], skin, undefined, 0.012);
  }
  /** An open hand: palm plus four fingers and a thumb, reaching along `dir`. */
  function openHand(body: Body, wr: Vec3, dir: Vec3, up: Vec3): void {
    const skin = skinFn(body.skin, body.dy);
    const side = normalize(cross(dir, up));
    const palm = add3(wr, mul3(dir, 0.07));
    shell(palm, [0.07, 0.07, 0.07], skin, undefined, 0.02);
    for (let k = 0; k < 4; k++) {
      const base = add3(add3(palm, mul3(dir, 0.06)), mul3(side, (k - 1.5) * 0.032));
      const len = 0.11 - Math.abs(k - 1.3) * 0.015;
      const mid = add3(base, mul3(dir, len * 0.55));
      const tip = add3(add3(base, mul3(dir, len)), mul3(up, -0.015));
      line([base, mid, tip], 0.02, 0.016, body.skin[2]!);
    }
    const tb = add3(palm, mul3(side, -0.06));
    line([tb, add3(add3(tb, mul3(side, -0.04)), mul3(dir, 0.06)), add3(add3(tb, mul3(side, -0.05)), mul3(dir, 0.11))], 0.022, 0.017, body.skin[2]!);
  }
  /** A bearded Greek head: brow, straight nose, deep-set eyes, sculpted curls; `crown` on top. */
  function head(body: Body, opts: { hair: [Rgb, Rgb]; iris: Rgb; eyeGroup: number; glow: boolean; scowl: number; beardLen: number }): void {
    const skin = skinFn(body.skin, body.dy);
    const S = body.skin;
    const y = (v: number) => F + v + body.dy;
    const [HD, HL] = opts.hair;
    shell([0, y(3.08), 0.0], [0.17, 0.21, 0.19], skin, undefined, 0.02);
    shell([0, y(2.96), 0.08], [0.13, 0.1, 0.13], skin, undefined, 0.018); // jaw
    for (const sd of [-1, 1]) {
      shell([sd * 0.09, y(3.02), 0.13], [0.06, 0.05, 0.06], skin, undefined, 0.015); // cheekbones
      shell([sd * 0.17, y(3.07), -0.01], [0.025, 0.05, 0.035], (n, p, b) => S[clampBand(b - (n[0] * sd > 0.6 ? 0 : 1))]!, undefined, 0.012); // ears
    }
    // brow ridge (lowered and pinched for a scowl)
    for (const sd of [-1, 1]) line([[sd * 0.02, y(3.15) - opts.scowl * 0.02, 0.185], [sd * 0.07, y(3.16), 0.18], [sd * 0.13, y(3.15), 0.15]], 0.025, 0.02, S[2]!);
    // nose: straight from the brow, the "Greek profile"
    for (let f = 0; f <= 1; f += 0.1) shell([0, y(3.15) - f * 0.11, 0.19 + f * 0.06], [0.026 + f * 0.012, 0.03, 0.03], skin, undefined, 0.012);
    for (const sd of [-1, 1]) {
      shell([sd * 0.025, y(3.035), 0.235], [0.018, 0.015, 0.02], skin, undefined, 0.01);
      dot([sd * 0.02, y(3.025), 0.245], 0.008, S[0]!);
    }
    // eyes, set under the brow
    const ef = splats.length;
    for (const sd of [-1, 1]) {
      const [ex, ey, ez] = [sd * 0.068, y(3.1), 0.17];
      dot([ex, ey, ez], 0.032, S[0]!, { tall: 0.6 });
      dot([ex, ey, ez + 0.008], 0.026, WHITE, { tall: 0.55 });
      dot([ex, ey, ez + 0.016], 0.016, opts.iris);
      dot([ex, ey, ez + 0.022], 0.008, opts.glow ? WHITE : INK);
      line([[ex - 0.03, ey + 0.018, ez + 0.005], [ex, ey + 0.026, ez + 0.012], [ex + 0.03, ey + 0.016, ez]], 0.009, 0.007, S[0]!); // lid
    }
    tagFrom(ef, () => rig(opts.eyeGroup, 1));
    // hair: rows of curls over the scalp, a curled fringe, locks down the nape
    for (let i = 0; i < 260; i++) {
      const u = rng.onSphere();
      const scalp = u[1] > 0.35 || u[2] < -0.15 || (Math.abs(u[0]) > 0.8 && u[1] > 0.1 && u[2] < 0.3);
      if (!scalp || (u[2] > 0.3 && u[1] < 0.6)) continue; // keep the face clear
      const p: Vec3 = [u[0] * 0.185, y(3.1) + u[1] * 0.225, -0.01 + u[2] * 0.205];
      curl(p, normalize([u[0], u[1], u[2]]), 0.03, HD, HL);
    }
    for (let k = 0; k < 9; k++) {
      const x = (k - 4) * 0.035;
      curl([x, y(3.25) - Math.abs(x) * 0.3, 0.17 - Math.abs(x) * 0.25], [0, 0.3, 1], 0.026, HD, HL);
    }
    for (let k = 0; k < 14; k++) {
      const a = rng.range(-1.5, 1.5);
      const top: Vec3 = [Math.sin(a) * 0.19, y(3.02), -0.02 - Math.cos(a) * 0.17];
      const bot: Vec3 = [Math.sin(a) * 0.22, y(2.74), -0.06 - Math.cos(a) * 0.16];
      line(curve([top, lerp3(top, bot, 0.5), bot], 3), 0.03, 0.02, k % 2 ? HD : HL);
    }
    // beard: curly strands from cheeks and chin falling into a point, and a moustache
    const len = opts.beardLen;
    for (let i = 0; i < 230; i++) {
      const a = rng.range(-1.35, 1.35);
      const h = rng.next();
      const root: Vec3 = [Math.sin(a) * 0.15 * (1 - h * 0.2), y(3.02) - h * 0.1 - (1 - Math.cos(a)) * 0.02, 0.05 + Math.cos(a) * 0.15];
      const drop = (0.12 + len * (1 - Math.abs(a) / 1.6)) * rng.range(0.8, 1.1);
      const tip: Vec3 = [root[0] * (0.7 + 0.25 * rng.next()), root[1] - drop, root[2] - 0.01 + rng.range(-0.02, 0.02)];
      const mid: Vec3 = [(root[0] + tip[0]) / 2 + rng.range(-0.03, 0.03), (root[1] + tip[1]) / 2, (root[2] + tip[2]) / 2 + 0.02];
      const pts = curve([root, mid, tip], 2);
      line(pts, 0.026, 0.016, rng.next() < 0.5 ? HL : HD);
      if (rng.next() < 0.5) curl(tip, [0, -0.3, 1], 0.022, HD, HL);
    }
    for (const sd of [-1, 1]) line(curve([[0, y(3.01), 0.24], [sd * 0.05, y(3.0), 0.235], [sd * 0.1, y(2.96), 0.2], [sd * 0.12, y(2.9), 0.17]], 3), 0.024, 0.014, HL);
    dot([0, y(2.97), 0.225], 0.018, S[0]!); // a glimpse of lip
  }

  // ================================================================ ZEUS
  {
    const from = splats.length;
    const body: Body = { skin: palette.body, dy: 0, bare: true };
    const skin = skinFn(body.skin, 0);
    // legs: weight on the back leg, the front one striding toward his brother
    for (const sd of [-1, 1]) {
      const fwd = sd === 1;
      const hip: Vec3 = [sd * 0.17, F + 1.55, 0];
      const knee: Vec3 = [sd * 0.19, F + 0.82, fwd ? 0.24 : -0.12];
      const ankle: Vec3 = [sd * 0.2, F + 0.13, fwd ? 0.4 : -0.3];
      tube([hip, knee], 0.17, 0.11, skin);
      tube([knee, ankle], 0.11, 0.065, skin);
      shell(lerp3(knee, ankle, 0.3), [0.1, 0.17, 0.1], skin, undefined, 0.025);
      shell([knee[0], knee[1] + 0.02, knee[2] + 0.06], [0.08, 0.07, 0.06], skin, undefined, 0.02);
      shell(lerp3(hip, knee, 0.4), [0.15, 0.25, 0.15], skin, undefined, 0.025); // quads
      shell([ankle[0], F + 0.07, ankle[2] + 0.12], [0.085, 0.06, 0.2], skin, undefined, 0.02);
      for (let k = 0; k < 5; k++) shell([ankle[0] + (k - 2) * 0.032 * sd, F + 0.04, ankle[2] + 0.3 - Math.abs(k - 1) * 0.015], [0.02, 0.022, 0.028], skin, undefined, 0.012);
      // sandal: sole and lattice straps up the shin
      box([ankle[0], F + 0.012, ankle[2] + 0.12], [0.1, 0.012, 0.24], 2500, 0.022, (_n, _p, b) => (b > 1 ? EAGLE_L : EAGLE_D));
      for (let k = 0; k < 4; k++) ring([ankle[0], F + 0.12 + k * 0.1, ankle[2] - k * 0.03], [0, 1, 0.15], 0.075 - k * 0.003 + 0.01, 26, 0.014, (a) => (Math.sin(a * 2 + k) > 0 ? EAGLE_L : EAGLE_D));
    }
    torso(body, Z_CHEST);

    // himation: a great mantle wrapped round the hips and thrown over the left (inner-back) shoulder, deep folds
    {
      const cf = splats.length;
      const top = F + 1.86;
      const hem = F + 0.55;
      for (let i = 0; i < 2600; i++) {
        const v = rng.next();
        const yv = top - v * (top - hem) - (v > 0.8 ? 0 : 0);
        const a = rng.range(0, Math.PI * 2);
        const rx = 0.33 + v * 0.22 + 0.04 * Math.sin(a * 3);
        const rz = 0.25 + v * 0.17;
        // the hem rises over the striding front leg
        const hemHere = hem + 0.25 * Math.max(0, Math.cos(a)) * Math.max(0, Math.sin(a) + 0.3);
        if (yv < hemHere) continue;
        const fold = Math.sin(a * 11 + v * 3 + Math.sin(a * 4) * 2);
        const n = normalize([Math.cos(a) * (1 + 0.5 * fold), 0.15, Math.sin(a)]);
        const p: Vec3 = [Math.cos(a) * rx * (1 + 0.04 * fold), yv, Math.sin(a) * rz * (1 + 0.04 * fold)];
        const b = clampBand(shadeBand(n) + (fold < -0.6 ? -1 : 0));
        const c = b > 2 ? ZC_L : b > 0 ? ZC_D : CLOUD_D;
        stroke(p, add3(p, [0.01 * fold, -0.09, 0]), 0.03, c, { face: n, flat: 0.7, rig: rig(Z_CLOTH, v) });
      }
      // gold meander band along the hem
      for (let a = 0; a < Math.PI * 2; a += 0.012) {
        const rx = 0.55 + 0.04 * Math.sin(a * 3);
        const hemHere = hem + 0.25 * Math.max(0, Math.cos(a)) * Math.max(0, Math.sin(a) + 0.3);
        const key = fract(a * 9) < 0.5 ? (fract(a * 18) < 0.3 ? GOLD[3]! : GOLD[1]!) : GOLD[2]!;
        dot([Math.cos(a) * rx, hemHere + 0.04, Math.sin(a) * 0.42], 0.022, key, { rig: rig(Z_CLOTH, 1) });
      }
      // the sweep up across the back and over the inner shoulder, falling down the front in a cascade
      for (let i = 0; i < 1500; i++) {
        const f = rng.next();
        const u = rng.range(-1, 1);
        const path = curve([[0.3, F + 1.8, -0.26], [0.42, F + 2.3, -0.27], [0.5, F + 2.72, -0.05], [0.38, F + 2.55, 0.22], [0.42, F + 1.9, 0.33]], 6);
        const k = Math.min(path.length - 2, Math.floor(f * (path.length - 1)));
        const c = lerp3(path[k]!, path[k + 1]!, f * (path.length - 1) - k);
        const w = 0.16 * (1 - Math.abs(f - 0.5) * 0.6);
        const fold = Math.sin(u * 8 + f * 6);
        const n = normalize([1, 0.3 + fold * 0.3, c[2] < 0 ? -0.6 : 0.6]);
        const p: Vec3 = [c[0] + u * w * 0.3, c[1] + u * w * 0.4, c[2] + u * w * (c[2] < 0 ? -0.3 : 0.2) + fold * 0.012];
        const b = clampBand(shadeBand(n) + (fold < -0.5 ? -1 : 0));
        stroke(p, add3(p, [0, -0.07, 0]), 0.03, b > 2 ? ZC_L : b > 0 ? ZC_D : CLOUD_D, { face: n, flat: 0.7 });
      }
      tagFrom(cf, () => rig(Z_CLOTH, 0.5));
      // a gold clasp in the shape of an eagle at the shoulder
      shell([0.47, F + 2.7, 0.08], [0.06, 0.05, 0.04], gold, undefined, 0.015);
    }

    // inner arm: stretched out toward Hades, open hand commanding
    {
      const sh: Vec3 = [0.5, F + 2.55, 0];
      const wr: Vec3 = [0.98, F + 2.48, 0.72];
      arm(body, sh, wr, [0.3, -1, -0.4], ZC_D);
      openHand(body, wr, normalize(sub3(wr, sh)), [0, 1, 0]);
    }
    // outer arm: raised high and back, gripping the thunderbolt
    {
      const af = splats.length;
      const hand: Vec3 = [-0.72, F + 3.55, -0.32];
      const wr: Vec3 = [hand[0] + 0.01, hand[1] - 0.1, hand[2] + 0.02];
      arm(body, Z_SHOULDER_OUT_L, wr, [-0.4, 0.1, -1], ZC_D);
      fist(body, hand, -1);
      tagFrom(af, (s) => (Math.hypot(s.position[0] - Z_SHOULDER_OUT_L[0], s.position[1] - Z_SHOULDER_OUT_L[1], s.position[2] - Z_SHOULDER_OUT_L[2]) > 0.12 ? rig(Z_ARM, 1) : undefined));
      // the keraunos: a spindle of gold with three zigzag prongs flaring from each end, crackling
      const bf = splats.length;
      const axis = normalize([0.05, 1, -0.2]);
      const side = normalize(cross(axis, [0, 0, 1]));
      const other = cross(axis, side);
      for (let f = -1; f <= 1; f += 0.04) {
        const c = add3(hand, mul3(axis, f * 0.12));
        ring(c, axis, 0.03 + Math.abs(f) * 0.02, 10, 0.016, () => (Math.abs(f) < 0.25 ? GOLD[1]! : GOLD[3]!));
      }
      for (const end of [-1, 1]) {
        const base = add3(hand, mul3(axis, end * 0.13));
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2 + (end > 0 ? 0 : 0.5);
          const spread = add3(mul3(side, Math.cos(a)), mul3(other, Math.sin(a)));
          const pts: Vec3[] = [base];
          for (let j = 1; j <= 5; j++) {
            const zig = j % 2 ? 0.05 : -0.02;
            pts.push(add3(add3(base, mul3(axis, end * j * 0.09)), mul3(spread, (k === 0 ? 0.02 : 0.04) * j * 0.3 + zig)));
          }
          line(pts, 0.03, 0.012, BOLT[2]!, { rig: rig(Z_BOLT, 1) });
          line(pts, 0.06, 0.03, BOLT[1]!, { rig: rig(Z_BOLT, 0.5), opacity: 0.6 });
        }
        // the central prong, longer, ending in a barb of light
        line([base, add3(base, mul3(axis, end * 0.25)), add3(add3(base, mul3(axis, end * 0.4)), mul3(side, 0.03)), add3(base, mul3(axis, end * 0.58))], 0.032, 0.01, BOLT[2]!, { rig: rig(Z_BOLT, 1) });
      }
      dot(hand, 0.34, BOLT[1]!, { opacity: 0.25, rig: rig(Z_BOLT, 0) });
      tagFrom(bf, () => rig(Z_BOLT, 1));
      tagFrom(af, () => rig(Z_ARM, 1));
    }

    const hf = splats.length;
    head(body, { hair: [ZH_D, ZH_L], iris: Z_IRIS, eyeGroup: Z_EYE, glow: false, scowl: 0.4, beardLen: 0.2 });
    // a wreath of golden olive leaves
    for (let k = 0; k < 44; k++) {
      const a = (k / 44) * Math.PI * 2;
      const c: Vec3 = [Math.cos(a) * 0.205, F + 3.22 + 0.02 * Math.sin(a), Math.sin(a) * 0.215 - 0.01];
      const tangent: Vec3 = [Math.sin(a), 0.35, -Math.cos(a)];
      const n = normalize([Math.cos(a), 0.4, Math.sin(a)]);
      for (const s2 of [-1, 1]) {
        const tip = add3(add3(c, mul3(tangent, 0.07)), [0, s2 * 0.035, 0]);
        stroke(c, tip, 0.016, s2 > 0 ? GOLD[3]! : GOLD[2]!, { face: n, flat: 0.85 });
      }
    }
    tagFrom(hf, (s) => rig(Z_HEAD, clamp01((s.position[1] - (F + 2.6)) / 0.32)));
    place(from, ZEUS, (i, p) => (i >= hf ? [add3(Z_NECK_L, mul3(sub3(p, Z_NECK_L), HEAD_SCALE)), HEAD_SCALE] : [p, 1]));
  }

  // ================================================================ HADES, enthroned
  {
    const from = splats.length;
    const body: Body = { skin: palette.belly, dy: SIT, bare: false };
    const skin = skinFn(body.skin, SIT);
    const robe = (n: Vec3, b: number, fold: number): Rgb => {
      const bb = clampBand(b + (fold < -0.55 ? -1 : 0));
      return bb > 2 ? HC_L : bb > 0 ? HC_D : BASALT[1]!;
    };
    // ---- the throne: black basalt and gold, high-backed, skull-capped
    {
      const seatY = F + 0.95;
      box([0, seatY - 0.06, 0.02], [0.6, 0.08, 0.5], 1200, 0.03, basalt);
      // legs: lion-paw feet in gold
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          tube([[sx * 0.52, F, sz * 0.42 + 0.02], [sx * 0.52, seatY - 0.12, sz * 0.42 + 0.02]], 0.07, 0.06, (n, p, b) => (fract(p[1] * 4) < 0.15 ? GOLD[2]! : basalt(n, p, b)));
          shell([sx * 0.52, F + 0.05, sz * 0.42 + 0.06], [0.09, 0.06, 0.11], gold, undefined, 0.02);
        }
      }
      // back: tall slab with a gold meander border, a relief of the bident and pomegranates, and a curved crest
      const backZ = -0.46;
      for (let i = 0; i < 9000; i++) {
        const u = rng.range(-0.6, 0.6);
        const v = rng.range(seatY, F + 3.35);
        const crest = F + 3.15 + 0.2 * Math.cos((u / 0.6) * Math.PI * 0.5);
        if (v > crest) continue;
        const back = rng.next() < 0.35;
        const z = backZ + (back ? -0.08 : 0);
        const n: Vec3 = [0, 0, back ? -1 : 1];
        const border = Math.abs(u) > 0.5 || v > crest - 0.1;
        const key = border && ((Math.abs(u) > 0.5 ? fract(v * 7) : fract(u * 7)) < 0.5) !== (Math.abs(u) > 0.53 || v > crest - 0.06);
        let c: Rgb = basalt(n, [u, v, z], shadeBand(n));
        if (!back) {
          if (border) c = key ? GOLD[3]! : GOLD[1]!;
          else if (Math.abs(u) < 0.012 && v > F + 1.9 && v < F + 2.9) c = GOLD[2]!; // relief: the bident's shaft
          else if (v > F + 2.75 && v < F + 2.95 && (Math.abs(u - 0.09) < 0.012 || Math.abs(u + 0.09) < 0.012 || (Math.abs(v - F - 2.77) < 0.012 && Math.abs(u) < 0.1))) c = GOLD[2]!;
          else for (const sx of [-1, 1]) if (Math.hypot(u - sx * 0.3, v - F - 2.3) < 0.075) c = Math.hypot(u - sx * 0.3, v - F - 2.3) < 0.06 ? POM : GOLD[1]!;
        }
        splats.push({ position: [u, v, z], scale: [0.03, 0.03, 0.015], color: c, opacity: 1 });
      }
      box([0, F + 2.1, backZ - 0.04], [0.6, F + 1.25 - 0.95, 0.04], 300, 0.03, basalt, 0b110000); // slab edges
      // the crest: a gold skull flanked by rams' horns
      shell([0, F + 3.38, backZ + 0.02], [0.11, 0.12, 0.1], (n, _p, b) => (b > 1 ? WHITE : MARBLE[1]!), undefined, 0.018);
      for (const sd of [-1, 1]) dot([sd * 0.04, F + 3.39, backZ + 0.12], 0.03, INK);
      dot([0, F + 3.33, backZ + 0.12], 0.015, INK);
      for (let k = 0; k < 5; k++) dot([(k - 2) * 0.022, F + 3.28, backZ + 0.1], 0.012, WHITE);
      for (const sd of [-1, 1]) {
        const pts: Vec3[] = [];
        for (let a = 0; a < Math.PI * 1.6; a += 0.2) pts.push([sd * (0.16 + 0.14 * Math.sin(a) * (1 - a * 0.12)), F + 3.35 + 0.14 * Math.cos(a) * (1 - a * 0.12), backZ + 0.03]);
        line(pts, 0.05, 0.02, GOLD[2]!);
      }
      // armrests on fluted posts, ending in snarling dog heads
      for (const sx of [-1, 1]) {
        box([sx * 0.62, F + 1.42, -0.02], [0.08, 0.05, 0.46], 1200, 0.03, (n, p, b) => (n[1] > 0 && fract(p[2] * 5) < 0.12 ? GOLD[2]! : basalt(n, p, b)));
        tube([[sx * 0.62, seatY, 0.38], [sx * 0.62, F + 1.38, 0.38]], 0.055, 0.05, (n, p, b) => (Math.sin(Math.atan2(p[2] - 0.38, p[0] - sx * 0.62) * 8) > 0.5 ? BASALT[clampBand(b + 1)]! : basalt(n, p, b)));
        shell([sx * 0.62, F + 1.48, 0.48], [0.075, 0.08, 0.1], gold, undefined, 0.016);
        shell([sx * 0.62, F + 1.45, 0.58], [0.04, 0.04, 0.07], gold, undefined, 0.012);
        for (const ez of [-1, 1]) {
          dot([sx * 0.62 + ez * 0.04, F + 1.53, 0.55], 0.012, POM);
          stroke([sx * 0.62 + ez * 0.04, F + 1.54, 0.46], [sx * 0.62 + ez * 0.05, F + 1.64, 0.44], 0.018, GOLD[1]!);
        }
      }
      // cushion: dark purple with a gold tassel
      shell([0, seatY + 0.04, 0.04], [0.5, 0.05, 0.42], (n, _p, b) => robe(n, b, 0), undefined, 0.025);
    }
    // ---- seated legs
    for (const sd of [-1, 1]) {
      const hip: Vec3 = [sd * 0.18, F + 1.12, -0.02];
      const knee: Vec3 = [sd * (0.2 + (sd === -1 ? 0.02 : 0)), F + 1.14, 0.62];
      const ankle: Vec3 = [sd * 0.22, F + 0.13, sd === 1 ? 0.72 : 0.62];
      tube([hip, knee], 0.17, 0.12, skin);
      tube([knee, ankle], 0.11, 0.065, skin);
      shell(lerp3(knee, ankle, 0.3), [0.1, 0.17, 0.1], skin, undefined, 0.025);
      shell([ankle[0], F + 0.07, ankle[2] + 0.12], [0.085, 0.06, 0.2], skin, undefined, 0.02);
      for (let k = 0; k < 5; k++) shell([ankle[0] + (k - 2) * 0.032 * sd, F + 0.04, ankle[2] + 0.3 - Math.abs(k - 1) * 0.015], [0.02, 0.022, 0.028], skin, undefined, 0.012);
      box([ankle[0], F + 0.012, ankle[2] + 0.12], [0.1, 0.012, 0.24], 2500, 0.022, (_n, _p, b) => (b > 1 ? BASALT[2]! : BASALT[0]!));
      ring([ankle[0], F + 0.16, ankle[2]], [0, 1, 0], 0.08, 28, 0.016, () => GOLD[1]!);
    }
    torso(body, H_CHEST);
    // ---- chiton over the torso, and a heavy mantle across the lap and down over the shins
    {
      const cf = splats.length;
      const y = (v: number) => F + v + SIT;
      for (let i = 0; i < 4200; i++) {
        const u = rng.onSphere();
        const v = rng.next();
        const yy = y(1.62) + v * 1.1;
        if (yy > y(2.7) - Math.max(0, u[2]) * 0.18) continue; // a deep V at the neck
        const a = Math.atan2(u[2], u[0]);
        const w = 0.34 + 0.12 * Math.sin(Math.PI * v) + (v > 0.8 ? 0.1 : 0);
        const rz = 0.24 + 0.06 * Math.sin(Math.PI * v);
        const fold = Math.sin(a * 9 + v * 4);
        const n = normalize([Math.cos(a), 0.1, Math.sin(a)]);
        const p: Vec3 = [Math.cos(a) * w * (1 + 0.03 * fold), yy, Math.sin(a) * rz * (1 + 0.04 * fold)];
        stroke(p, add3(p, [0, -0.08, 0]), 0.03, robe(n, shadeBand(n), fold), { face: n, flat: 0.7 });
      }
      // gold meander along the neckline
      for (const sd of [-1, 1]) {
        for (let f = 0; f <= 1; f += 0.02) dot([sd * (0.05 + f * 0.3), y(2.38) + f * 0.3, 0.26 - f * 0.1], 0.02, fract(f * 12) < 0.5 ? GOLD[3]! : GOLD[1]!);
      }
      // mantle over the lap: sagging between the knees, falling in long folds to the ankles
      for (let i = 0; i < 4600; i++) {
        const u = rng.range(-0.5, 0.5);
        const v = rng.next();
        const sag = 0.06 * Math.cos((u / 0.5) * Math.PI) ** 2;
        let p: Vec3;
        let n: Vec3;
        if (v < 0.45) {
          const f = v / 0.45;
          p = [u, F + 1.3 - sag * f + 0.02, -0.05 + f * 0.75];
          n = [0, 1, 0.1];
        } else {
          const f = (v - 0.45) / 0.55;
          p = [u * (1 + f * 0.15), F + 1.28 - f * 1.05, 0.72 + f * 0.04 + 0.02 * Math.sin(u * 30)];
          n = [0, 0, 1];
        }
        const fold = Math.sin(u * 24 + Math.sin(v * 9) * 1.5);
        const nn = normalize([n[0] + fold * 0.5, n[1], n[2]]);
        stroke(p, add3(p, v < 0.45 ? [0, 0, 0.08] : [0, -0.08, 0]), 0.032, robe(nn, shadeBand(nn), fold), { face: nn, flat: 0.75 });
      }
      for (let u = -0.57; u <= 0.57; u += 0.015) dot([u, F + 0.24, 0.78 + 0.02 * Math.sin(u * 30)], 0.022, fract(u * 8) < 0.5 ? GOLD[3]! : GOLD[1]!);
      // cloak over the shoulders, down the back
      for (let i = 0; i < 2600; i++) {
        const a = rng.range(-Math.PI * 0.05, Math.PI * 1.05);
        const v = rng.next();
        const p: Vec3 = [Math.cos(a) * (0.55 + v * 0.1), y(2.66) - v * 1.4 + 0.12 * Math.sin(a) * (1 - v), -Math.sin(a) * (0.3 + v * 0.05) - 0.02];
        const fold = Math.sin(a * 10 + v * 5);
        const n = normalize([Math.cos(a), 0.3, -Math.sin(a)]);
        stroke(p, add3(p, [0, -0.09, 0]), 0.03, robe(n, shadeBand(n), fold), { face: n, flat: 0.75 });
      }
      for (const sd of [-1, 1]) shell([sd * 0.42, y(2.7), 0.1], [0.06, 0.06, 0.04], gold, undefined, 0.015); // brooches
      tagFrom(cf, (s) => (s.position[1] > y(2.0) ? rig(H_CHEST, 1) : undefined));
    }
    // ---- arms: the outer grips the bident, the inner rests on the armrest holding a split pomegranate
    {
      const y = (v: number) => F + v + SIT;
      const handB: Vec3 = [0.66, y(2.1), 0.42];
      arm(body, [0.5, y(2.55), 0], [handB[0] - 0.01, handB[1] + 0.1, handB[2] - 0.06], [0.5, -1, -0.4], GOLD[1]!);
      fist(body, handB, 1);
      // bident: iron shaft banded in gold, two barbed prongs
      const [bx, bz] = [handB[0], handB[2] + 0.02];
      for (let yy = F + 0.02; yy < F + 3.55; yy += 0.05) {
        const band = fract(yy * 2) < 0.06;
        stroke([bx, yy, bz], [bx, yy + 0.05, bz], 0.026, band ? GOLD[3]! : yy > F + 3.3 ? GOLD[1]! : BASALT[2]!);
      }
      line([[bx - 0.17, F + 3.55, bz], [bx, F + 3.5, bz], [bx + 0.17, F + 3.55, bz]], 0.032, 0.032, GOLD[2]!);
      for (const sd of [-1, 1]) {
        line([[bx + sd * 0.17, F + 3.55, bz], [bx + sd * 0.17, F + 3.95, bz], [bx + sd * 0.16, F + 4.12, bz]], 0.03, 0.012, BASALT[3]!);
        line([[bx + sd * 0.17, F + 3.98, bz], [bx + sd * 0.1, F + 3.88, bz]], 0.018, 0.01, BASALT[3]!); // barb
      }
      dot([bx, F + 3.5, bz + 0.03], 0.04, POM); // a garnet at the fork
      const handP: Vec3 = [-0.64, y(1.92) - 0.01, 0.42];
      arm(body, [-0.5, y(2.55), 0], [handP[0], handP[1] + 0.02, handP[2] - 0.1], [-0.4, -1, -0.6], GOLD[1]!);
      shell(handP, [0.07, 0.05, 0.08], skin, undefined, 0.02);
      // pomegranate, split to show its seeds
      const pc: Vec3 = [handP[0], handP[1] + 0.1, handP[2] + 0.04];
      shell(pc, [0.08, 0.075, 0.08], (n, _p, b) => (n[2] > 0.55 ? (rng.next() < 0.55 ? POM : WHITE) : b > 2 ? POM : b > 0 ? FIRE[0]! : BASALT[1]!), undefined, 0.015);
      for (let k = 0; k < 5; k++) stroke([pc[0], pc[1] + 0.07, pc[2]], [pc[0] + Math.cos(k * 1.26) * 0.03, pc[1] + 0.11, pc[2] + Math.sin(k * 1.26) * 0.03], 0.012, FIRE[0]!);
    }
    const hf = splats.length;
    const body2: Body = { skin: palette.belly, dy: SIT, bare: false };
    head(body2, { hair: [HH_D, HH_L], iris: H_IRIS, eyeGroup: H_EYE, glow: true, scowl: 1, beardLen: 0.22 });
    // crown of black iron spikes on a gold band
    {
      const y = F + 3.22 + SIT;
      for (let a = 0; a < Math.PI * 2; a += 0.04) dot([Math.cos(a) * 0.205, y, Math.sin(a) * 0.215], 0.022, fract(a * 4) < 0.15 ? POM : GOLD[2]!);
      for (let k = 0; k < 11; k++) {
        const a = -Math.PI / 2 + ((k - 5) / 5) * Math.PI * 0.85 + Math.PI;
        const base: Vec3 = [Math.cos(a) * 0.205, y + 0.02, -Math.sin(a) * 0.215];
        const h = 0.16 + (k === 5 ? 0.1 : 0) + (k % 2 ? 0 : 0.04);
        line([base, [base[0] * 1.08, y + h * 0.6, base[2] * 1.08], [base[0] * 1.15, y + h, base[2] * 1.15]], 0.026, 0.008, k % 2 ? BASALT[2]! : BASALT[3]!);
      }
    }
    tagFrom(hf, (s) => rig(H_HEAD, clamp01((s.position[1] - (F + 2.6 + SIT)) / 0.32)));
    place(from, HADES, (i, p) => (i >= hf ? [add3(H_NECK_L, mul3(sub3(p, H_NECK_L), HEAD_SCALE)), HEAD_SCALE] : [p, 1]));
    // his eyes burn
    for (const sd of [-1, 1]) {
      const e = toWorld(HADES, add3(H_NECK_L, mul3(sub3([sd * 0.068, F + 3.1 + SIT, 0.2], H_NECK_L), HEAD_SCALE)));
      splats.push({ position: e, scale: [0.05, 0.035, 0.03], color: H_IRIS, opacity: 0.45, rig: rig(H_GLOW, 1) });
    }
  }

  // ================================================================ CERBERUS, three heads, a serpent for a tail
  {
    const from = splats.length;
    const furC: ColorFn = (n, p, b) => {
      const scar = Math.sin(p[0] * 17 + p[2] * 9) * Math.sin(p[1] * 13) > 0.85;
      return FUR[clampBand(b + (scar ? 1 : 0) - (n[1] < -0.4 ? 1 : 0))]!;
    };
    const chestRig = (p: Vec3) => (p[1] > F + 0.8 ? rig(C_CHEST, 1) : undefined);
    // sitting: haunches, a deep chest, a ruff where the three necks meet
    pelt([0, F + 0.52, -0.38], [0.46, 0.46, 0.5], 900, 0.11, [0, -1, -0.6], furC);
    for (const sd of [-1, 1]) pelt([sd * 0.36, F + 0.42, -0.18], [0.2, 0.36, 0.42], 900, 0.1, [0, -1, 0.3], furC);
    pelt([0, F + 1.05, 0.0], [0.38, 0.55, 0.38], 900, 0.11, [0, -1, -0.2], furC, undefined, chestRig);
    pelt([0, F + 1.42, 0.12], [0.5, 0.26, 0.36], 1000, 0.15, [0, -1, 0.3], furC, undefined, chestRig);
    // ribs showing through the coat
    for (const sd of [-1, 1]) for (let k = 0; k < 5; k++) line(curve([[sd * 0.3, F + 1.3 - k * 0.1, 0.05], [sd * 0.38, F + 1.15 - k * 0.1, -0.05], [sd * 0.33, F + 1.0 - k * 0.1, -0.18]], 2), 0.018, 0.012, FUR[3]!);
    // front legs, thick, with talon-like claws
    for (const sd of [-1, 1]) {
      const pts: Vec3[] = [[sd * 0.22, F + 1.0, 0.25], [sd * 0.23, F + 0.5, 0.4], [sd * 0.22, F + 0.1, 0.45]];
      pelt(lerp3(pts[0]!, pts[1]!, 0.5), [0.13, 0.3, 0.13], 1200, 0.07, [0, -1, 0], furC);
      pelt(lerp3(pts[1]!, pts[2]!, 0.5), [0.09, 0.22, 0.09], 1400, 0.06, [0, -1, 0], furC);
      pelt([pts[2]![0], F + 0.07, pts[2]![2] + 0.08], [0.12, 0.07, 0.15], 1600, 0.05, [0, 0, 1], furC);
      for (let k = 0; k < 4; k++) {
        const x = pts[2]![0] + (k - 1.5) * 0.05;
        line(curve([[x, F + 0.08, 0.6], [x, F + 0.05, 0.67], [x, F + 0.0, 0.7]], 2), 0.018, 0.006, MARBLE[1]!);
      }
      // hind paws tucked forward
      pelt([sd * 0.42, F + 0.07, 0.12], [0.12, 0.07, 0.2], 1200, 0.06, [0, 0, 1], furC);
    }
    // three necks, each with a spiked collar, and three heads
    for (let k = 0; k < 3; k++) {
      const hd = C_HEADS[k]!;
      const base: Vec3 = [C_NECK_ROOT_L[0] + (k - 1) * 0.22, C_NECK_ROOT_L[1], C_NECK_ROOT_L[2]];
      const nf = splats.length;
      for (let f = 0; f <= 1; f += 0.12) pelt(lerp3(base, hd.at, f), [0.15, 0.15, 0.15], 1200, 0.1, normalize(sub3(base, hd.at)), furC);
      const dir = normalize(sub3(hd.at, base));
      const cc = lerp3(base, hd.at, 0.55);
      ring(cc, dir, 0.16, 40, 0.024, (a) => (Math.floor(a * 6) % 2 ? GOLD[1]! : BASALT[2]!));
      for (let j = 0; j < 9; j++) {
        const a = (j / 9) * Math.PI * 2;
        const u = normalize(cross(dir, [0, 1, 0]));
        const v = cross(dir, u);
        const out = add3(mul3(u, Math.cos(a)), mul3(v, Math.sin(a)));
        stroke(add3(cc, mul3(out, 0.15)), add3(cc, mul3(out, 0.27)), 0.02, GOLD[3]!);
      }
      tagFrom(nf, (s) => rig(C_HEAD + k, clamp01(Math.hypot(s.position[0] - base[0], s.position[1] - base[1], s.position[2] - base[2]) / Math.hypot(...sub3(hd.at, base))) * 0.8));
    }
    for (let k = 0; k < 3; k++) {
      const hd = C_HEADS[k]!;
      const hfrom = splats.length;
      // sculpted facing +z about the head centre, then turned to its own heading
      const c: Vec3 = [0, 0, 0];
      pelt(c, [0.2, 0.18, 0.22], 1600, 0.06, [0, -0.3, -1], furC);
      for (let f = 0; f <= 1; f += 0.1) shell([0, 0.02 - f * 0.06, 0.18 + f * 0.24], [0.11 - f * 0.04, 0.085 - f * 0.03, 0.08], furC, undefined, 0.016); // muzzle
      shell([0, -0.02, 0.43], [0.045, 0.04, 0.035], (n) => (shadeBand(n) > 2 ? FUR[3]! : INK), undefined, 0.012); // nose
      for (const sd of [-1, 1]) {
        shell([sd * 0.08, 0.08, 0.16], [0.06, 0.04, 0.05], furC, undefined, 0.015); // brow
        // ears: pointed, pinned back in rage
        line([[sd * 0.12, 0.14, -0.04], [sd * 0.17, 0.25, -0.12], [sd * 0.18, 0.32, -0.2]], 0.06, 0.012, FUR[2]!);
        line([[sd * 0.12, 0.14, -0.03], [sd * 0.16, 0.24, -0.1]], 0.03, 0.01, POM);
        // upper fangs and lip line
        for (let j = 0; j < 4; j++) {
          const z = 0.39 - j * 0.06;
          stroke([sd * (0.04 + j * 0.012), -0.05, z], [sd * (0.04 + j * 0.012), j === 0 ? -0.12 : -0.09, z], j === 0 ? 0.016 : 0.011, WHITE);
        }
        line([[sd * 0.035, -0.045, 0.42], [sd * 0.08, -0.05, 0.28], [sd * 0.11, -0.03, 0.16]], 0.016, 0.012, INK);
      }
      // eyes: red, glowing, set deep
      for (const sd of [-1, 1]) {
        dot([sd * 0.085, 0.05, 0.2], 0.03, INK);
        dot([sd * 0.088, 0.05, 0.215], 0.022, POM);
        dot([sd * 0.09, 0.055, 0.225], 0.01, FIRE[2]!);
      }
      // lower jaw, hinged, with tongue and fangs: snaps on its own rhythm
      const jf = splats.length;
      for (let f = 0; f <= 1; f += 0.12) shell([0, -0.1 - f * 0.02, 0.15 + f * 0.22], [0.08 - f * 0.03, 0.035, 0.06], furC, undefined, 0.014);
      for (let f = 0; f <= 1; f += 0.1) dot([0, -0.07 - f * 0.03, 0.16 + f * 0.2], 0.035 - f * 0.01, f > 0.6 ? POM : FIRE[0]!, { tall: 0.4 }); // tongue
      for (const sd of [-1, 1]) for (let j = 0; j < 3; j++) stroke([sd * (0.04 + j * 0.012), -0.09, 0.35 - j * 0.07], [sd * (0.04 + j * 0.012), j === 0 ? -0.02 : -0.05, 0.35 - j * 0.07], j === 0 ? 0.014 : 0.01, WHITE);
      for (let i = jf; i < splats.length; i++) splats[i] = { ...splats[i]!, rig: rig(C_JAW + k, 1) };
      // drool of hellfire
      for (let j = 0; j < 5; j++) dot([rng.range(-0.05, 0.05), -0.15 - j * 0.03, 0.34 - rng.range(0, 0.08)], 0.012, FIRE[1]!, { opacity: 0.8, rig: rig(C_JAW + k, 1) });
      // into the body frame: pitch, then yaw, then out to the neck tip
      const qh = quatMul(quatAxis([0, 1, 0], hd.yaw), quatAxis([1, 0, 0], hd.pitch));
      const m = quatMatrix(qh);
      for (let i = hfrom; i < splats.length; i++) {
        const s = splats[i]!;
        const p = s.position;
        const r: Vec3 = [m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2], m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2], m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2]];
        splats[i] = { ...s, position: add3(hd.at, r), ...(s.rotation ? { rotation: quatMul(qh, s.rotation) } : {}), ...(s.rig ? {} : { rig: rig(C_HEAD + k, 1) }) };
      }
    }
    // the serpent tail: scaled coils rising behind, ending in a hissing head
    {
      const tf = splats.length;
      const path = curve([C_TAIL_ROOT_L, [0.25, F + 0.35, -1.05], [0.5, F + 0.7, -1.0], [0.45, F + 1.15, -0.8], [0.3, F + 1.45, -0.95], [0.38, F + 1.7, -0.85]], 10);
      for (let i = 0; i < path.length - 1; i++) {
        const s = i / (path.length - 1);
        const c = path[i]!;
        const d = normalize(sub3(path[i + 1]!, c));
        const r = 0.11 - s * 0.05;
        const u = normalize(cross(d, [0, 1, 0]));
        const v = cross(d, u);
        for (let j = 0; j < 14; j++) {
          const a = (j / 14) * Math.PI * 2 + i * 0.5;
          const n = add3(mul3(u, Math.cos(a)), mul3(v, Math.sin(a)));
          const b = shadeBand(n);
          const belly = n[1] < -0.5;
          const p = add3(c, mul3(n, r));
          stroke(p, add3(p, mul3(d, 0.05)), 0.03, belly ? GOLD[clampBand(b - 1)]! : i % 6 < 1 ? FIRE[1]! : FUR[clampBand(b + ((i + j) % 2))]!, { face: n, flat: 0.7, rig: rig(C_TAIL, s) });
        }
      }
      const tip = path[path.length - 1]!;
      const hd = normalize(sub3(tip, path[path.length - 3]!));
      const head = add3(tip, mul3(hd, 0.06));
      shell(head, [0.08, 0.06, 0.08], (_n, _p, b) => FUR[clampBand(b + 1)]!, undefined, 0.015);
      for (const sd of [-1, 1]) dot(add3(head, [sd * 0.05, 0.03, 0.02]), 0.015, FIRE[2]!);
      line([add3(head, mul3(hd, 0.08)), add3(head, add3(mul3(hd, 0.18), [0.02, 0, 0])), add3(head, add3(mul3(hd, 0.22), [0.04, 0.02, 0])), add3(head, add3(mul3(hd, 0.22), [0.0, -0.03, 0]))], 0.012, 0.006, POM); // forked tongue
      tagFrom(tf, () => rig(C_TAIL, 1));
    }
    place(from, CERB);
  }

  // ================================================================ the floating island: marble and basalt, split by a glowing seam
  setDensity(200);
  {
    const seam = (z: number) => 0.18 * Math.sin(z * 2.3) + 0.08 * Math.sin(z * 7.1 + 1);
    // top surface
    for (let x = -ISLAND_R; x <= ISLAND_R; x += 0.06) {
      for (let z = -ISLAND_R; z <= ISLAND_R; z += 0.06) {
        const px = x + rng.range(-0.02, 0.02);
        const pz = z + rng.range(-0.02, 0.02);
        const r = Math.hypot(px, pz);
        const edge = ISLAND_R + 0.12 * Math.sin(Math.atan2(pz, px) * 9);
        if (r > edge) continue;
        const sx = px - seam(pz);
        if (Math.abs(sx) < 0.05) {
          dot([px, F - 0.02, pz], 0.05, rng.next() < 0.5 ? BOLT[2]! : FIRE[2]!, { tall: 0.35, rig: rig(CRACK, rng.next()) });
          continue;
        }
        let c: Rgb;
        if (sx < 0) {
          // marble: big slabs, and a Greek-key meander ring round the rim
          const rim = r > edge - 0.55 && r < edge - 0.15;
          if (rim) {
            const along = Math.atan2(pz, px) * edge;
            const rr = (r - (edge - 0.55)) / 0.4;
            const cell = fract(along / 0.4);
            const key = rr < 0.12 || rr > 0.88 || (cell < 0.12 && rr < 0.75) || (cell > 0.12 && cell < 0.75 && rr > 0.63 && rr < 0.75) || (cell > 0.63 && cell < 0.75 && rr > 0.38) || (cell > 0.38 && cell < 0.75 && rr > 0.38 && rr < 0.5);
            c = key ? ZC_D : MARBLE[3]!;
          } else {
            const joint = fract((px + 10) / 0.9 + (Math.floor((pz + 10) / 0.9) % 2) * 0.5) < 0.03 || fract((pz + 10) / 0.9) < 0.03;
            c = joint ? MARBLE[1]! : marble([0, 1, 0], [px, F, pz], 3);
          }
        } else {
          // basalt: hexagonal columns seen end-on, hot seams between
          const q = (2 / 3) * px / 0.42;
          const rr = (-1 / 3) * px / 0.42 + (Math.sqrt(3) / 3) * pz / 0.42;
          const [qi, ri] = [Math.round(q), Math.round(rr)];
          const d = Math.max(Math.abs(q - qi), Math.abs(rr - ri), Math.abs(q + rr - qi - ri));
          const crack = d > 0.44;
          const nearSeam = sx < 0.5 && rng.next() < 0.5 - sx;
          const tone = hash2(qi, ri) > 0.5 ? 2 : 1;
          if (crack && hash2(qi * 3, ri) > 0.55) {
            dot([px, F - 0.01, pz], 0.045, FIRE[hash2(qi, ri * 5) > 0.5 ? 1 : 0]!, { tall: 0.35, rig: rig(CRACK, hash2(qi, ri)) });
            continue;
          }
          c = crack ? BASALT[0]! : nearSeam ? BASALT[3]! : BASALT[tone]!;
        }
        dot([px, F, pz], 0.045, c, { tall: 0.35 });
      }
    }
    // the underside: an inverted crag, marble cliffs on one side, black rock and dripping fire on the other
    for (let i = 0; i < 26000; i++) {
      const a = rng.range(0, Math.PI * 2);
      const v = rng.next() ** 0.8;
      const depth = 2.8 + 0.6 * Math.sin(a * 3 + 1);
      const rr = (ISLAND_R + 0.12 * Math.sin(a * 9)) * (1 - v) ** 0.7 * (1 + 0.08 * Math.sin(a * 13 + v * 9));
      const y = F - v * depth - (v < 0.04 ? 0 : 0.05);
      const p: Vec3 = [Math.cos(a) * rr, y, Math.sin(a) * rr];
      const n = normalize([Math.cos(a), -0.6 * v - 0.1, Math.sin(a)]);
      const b = shadeBand(n);
      const strata = fract(y * 3 + Math.sin(a * 5) * 0.3) < 0.14;
      const marbleSide = p[0] - seam(p[2]) < 0;
      let c = marbleSide ? (strata ? MARBLE[0]! : MARBLE[clampBand(b)]!) : strata ? BASALT[0]! : BASALT[clampBand(b + 1)]!;
      if (!marbleSide && Math.sin(a * 17 + y * 4) > 0.94) c = FIRE[1]!;
      if (v < 0.05) c = marbleSide ? MARBLE[clampBand(b + 1)]! : BASALT[3]!;
      dot(p, 0.06, c);
    }
    // fire dripping from the underworld half, and the Styx pouring off the edge
    for (let k = 0; k < 60; k++) {
      const a = rng.range(-1.2, 1.2);
      const rr = rng.range(1.2, 3.6);
      splats.push({ position: [Math.cos(a) * rr, F - 0.4, Math.sin(a) * rr], scale: [0.035, 0.06, 0.035], color: k % 3 ? FIRE[1]! : FIRE[2]!, opacity: 1, rig: rig(DRIP, rng.next()) });
    }
    // a skirt of clouds wrapping the Olympian half, drifting
    for (let k = 0; k < 55; k++) {
      const a = rng.range(Math.PI * 0.5, Math.PI * 1.5);
      const v = rng.next();
      const rr = (ISLAND_R + 0.3) * (1 - v * 0.6) + rng.range(-0.2, 0.3);
      const c: Vec3 = [Math.cos(a) * rr, F - 0.5 - v * 2.0, Math.sin(a) * rr];
      const size = rng.range(0.2, 0.42);
      const ph = rng.next();
      for (let j = 0; j < 40; j++) {
        const u = rng.onSphere();
        const p: Vec3 = [c[0] + u[0] * size * 1.6, c[1] + u[1] * size * 0.7, c[2] + u[2] * size];
        splats.push({ position: p, scale: [size * 0.45, size * 0.35, size * 0.45], color: u[1] > -0.1 ? CLOUD_L : CLOUD_D, opacity: 0.95, rig: rig(CLOUD, ph) });
      }
    }
  }

  // ================================================================ Olympus: a ruined Doric colonnade, the eagle, the storm
  setDensity(260);
  {
    const fluted = (cx: number, cz: number, h: number, r: number, broken: boolean) => {
      const count = Math.round(h * r * 3800);
      for (let i = 0; i < count; i++) {
        const y = F + 0.3 + rng.next() * h;
        const a = rng.range(0, Math.PI * 2);
        const entasis = r * (1 - 0.12 * ((y - F) / 5)) * (1 + 0.03 * Math.sin(((y - F) / h) * Math.PI));
        const flute = Math.cos(a * 20);
        const n = normalize([Math.cos(a) + Math.sin(a * 20) * 0.35, 0, Math.sin(a) - Math.cos(a * 20) * 0.35]);
        const top = broken ? F + 0.3 + h - 0.12 * Math.sin(a * 3) - 0.08 * Math.sin(a * 7) : F + 0.3 + h;
        if (y > top) continue;
        const b = clampBand(shadeBand(n) + (flute < -0.6 ? -1 : 0));
        dot([cx + Math.cos(a) * entasis * (1 - 0.04 * (flute < 0 ? 1 : 0)), y, cz + Math.sin(a) * entasis], 0.03, marble(n, [cx, y, cz], b), { tall: 1.4 });
      }
      // stylobate drums
      box([cx, F + 0.15, cz], [r * 1.35, 0.15, r * 1.35], 700, 0.03, marble);
      if (broken) {
        // a jagged break, with a fallen drum beside it
        for (let i = 0; i < 700; i++) {
          const a = rng.range(0, Math.PI * 2);
          const rr = Math.sqrt(rng.next()) * r * 0.92;
          dot([cx + Math.cos(a) * rr, F + 0.3 + h - 0.12 * Math.sin(a * 3) * (rr / r) - 0.08 * Math.sin(a * 7) * (rr / r), cz + Math.sin(a) * rr], 0.03, MARBLE[rng.next() < 0.3 ? 1 : 2]!);
        }
      } else {
        // echinus and abacus
        shell([cx, F + 0.3 + h + 0.08, cz], [r * 1.25, 0.12, r * 1.25], marble, undefined, 0.03);
        box([cx, F + 0.3 + h + 0.26, cz], [r * 1.4, 0.08, r * 1.4], 900, 0.03, marble);
      }
    };
    const CZ = -2.6;
    fluted(-4.15, CZ + 0.4, 4.6, 0.36, false);
    fluted(-2.85, CZ, 4.6, 0.36, false);
    fluted(-0.3, CZ - 0.5, 2.6, 0.36, true);
    // fallen drums in the grass of the marble
    shell([-1.45, F + 0.28, CZ + 0.85], [0.33, 0.28, 0.33], marble, undefined, 0.03);
    // architrave + frieze of triglyphs + a broken pediment over the two standing columns
    {
      const top = F + 0.3 + 4.6 + 0.34;
      const [x0, x1] = [-4.8, -2.3];
      const cx = (x0 + x1) / 2;
      const hx = (x1 - x0) / 2;
      box([cx, top + 0.2, CZ + 0.2], [hx, 0.2, 0.5], 700, 0.03, marble);
      box([cx, top + 0.6, CZ + 0.2], [hx, 0.2, 0.5], 700, 0.03, (n, p, b) => (n[2] > 0 && fract((p[0] + 10) / 0.42) < 0.4 ? (fract((p[0] + 10) / 0.14) < 0.33 ? MARBLE[0]! : MARBLE[1]!) : n[2] > 0 ? ZC_D : marble(n, p, b)));
      box([cx, top + 0.84, CZ + 0.22], [hx + 0.1, 0.05, 0.54], 700, 0.03, marble);
      // raking cornice: a triangle that breaks off halfway
      for (let i = 0; i < 3800; i++) {
        const u = rng.range(x0, x1 - 0.5);
        const h = 0.9 * (1 - Math.abs(u - cx) / hx);
        const v = rng.next() * h;
        const broken = u > cx + 0.25 && v > 0.3 + 0.4 * Math.sin(u * 9) * 0.3;
        if (broken) continue;
        const tymp = v < h - 0.08;
        dot([u, top + 0.89 + v, CZ + 0.2 + (tymp ? 0.35 : 0.5)], 0.03, tymp ? (Math.abs(u - cx) < 0.3 && v < 0.5 && Math.hypot(u - cx, v - 0.25) < 0.22 ? GOLD[2]! : ZC_D) : marble([0, 0, 1], [u, v, 0], 3));
      }
    }
    // Zeus's eagle, perched on the broken column, wings half open
    {
      const perch: Vec3 = [-0.3, F + 0.3 + 2.6, CZ - 0.5];
      const feather: ColorFn = (_n, p, b) => (Math.sin(p[1] * 60) > 0.6 ? EAGLE_D : b > 1 ? EAGLE_L : EAGLE_D);
      const body: Vec3 = [perch[0], perch[1] + 0.42, perch[2] + 0.05];
      pelt(body, [0.2, 0.32, 0.2], 1500, 0.08, [0, -1, -0.3], feather);
      for (const sd of [-1, 1]) {
        // talons gripping the break
        for (let k = 0; k < 3; k++) line(curve([[perch[0] + sd * 0.08 + (k - 1) * 0.03, perch[1] + 0.12, perch[2] + 0.1], [perch[0] + sd * 0.08 + (k - 1) * 0.04, perch[1] + 0.04, perch[2] + 0.2], [perch[0] + sd * 0.08 + (k - 1) * 0.04, perch[1] - 0.03, perch[2] + 0.22]], 2), 0.02, 0.008, GOLD[2]!);
        tube([[perch[0] + sd * 0.08, perch[1] + 0.25, perch[2] + 0.05], [perch[0] + sd * 0.08, perch[1] + 0.1, perch[2] + 0.1]], 0.04, 0.03, (_n, _p, b) => GOLD[clampBand(b)]!);
      }
      // tail fanning down
      for (let k = 0; k < 12; k++) {
        const a = ((k - 5.5) / 5.5) * 0.4;
        line([[body[0], body[1] - 0.2, body[2] - 0.15], [body[0] + Math.sin(a) * 0.15, body[1] - 0.45, body[2] - 0.25], [body[0] + Math.sin(a) * 0.22, body[1] - 0.62, body[2] - 0.28]], 0.035, 0.03, k % 2 ? EAGLE_D : EAGLE_L);
      }
      // wings: each a fan of long primaries, on a shoulder pivot so they can flare
      for (const sd of [-1, 1]) {
        const wf = splats.length;
        const sh: Vec3 = [body[0] + sd * 0.17, body[1] + 0.15, body[2] - 0.02];
        for (let k = 0; k < 14; k++) {
          const f = k / 13;
          const root = add3(sh, [sd * f * 0.3, -f * 0.05, -f * 0.1]);
          const tip = add3(root, [sd * (0.25 + f * 0.3), -0.35 - f * 0.25, -0.15]);
          line(curve([root, lerp3(root, tip, 0.5), tip], 2), 0.045, 0.025, f > 0.6 ? EAGLE_D : k % 2 ? EAGLE_L : EAGLE_D);
        }
        pelt(add3(sh, [sd * 0.12, -0.08, 0]), [0.15, 0.1, 0.08], 1800, 0.05, [sd, -0.5, 0], feather);
        tagFrom(wf, (s) => rig(sd < 0 ? EAGLE_WING_L : EAGLE_WING_R, clamp01(Math.abs(s.position[0] - sh[0]) / 0.5)));
      }
      // head: golden nape, hooked gold beak, fierce eye
      const hf = splats.length;
      const hc: Vec3 = [body[0], body[1] + 0.38, body[2] + 0.06];
      pelt(hc, [0.12, 0.12, 0.13], 2600, 0.045, [0, -0.3, -1], (_n, p, b) => (p[1] < hc[1] - 0.04 ? EAGLE_L : b > 1 ? GOLD[2]! : EAGLE_L));
      line(curve([[hc[0], hc[1] + 0.02, hc[2] + 0.11], [hc[0], hc[1] + 0.02, hc[2] + 0.2], [hc[0], hc[1] - 0.03, hc[2] + 0.25], [hc[0], hc[1] - 0.08, hc[2] + 0.23]], 2), 0.045, 0.012, GOLD[2]!);
      for (const sd of [-1, 1]) {
        dot([hc[0] + sd * 0.085, hc[1] + 0.03, hc[2] + 0.07], 0.024, GOLD[3]!);
        dot([hc[0] + sd * 0.09, hc[1] + 0.03, hc[2] + 0.08], 0.012, INK);
        stroke([hc[0] + sd * 0.05, hc[1] + 0.07, hc[2] + 0.1], [hc[0] + sd * 0.11, hc[1] + 0.06, hc[2] + 0.04], 0.015, EAGLE_D); // brow
      }
      tagFrom(hf, () => rig(EAGLE_HEAD, 1));
    }
    // the storm cloud overhead, lit from within
    // the storm cloud overhead: billows heaped on a dark, flat underside, lit from within
    for (let i = 0; i < 3000; i++) {
      const k = i % 16;
      const a = (k / 16) * Math.PI * 2 + hash2(k, 1);
      const rr = k < 5 ? 0.3 : 1.0 + hash2(k, 2) * 0.8;
      const pc: Vec3 = [STORM[0] + Math.cos(a) * rr * 1.2, STORM[1] + (k < 5 ? 0.35 : 0.05) + hash2(k, 3) * 0.2, STORM[2] + Math.sin(a) * rr * 0.6];
      const pr = 0.5 + hash2(k, 4) * 0.35;
      const u = rng.onSphere();
      const uy = pc[1] + u[1] * pr < STORM[1] - 0.25 ? u[1] * 0.3 : u[1]; // flat base
      const p: Vec3 = [pc[0] + u[0] * pr, pc[1] + uy * pr * 0.75, pc[2] + u[2] * pr];
      const b = shadeBand(u);
      splats.push({ position: p, scale: [0.16, 0.1, 0.16], color: b > 2 ? CLOUD_L : b > 0 ? CLOUD_D : BASALT[3]!, opacity: 0.9, rig: rig(STORM_CLOUD, rng.next()) });
    }
    // lightning: a zigzag between the thunderbolt and the storm, placed fresh by the pose at each strike
    for (let i = 0; i < 160; i++) {
      const f = i / 159;
      splats.push({ position: STORM, scale: [0.05, 0.05, 0.05], color: BOLT[2]!, opacity: 1, rig: rig(LIGHTNING, f) });
      splats.push({ position: STORM, scale: [0.13, 0.13, 0.13], color: BOLT[1]!, opacity: 0.5, rig: rig(LIGHTNING, f + 1) });
      if (i % 3 === 0) splats.push({ position: STORM, scale: [0.035, 0.035, 0.035], color: BOLT[2]!, opacity: 1, rig: rig(LIGHTNING, f + 2) }); // a branch
    }
  }

  // ================================================================ the underworld: basalt spires, asphodel, the Styx and its ferryman
  {
    // jagged spires behind Hades, veined with fire
    const spire = (bx: number, bz: number, h: number, r: number) => {
      const count = Math.round(h * r * 3400);
      for (let i = 0; i < count; i++) {
        const v = rng.next();
        const a = rng.range(0, Math.PI * 2);
        const rr = r * (1 - v) ** 0.9 * (1 + 0.15 * Math.sin(a * 5 + v * 8));
        const p: Vec3 = [bx + Math.cos(a) * rr + Math.sin(v * 4) * 0.1, F + v * h, bz + Math.sin(a) * rr];
        const n = normalize([Math.cos(a), 0.3, Math.sin(a)]);
        const vein = Math.abs(Math.sin(a * 3 + v * 14 + bx)) < 0.05;
        dot(p, 0.045, vein ? FIRE[1]! : basalt(n, p, shadeBand(n)), vein ? { rig: rig(CRACK, fract(bx + v)) } : {});
      }
    };
    spire(1.0, -2.9, 3.8, 0.55);
    spire(2.1, -3.4, 5.3, 0.7);
    spire(3.3, -2.9, 4.2, 0.6);
    spire(4.1, -2.0, 2.6, 0.5);
    spire(1.0, -3.9, 2.2, 0.4);
    // braziers of hellfire either side of the throne
    for (const sx of [0.85, 3.35]) {
      const [bx, bz] = [sx, -0.85];
      tube([[bx, F, bz], [bx, F + 1.1, bz]], 0.08, 0.06, basalt);
      shell([bx, F + 1.18, bz], [0.32, 0.12, 0.32], (n, _p, b) => (n[1] > 0.6 ? FIRE[0]! : b > 1 ? GOLD[1]! : BASALT[2]!), undefined, 0.03);
      for (let i = 0; i < 260; i++) {
        const h = rng.next() ** 1.3;
        const r = (1 - h) * 0.24 * Math.sqrt(rng.next());
        const a = rng.range(0, Math.PI * 2);
        splats.push({ position: [bx + Math.cos(a) * r, F + 1.25 + h * 0.75, bz + Math.sin(a) * r], scale: [0.045, 0.08, 0.045], color: h < 0.25 ? FIRE[2]! : h < 0.6 ? FIRE[1]! : FIRE[0]!, opacity: 0.9, rig: rig(BRAZIER, rng.next()) });
      }
    }
    // asphodel meadow: pale stalks with star flowers
    for (let k = 0; k < 160; k++) {
      const x = rng.range(0.5, 4.4);
      const z = rng.range(-2.4, 3.6);
      if (Math.hypot(x, z) > ISLAND_R - 0.3) continue;
      if (Math.abs(x - HADES.pos[0]) < 1.0 && Math.abs(z - HADES.pos[2]) < 1.1) continue;
      if (Math.hypot(x - CERB.pos[0], z - CERB.pos[2]) < 1.0) continue;
      if (x > 3.2 && x < 4.2) continue; // the Styx
      const h = rng.range(0.25, 0.55);
      stroke([x, F, z], [x + rng.range(-0.04, 0.04), F + h, z], 0.014, LEAF_D);
      for (let j = 0; j < 3; j++) stroke([x, F, z], [x + rng.range(-0.12, 0.12), F + 0.12, z + rng.range(-0.12, 0.12)], 0.012, LEAF_L, { flat: 0.8 });
      for (let j = 0; j < 7; j++) {
        const fy = F + h - j * 0.03;
        const a = rng.range(0, Math.PI * 2);
        const c: Vec3 = [x + Math.cos(a) * 0.03, fy, z + Math.sin(a) * 0.03];
        for (let p = 0; p < 6; p++) {
          const pa = (p / 6) * Math.PI * 2;
          stroke(c, add3(c, [Math.cos(pa) * 0.03, 0.01, Math.sin(pa) * 0.03]), 0.01, p % 2 ? WHITE : MARBLE[2]!, { flat: 0.8 });
        }
        dot(c, 0.008, FIRE[2]!);
      }
    }
    // the Styx: a black river in a channel across the underworld half, glinting, pouring off the edge
    const riverX = (z: number) => 3.7 + 0.25 * Math.sin(z * 0.9);
    for (let z = -3.0; z <= 3.0; z += 0.045) {
      for (let u = -0.45; u <= 0.45; u += 0.045) {
        const x = riverX(z) + u;
        if (Math.hypot(x, z) > ISLAND_R + 0.05) continue;
        const bank = Math.abs(u) > 0.38;
        dot([x, F - (bank ? 0.02 : 0.06), z], 0.035, bank ? BASALT[2]! : STYX_D, { tall: 0.3 });
      }
    }
    for (let k = 0; k < 260; k++) splats.push({ position: [riverX(-3), F - 0.04, -3], scale: [0.025, 0.008, 0.06], color: STYX_L, opacity: 0.9, rig: rig(STYX_FLOW, rng.next()) });
    // waterfall off the rim
    const lip: Vec3 = [riverX(3.0), F, 3.0];
    for (let k = 0; k < 600; k++) splats.push({ position: lip, scale: [0.04, 0.09, 0.04], color: k % 4 === 0 ? STYX_L : STYX_D, opacity: 0.9, rig: rig(FALL, rng.next()) });
    // Charon's skiff, bobbing at its mooring: hull, the hooded ferryman, his pole and lantern
    {
      const bf = splats.length;
      const [bx, bz] = [riverX(-1.6), -1.6];
      for (let i = 0; i < 1600; i++) {
        const u = rng.range(-1, 1);
        const a = rng.range(0, Math.PI);
        const half = 0.15 * Math.sqrt(1 - u * u) + 0.02;
        const p: Vec3 = [bx + Math.cos(a) * half, F + 0.02 - Math.sin(a) * 0.1 + u * u * 0.12, bz + u * 0.62];
        dot(p, 0.025, Math.sin(a) < 0.3 ? EAGLE_L : EAGLE_D);
      }
      // the ferryman: a tall dark hood, a bone-white face in its shadow
      const c: Vec3 = [bx, F + 0.05, bz - 0.15];
      for (let i = 0; i < 900; i++) {
        const v = rng.next();
        const a = rng.range(0, Math.PI * 2);
        const r = 0.17 * (1 - v * 0.6) + (v > 0.82 ? 0.03 : 0);
        dot([c[0] + Math.cos(a) * r, c[1] + v * 0.85, c[2] + Math.sin(a) * r], 0.025, BASALT[clampBand(shadeBand([Math.cos(a), 0.2, Math.sin(a)]))]!);
      }
      dot([c[0] + 0.07, c[1] + 0.73, c[2] + 0.06], 0.05, MARBLE[1]!);
      dot([c[0] + 0.1, c[1] + 0.74, c[2] + 0.1], 0.012, INK);
      line([[c[0] - 0.2, c[1] - 0.3, c[2] + 0.2], [c[0] - 0.1, c[1] + 0.5, c[2] + 0.05], [c[0] + 0.0, c[1] + 1.3, c[2] - 0.1]], 0.02, 0.02, EAGLE_D);
      tagFrom(bf, () => rig(BOAT, 0));
      const lf = splats.length;
      const lan: Vec3 = [bx, F + 0.75, bz + 0.55];
      line([[bx, F + 0.05, bz + 0.5], [bx, F + 0.95, bz + 0.5], [bx, F + 0.9, bz + 0.56]], 0.015, 0.012, EAGLE_D);
      shell(lan, [0.05, 0.07, 0.05], (n) => (Math.abs(n[1]) > 0.7 ? GOLD[1]! : FIRE[2]!), undefined, 0.015);
      dot(lan, 0.18, FIRE[1]!, { opacity: 0.3 });
      tagFrom(lf, () => rig(LANTERN, 0));
    }
    // souls drifting up out of the cracks
    for (let k = 0; k < 14; k++) {
      let x = rng.range(0.6, 4.4);
      let z = rng.range(-2.4, 3.4);
      if (Math.abs(x - HADES.pos[0]) < 1.3 && z > -1.6) x = rng.next() < 0.5 ? 0.7 : 4.3; // keep the throne clear
      if (Math.hypot(x, z) > ISLAND_R - 0.4) z *= 0.6;
      const ph = rng.next();
      for (let j = 0; j < 22; j++) {
        const f = j / 21;
        splats.push({ position: [x, F, z], scale: [0.055 * (1 - f * 0.6), 0.075 * (1 - f * 0.4), 0.055 * (1 - f * 0.6)], color: f < 0.12 ? WHITE : STYX_L, opacity: 0.85, rig: rig(SOUL, ph + j * 10) });
      }
      // a face in the head of the wisp: two hollow eyes and a wailing mouth
      for (const [dx, dy] of [[-0.022, 0.02], [0.022, 0.02], [0, -0.025]] as const) splats.push({ position: [x + dx, F, z + 0.05], scale: [0.012, dy < 0 ? 0.02 : 0.013, 0.01], color: STYX_D, opacity: 1, rig: rig(SOUL, ph + 1e-3 * (dx + 1) + (dy < 0 ? 2e-3 : 0)) });
    }
  }
  return splats;
}

// ---------------------------------------------------------------- motion
const Z_NECK = toWorld(ZEUS, Z_NECK_L);
const H_NECK = toWorld(HADES, H_NECK_L);
const BOLT_TIP = toWorld(ZEUS, BOLT_TIP_L);
const CERB_HEADS = C_HEADS.map((h, k) => {
  const base: Vec3 = [C_NECK_ROOT_L[0] + (k - 1) * 0.22, C_NECK_ROOT_L[1], C_NECK_ROOT_L[2]];
  const qh = quatMul(quatAxis([0, 1, 0], h.yaw), quatAxis([1, 0, 0], h.pitch));
  const m = quatMatrix(qh);
  const hingeL: Vec3 = [0, -0.06, 0.1];
  const hinge: Vec3 = add3(h.at, [m[0][0] * hingeL[0] + m[0][1] * hingeL[1] + m[0][2] * hingeL[2], m[1][0] * hingeL[0] + m[1][1] * hingeL[1] + m[1][2] * hingeL[2], m[2][0] * hingeL[0] + m[2][1] * hingeL[1] + m[2][2] * hingeL[2]]);
  return {
    root: toWorld(CERB, base),
    hinge: toWorld(CERB, hinge),
    jawAxis: dirToWorld(CERB, [m[0][0], m[1][0], m[2][0]]),
  };
});
const C_TAIL_ROOT = toWorld(CERB, C_TAIL_ROOT_L);
const EAGLE_NECK: Vec3 = [-0.3, F + 0.3 + 2.6 + 0.72, -3.05];
const EAGLE_SH = (sd: number): Vec3 => [-0.3 + sd * 0.17, F + 0.3 + 2.6 + 0.57, -3.07];
const BOAT_C: Vec3 = [3.7 + 0.25 * Math.sin(-1.6 * 0.9), F, -1.6];
const riverX = (z: number) => 3.7 + 0.25 * Math.sin(z * 0.9);

/** Where each strike's lightning runs: a jagged path from the raised thunderbolt to the storm, new every strike. */
function lightningAt(f: number, strike: number, from: Vec3, branch: boolean): Vec3 {
  const p = lerp3(from, STORM, f);
  const seg = Math.floor(f * 12);
  const fr = f * 12 - seg;
  const jit = (j: number, ax: number) => (j === 0 || j === 12 ? 0 : (hash2(strike * 17 + j, ax) - 0.5) * 0.9);
  const dx = jit(seg, 1) + (jit(seg + 1, 1) - jit(seg, 1)) * fr;
  const dz = jit(seg, 2) + (jit(seg + 1, 2) - jit(seg, 2)) * fr;
  let q: Vec3 = [p[0] + dx, p[1], p[2] + dz];
  if (branch) {
    const start = 0.35 + hash2(strike, 9) * 0.3;
    const g = start + f * 0.25;
    const b = lerp3(from, STORM, g);
    q = [b[0] + jit(Math.floor(g * 12), 1) + f * 1.3 * (hash2(strike, 4) > 0.5 ? 1 : -1), b[1] - f * 0.6, b[2] + f * 0.5];
  }
  return q;
}

/**
 * Zeus winds back his crackling thunderbolt and the storm answers with lightning; his eagle turns and flares its wings.
 * Hades watches from his throne, eyes smouldering; Cerberus's three heads snarl and snap on their own rhythms while its
 * serpent tail sways. The Styx flows and pours off the edge, Charon's skiff bobs, souls drift up, hellfire flickers.
 */
export function poseZeusHades(splats: readonly Splat[], t: number): Splat[] {
  const wind = windUp(t);
  const tipNow = rotAbout(BOLT_TIP, Z_SHOULDER, Z_ARM_AXIS, wind);
  const strike = Math.floor(t / STRIKE_PERIOD);
  const since = t - strike * STRIKE_PERIOD;
  const flashing = since < STRIKE_LEN && Math.sin(since * 70) > -0.5;
  const zTurn = 0.12 * Math.sin(t * 0.5) + 0.05;
  const hTurn = 0.14 * Math.sin(t * 0.35 + 1) - 0.08;
  const hTilt = 0.05 * Math.sin(t * 0.6);
  const zBlink = (t % 4.7) < 0.12;
  const hBlink = ((t + 2.1) % 6.1) < 0.12;
  const breathe = (k: number) => 0.012 * Math.sin(t * 1.5 + k);
  const jaw = (k: number) => 0.08 + 0.42 * Math.max(0, Math.sin(t * (1.6 + k * 0.45) + k * 2)) ** 6;
  const cHead = (k: number) => ({ yaw: 0.22 * Math.sin(t * (0.7 + k * 0.23) + k * 1.9), pitch: 0.12 * Math.sin(t * (1.1 + k * 0.17) + k) });
  const eagleTurn = 0.6 * Math.sin(t * 0.55) ** 3;
  const flare = 0.6 * Math.max(0, Math.sin(t * 0.8 - 1)) ** 4;
  const bob = 0.03 * Math.sin(t * 1.3);
  const roll = 0.06 * Math.sin(t * 0.9);
  return splats.map((s) => {
    const r = s.rig;
    if (!r) return s;
    const g = r.group;
    const w = r.weight;
    let p = s.position;
    let rot: Quat | undefined;
    const done = (scale?: Vec3, opacity?: number): Splat => ({ ...s, position: p, ...(rot ? { rotation: rot } : {}), ...(scale ? { scale } : {}), ...(opacity !== undefined ? { opacity } : {}) });
    if (g >= C_HEAD && g < C_HEAD + 3) {
      const k = g - C_HEAD;
      const h = CERB_HEADS[k]!;
      const m = cHead(k);
      [p, rot] = turn(s, p, h.root, [0, 1, 0], m.yaw * w);
      [p, rot] = turn({ ...s, rotation: rot }, p, h.root, dirToWorld(CERB, [1, 0, 0]), m.pitch * w);
      return done();
    }
    if (g >= C_JAW && g < C_JAW + 3) {
      const k = g - C_JAW;
      const h = CERB_HEADS[k]!;
      const m = cHead(k);
      [p, rot] = turn(s, p, h.hinge, h.jawAxis, jaw(k));
      [p, rot] = turn({ ...s, rotation: rot }, p, h.root, [0, 1, 0], m.yaw);
      [p, rot] = turn({ ...s, rotation: rot }, p, h.root, dirToWorld(CERB, [1, 0, 0]), m.pitch);
      return done();
    }
    switch (g) {
      case Z_HEAD:
      case Z_EYE: {
        const k = g === Z_HEAD ? w : 1;
        [p, rot] = turn(s, p, Z_NECK, [0, 1, 0], zTurn * k);
        return done(g === Z_EYE && zBlink ? [s.scale[0], s.scale[1] * 0.1, s.scale[2]] : undefined);
      }
      case Z_ARM:
        [p, rot] = turn(s, p, Z_SHOULDER, Z_ARM_AXIS, wind);
        return done();
      case Z_BOLT: {
        [p, rot] = turn(s, p, Z_SHOULDER, Z_ARM_AXIS, wind);
        const f = 1 + 0.25 * Math.sin(t * 31 + s.position[1] * 40) * w + (flashing ? 0.6 : 0);
        return done([s.scale[0] * f, s.scale[1] * f, s.scale[2] * f]);
      }
      case Z_CHEST:
      case H_CHEST:
        p = [p[0], p[1] + breathe(g === Z_CHEST ? 0 : 2), p[2]];
        return done();
      case Z_CLOTH:
        p = [p[0] + Math.sin(t * 1.6 + p[1] * 3) * 0.02 * w, p[1], p[2] + Math.sin(t * 1.3 + p[0] * 4) * 0.015 * w];
        return done();
      case H_HEAD:
      case H_EYE:
      case H_GLOW: {
        const k = g === H_HEAD ? w : 1;
        [p, rot] = turn(s, p, H_NECK, [0, 0, 1], hTilt * k);
        [p, rot] = turn({ ...s, rotation: rot }, p, H_NECK, [0, 1, 0], hTurn * k);
        if (g === H_GLOW) {
          const f = 1 + 0.4 * Math.sin(t * 2.3) ** 2 + (flashing ? 0.5 : 0);
          return done([s.scale[0] * f, s.scale[1] * f, s.scale[2] * f], hBlink ? 0 : s.opacity);
        }
        return done(g === H_EYE && hBlink ? [s.scale[0], s.scale[1] * 0.1, s.scale[2]] : undefined);
      }
      case C_TAIL: {
        [p, rot] = turn(s, p, C_TAIL_ROOT, [0, 1, 0], 0.3 * Math.sin(t * 1.2 - w * 2.5) * w);
        p = [p[0] + 0.06 * Math.sin(t * 2.4 - w * 5) * w, p[1] + 0.04 * Math.sin(t * 1.9 - w * 4) * w, p[2]];
        return done();
      }
      case C_CHEST:
        p = [p[0], p[1] + 0.02 * Math.sin(t * 2.6), p[2]];
        return done();
      case EAGLE_HEAD:
        [p, rot] = turn(s, p, EAGLE_NECK, [0, 1, 0], eagleTurn);
        return done();
      case EAGLE_WING_L:
      case EAGLE_WING_R: {
        const sd = g === EAGLE_WING_L ? -1 : 1;
        [p, rot] = turn(s, p, EAGLE_SH(sd), [0, 0, 1], sd * flare * w);
        return done();
      }
      case LIGHTNING: {
        const branch = w >= 2;
        const f = branch ? w - 2 : w >= 1 ? w - 1 : w;
        p = lightningAt(f, strike, tipNow, branch);
        return done(undefined, flashing ? s.opacity : 0);
      }
      case STORM_CLOUD: {
        p = [p[0] + 0.15 * Math.sin(t * 0.3 + w * 6), p[1] + 0.05 * Math.sin(t * 0.5 + w * 9), p[2]];
        if (flashing && w < 0.35) return { ...s, position: p, color: s.color, opacity: 1, scale: [s.scale[0] * 1.15, s.scale[1] * 1.15, s.scale[2] * 1.15] };
        return done();
      }
      case CLOUD: {
        const a = t * 0.05 + w * 2;
        p = [p[0] + Math.sin(a) * 0.35, p[1] + 0.08 * Math.sin(t * 0.4 + w * 7), p[2] + Math.cos(a) * 0.2];
        return done();
      }
      case CRACK: {
        const f = 1 + 0.35 * Math.sin(t * 2.2 + w * 30);
        return done([s.scale[0] * f, s.scale[1], s.scale[2] * f]);
      }
      case BRAZIER: {
        const h = Math.max(0, p[1] - (F + 1.25));
        const f = 1 + 0.25 * Math.sin(t * 13 + w * 40) + 0.15 * Math.sin(t * 29 + w * 17);
        p = [p[0] + Math.sin(t * 5 + w * 9 + h * 4) * 0.05 * h, F + 1.25 + h * (0.85 + 0.25 * Math.sin(t * 7 + w * 20)), p[2] + Math.cos(t * 4 + w * 11) * 0.04 * h];
        return done([s.scale[0] * f, s.scale[1] * f, s.scale[2] * f]);
      }
      case STYX_FLOW: {
        const z = -3 + 6 * fract(t * 0.08 + w);
        return { ...s, position: [riverX(z) + Math.sin(w * 70) * 0.3, F - 0.04, z], opacity: 0.9 * Math.min(1, (3 - Math.abs(z)) * 2) };
      }
      case FALL: {
        const f = fract(t * 0.5 + w);
        const spread = Math.sin(w * 90) * 0.3;
        return { ...s, position: [p[0] + spread + f * 0.1, F - f * f * 4.5, p[2] + 0.1 + f * 0.6], opacity: 0.9 * Math.min(1, (1 - f) * 3) };
      }
      case DRIP: {
        const f = fract(t * 0.3 + w);
        return { ...s, position: [p[0], p[1] - f * f * 3.5 - 0.5 * w, p[2]], opacity: Math.min(1, (1 - f) * 3, f * 10) };
      }
      case BOAT:
      case LANTERN: {
        [p, rot] = turn(s, p, BOAT_C, [0, 0, 1], roll);
        p = [p[0], p[1] + bob, p[2]];
        if (g === LANTERN) {
          const f = 1 + 0.15 * Math.sin(t * 9);
          return done([s.scale[0] * f, s.scale[1] * f, s.scale[2] * f]);
        }
        return done();
      }
      case SOUL: {
        // weight = phase + 10 * (segment index): segments trail behind the head along the same rising path
        const ph = fract(w);
        const lag = Math.floor(w / 10) / 21;
        const f = fract(t * 0.07 + ph) - lag * 0.06;
        const q = Math.max(0, f);
        const fade = Math.min(1, f * 6, (1 - f) * 3);
        return { ...s, position: [p[0] + Math.sin(q * 9 + ph * 20) * 0.25, p[1] + 0.2 + q * 4.5, p[2] + Math.cos(q * 7 + ph * 13) * 0.2], opacity: f < 0 ? 0 : s.opacity * fade };
      }
      default:
        return s;
    }
  });
}
