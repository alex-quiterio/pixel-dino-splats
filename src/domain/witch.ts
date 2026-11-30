import { hex, ramp, type Palette, type Rgb } from "@domain/palette";
import { createRng } from "@domain/rng";
import { createSculptor, shadeBand, type ColorFn } from "@domain/sculpt";
import { clonePointShadow, createPointShadow, directionalShadow, pointCell, stampPoint, type Occluder, type PointShadow } from "@domain/shadow";
import type { Splat } from "@domain/splat";
import { dot, len, normalize, sub, type Vec3 } from "@domain/vec3";

/**
 * body = witch skin and brew glow, belly = fire, plate = the witch's robes;
 * extras = receiver ramps [shadow, moonlit, firelit, fire-hot] for soil, moss, plaster, then
 * [timber x3, thatch x3, iron x3, hair, toadstool x2, moon x2, potion x2, gold].
 */
const witchPalette = (name: string, body: string[], belly: string[], plate: string[], extras: string[], outline = "#050308"): Palette => ({
  name,
  body: ramp(...body),
  belly: ramp(...belly),
  plate: ramp(...plate),
  outline: hex(outline),
  eyeWhite: hex("#efe6cc"),
  pupil: hex("#000000"),
  extras: ramp(...extras),
});

export const WITCH_PALETTES: readonly Palette[] = [
  witchPalette(
    "hollow",
    ["#1c3a14", "#3c7a26", "#7cc23c", "#d8ff8a"],
    ["#5a1606", "#b83e0a", "#f29a1c", "#ffe682"],
    ["#0e0814", "#22142e", "#3e2656", "#6a4a8a"],
    [
      "#07080c", "#1a2030", "#6e3618", "#c4702c", // soil
      "#080e0a", "#1a2e26", "#5e4c1a", "#a88a2e", // moss
      "#12121a", "#363a4e", "#8a5634", "#dc9650", // plaster
      "#0a0706", "#241c1c", "#5a3214", // timber
      "#18120a", "#3e3624", "#86621e", // thatch
      "#141418", "#2c2c34", "#54545e", // iron
      "#a4a8b0", "#8a1010", "#e0341e", "#f4ecc4", "#9c9070", "#c42a8e", "#2a6ad0", "#d4a42c",
    ],
  ),
  witchPalette(
    "nightshade",
    ["#2a1440", "#5a2e86", "#a466d8", "#f0c8ff"],
    ["#4a0a1a", "#a0182e", "#ee4a3a", "#ffc070"],
    ["#0a0608", "#1e0e12", "#3e1a22", "#6e2e36"],
    [
      "#08060c", "#1e1828", "#4a1e26", "#8a3a38",
      "#0a080e", "#221c30", "#4a2a2a", "#8a4a3a",
      "#120e16", "#3a3448", "#7a3a3a", "#c06a54",
      "#0a0608", "#22181e", "#5a2418",
      "#160e0e", "#3a2c2c", "#86402a",
      "#121016", "#2a2632", "#504a5e",
      "#c8c0d8", "#1e0e3a", "#7a4ae0", "#ffd8e8", "#c08aa8", "#e8e050", "#30d0b0", "#e8b048",
    ],
  ),
  witchPalette(
    "frostbite",
    ["#123040", "#2a6a8a", "#6ac4e0", "#d8f8ff"],
    ["#4a1a0a", "#b04a10", "#f0a030", "#fff0a0"],
    ["#06080e", "#121a2a", "#22324e", "#405a80"],
    [
      "#0a0e16", "#8a9ab8", "#9a7a62", "#e8c49a", // snow
      "#060a0e", "#4a5a74", "#6a6040", "#b0a060",
      "#0e1018", "#5a6480", "#8a6448", "#d49a62",
      "#08080c", "#1e2028", "#5a3a20",
      "#cad4e8", "#eef4ff", "#f4d8a4", // snow-thatched roof
      "#0e1016", "#262a36", "#4e5466",
      "#e4ecf8", "#5a1020", "#c83a3a", "#ffffff", "#b4c0d4", "#d04aa0", "#40e0a0", "#e0c050",
    ],
    "#03050a",
  ),
];

export const WITCH_VIEW = { target: [0, 2.15, -0.6] as Vec3, span: 12.2, pitch: 0.2 };

// ---- scene layout (world units, ground at y = 0, camera at +z)
const CAULDRON: Vec3 = [0.3, 0.95, 0.75];
const FIRE_LIGHT: Vec3 = [0.3, 1.15, 1.25];
const FIRE_R = 7.6;
const WITCH: Vec3 = [0.3, 0, -0.75];
const WITCH_SCALE = 1.22;
const SHOULDER: Vec3 = [-0.34, 1.92, 0.04]; // stirring shoulder, witch-local
const HOUSE: Vec3 = [-0.2, 0, -3.45];
const [HW, HD, WALL_H, RIDGE_Y] = [2.4, 1.1, 3.25, 5.35];
const MOON_DIR = normalize([-0.42, 0.78, -0.48]);
const MOON: Vec3 = [-2.4, 5.7, -5.6];
const CHIMNEY_TOP: Vec3 = [HOUSE[0] + HW + 0.38, 6.3, HOUSE[2] + 0.1];
const BAT_ORBIT: Vec3 = [1.0, 6.6, -3.2];
const SHADOW_BIAS = 0.12;

type Mat = readonly Rgb[];
type Role = "ground" | "house" | "prop" | "witch" | "fire" | "fx";
type Motion =
  | { kind: "lit"; mat: Mat; n: Vec3; dark: boolean; moon: number }
  | { kind: "glow"; w: number; bright: Rgb; dim: Rgb }
  | { kind: "flame"; base: Vec3; w: number; h: number; cols: readonly [Rgb, Rgb, Rgb] }
  | { kind: "ember"; base: Vec3; w: number }
  | { kind: "bubble"; w: number }
  | { kind: "steam"; phase: number; r: number; size: number; cols: readonly [Rgb, Rgb, Rgb] }
  | { kind: "witch"; local: Vec3; head: number; tip: number; cast: number }
  | { kind: "stir"; part: "arm" | "ladle"; f: number; off: Vec3 }
  | { kind: "spell"; phase: number; r: number; tilt: number }
  | { kind: "tail"; f: number }
  | { kind: "blink"; w: number; period: number }
  | { kind: "swing"; pivot: Vec3; local: Vec3; w: number }
  | { kind: "smoke"; phase: number; r: number }
  | { kind: "bat"; local: Vec3; wing: number; phase: number; r: number; h: number; speed: number }
  | { kind: "fog"; w: number; speed: number }
  | { kind: "firefly"; w: number };
interface Meta {
  readonly role: Role;
  m?: Motion;
}
const META = new WeakMap<Splat, Meta>();

const fract = (x: number) => x - Math.floor(x);
const lerp3 = (a: Vec3, b: Vec3, f: number): Vec3 => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const add3 = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const hash = (x: number, y: number, z = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453);

/** How strongly the fire lights a surface (no shadows): 0 dark .. ~1 right by the flames. */
function fireLevel(n: Vec3, p: Vec3): number {
  const d = sub(FIRE_LIGHT, p);
  const dist = len(d) || 1;
  const lam = dot(n, [d[0] / dist, d[1] / dist, d[2] / dist]);
  return Math.max(0, lam) ** 0.6 * Math.max(0, 1 - dist / FIRE_R);
}
/** 4-band cel shade lit from below by the fire: the classic campfire-ghost-story face. */
function fireBand(n: Vec3, p: Vec3): number {
  const f = fireLevel(n, p);
  const moon = dot(n, MOON_DIR);
  return f > 0.38 ? 3 : f > 0.16 ? 2 : f > 0.05 || moon > 0.35 ? 1 : 0;
}
/** Pick from a [shadow, moon, fire, hot] ramp for things that don't receive cast shadows. */
const litIdx = (n: Vec3, p: Vec3, mat: Mat): number => {
  const f = fireLevel(n, p);
  const i = f > 0.42 ? 3 : f > 0.14 ? 2 : dot(n, MOON_DIR) > 0.15 ? 1 : 0;
  return Math.min(mat.length - 1, i);
};

const flicker = (t: number) => 1 + 0.1 * Math.sin(t * 9.1) + 0.07 * Math.sin(t * 23.3 + 1) + 0.05 * Math.sin(t * 41.7 + 2);
const sway = (t: number) => Math.sin(t * 0.8) * 0.035;
const cackle = (t: number) => (Math.sin(t * 0.55) > 0.55 ? Math.abs(Math.sin(t * 15)) : 0);
const castLift = (t: number) => (Math.sin(t * 1.2) + 1) / 2;

export function buildWitch(seed: number, palette: Palette): Splat[] {
  const rng = createRng(seed + 9100);
  const { splats, shell, limb, dot: put, setDensity } = createSculptor(rng, 120);
  const X = palette.extras as Mat;
  const SOIL = X.slice(0, 4);
  const MOSS = X.slice(4, 8);
  const PLASTER = X.slice(8, 12);
  const TIMBER = X.slice(12, 15);
  const THATCH = X.slice(15, 18);
  const [IRON_D, IRON_M, IRON_L, HAIR, TOAD, TOAD_L, MOON_LIT, MOON_SH, POT_A, POT_B, GOLD] = X.slice(18) as [Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb, Rgb];
  const SKIN = palette.body;
  const [F0, F1, F2, F3] = palette.belly as [Rgb, Rgb, Rgb, Rgb];
  const CLOTH = palette.plate;
  const [, G1, G2, G3] = palette.body as [Rgb, Rgb, Rgb, Rgb];
  const BONE = palette.eyeWhite;
  const IRON: Mat = [palette.pupil, IRON_D, IRON_M, IRON_L];
  const WOOD: Mat = [TIMBER[0]!, TIMBER[1]!, TIMBER[2]!, F0];
  const STRAW: Mat = [THATCH[0]!, THATCH[1]!, THATCH[2]!, F2];

  // ---- bookkeeping: every splat gets a role (who casts which shadow) and maybe a motion
  const meta: Meta[] = [];
  let role: Role = "ground";
  const sync = () => {
    while (meta.length < splats.length) meta.push({ role });
  };
  const section = (r: Role, build: () => void) => {
    sync();
    role = r;
    build();
    sync();
  };
  const tag = (from: number, m: (s: Splat, i: number) => Motion | undefined) => {
    sync();
    for (let i = from; i < splats.length; i++) {
      if (meta[i]!.m) continue;
      const mm = m(splats[i]!, i);
      if (mm) meta[i]!.m = mm;
    }
  };
  const glowTag = (from: number, pairs: [Rgb, Rgb][]) =>
    tag(from, (s) => {
      const p = pairs.find(([b]) => b === s.color);
      return p ? { kind: "glow", w: rng.next(), bright: p[0], dim: p[1] } : undefined;
    });
  /** A receiver: a surface that catches moonlight and firelight, and the shadows thrown across both. */
  const recv = (p: Vec3, n: Vec3, mat: Mat, r: number, opts: { tall?: number; dark?: boolean; opacity?: number } = {}) => {
    put(p, r, mat[0]!, { tall: opts.tall, opacity: opts.opacity ?? 0.97 });
    sync();
    meta[splats.length - 1]!.m = { kind: "lit", mat, n, dark: !!opts.dark, moon: 0 };
  };
  /** Sample a flat quad o + a*eu + b*ev (a, b in 0..1). `at` returns a material, or null for a hole. */
  const panel = (o: Vec3, eu: Vec3, ev: Vec3, n: Vec3, density: number, r: number, at: (a: number, b: number, p: Vec3) => { mat: Mat; dark?: boolean } | null) => {
    const area = len(eu) * len(ev);
    for (let i = 0; i < area * density; i++) {
      const [a, b] = [rng.next(), rng.next()];
      const p = add3(add3(o, eu, a), ev, b);
      const m = at(a, b, p);
      if (m) recv(p, n, m.mat, r * rng.range(0.85, 1.15), { dark: m.dark });
    }
  };
  /** A thin strand (hair, straw, twine): one splat per step along a polyline, no sphere shells. */
  const strand = (pts: readonly Vec3[], r: number, color: (p: Vec3, f: number) => Rgb) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const [a, b] = [pts[k]!, pts[k + 1]!];
      const steps = Math.max(1, Math.ceil(len(sub(b, a)) / (r * 1.3)));
      for (let i = 0; i < steps; i++) {
        const p = lerp3(a, b, i / steps);
        put(p, r, color(p, (k + i / steps) / (pts.length - 1)));
      }
    }
  };
  const lit = (mat: Mat): ColorFn => (n, p) => mat[litIdx(n, p, mat)]!;
  const fireShade = (ramp4: Mat): ColorFn => (n, p) => ramp4[fireBand(n, p)]!;

  // ================= GROUND: forest floor, a dirt yard round the fire, a stepping-stone path
  section("ground", () => {
    const stones: [number, number, number][] = [];
    for (let k = 0; k < 9; k++) {
      const f = k / 8;
      stones.push([-1.45 + Math.sin(f * 3) * 0.6 + rng.range(-0.08, 0.08), -1.9 + f * 5.0, rng.range(0.22, 0.32)]);
    }
    const onStone = (x: number, z: number) => stones.some(([sx, sz, r]) => (x - sx) ** 2 / (r * 1.3) ** 2 + (z - sz) ** 2 / r ** 2 < 1);
    const step = 0.105;
    for (let gx = -6.2; gx <= 6.2; gx += step) {
      for (let gz = -5.6; gz <= 4.0; gz += step) {
        const x = gx + rng.range(-0.04, 0.04);
        const z = gz + rng.range(-0.04, 0.04);
        const edge = ((x / 6.1) ** 2 + ((z + 0.8) / 4.6) ** 2) * (1 + 0.07 * Math.sin(Math.atan2(z, x) * 5 + seed));
        if (edge > 1) continue;
        if (Math.abs(x - HOUSE[0]) < HW - 0.05 && Math.abs(z - HOUSE[2]) < HD - 0.05) continue; // under the cottage
        if (onStone(x, z)) continue;
        const yard = Math.hypot(x - CAULDRON[0], (z - CAULDRON[2]) * 1.2) < 1.9 + 0.3 * Math.sin(x * 3 + z * 2);
        const path = Math.abs(x - (-1.45 + Math.sin(((z + 1.9) / 5) * 3) * 0.6)) < 0.55 && z > -2.4 && z < 3.2;
        const noise = hash(Math.round(x * 6), Math.round(z * 6));
        const soil = yard || path || noise > 0.82 || edge > 0.88;
        const y = 0.02 + 0.03 * Math.sin(x * 1.7 + z * 2.3) * (yard ? 0 : 1);
        recv([x, y, z], [0, 1, 0], soil ? SOIL : MOSS, 0.075, { tall: 0.3, dark: hash(x * 9, z * 9) > 0.8 });
      }
    }
    // the stepping stones: worn flat slabs leading from the door into the night
    for (const [sx, sz, r] of stones) {
      for (let i = 0; i < r * r * 900; i++) {
        const a = rng.range(0, Math.PI * 2);
        const rr = Math.sqrt(rng.next());
        recv([sx + Math.cos(a) * rr * r * 1.3, 0.06 - rr * rr * 0.03, sz + Math.sin(a) * rr * r], [0, 1, 0], PLASTER, 0.06, { tall: 0.4, dark: rr > 0.85 || hash(a, rr) > 0.85 });
      }
    }
    // tufts of grass and fallen leaves scattered over the moss
    for (let i = 0; i < 260; i++) {
      const x = rng.range(-5.8, 5.8);
      const z = rng.range(-5, 3.6);
      if (((x / 5.8) ** 2 + ((z + 0.8) / 4.4) ** 2) > 0.95 || Math.hypot(x - CAULDRON[0], z - CAULDRON[2]) < 1.6) continue;
      if (Math.abs(x - HOUSE[0]) < HW + 0.1 && Math.abs(z - HOUSE[2]) < HD + 0.1) continue;
      if (rng.next() < 0.4) {
        recv([x, 0.06, z], [0, 1, 0], SOIL, 0.05, { tall: 0.25, dark: false });
        continue;
      }
      for (let k = 0; k < 5; k++) {
        const [lx, lz, h] = [rng.range(-0.12, 0.12), rng.range(-0.12, 0.12), rng.range(0.12, 0.3)];
        for (let f = 0.2; f <= 1; f += 0.2) recv([x + k * 0.03 + lx * f, h * f, z + lz * f], [0, 1, 0], MOSS, 0.022, { dark: f < 0.5 });
      }
    }
  });

  // ================= THE COTTAGE: crooked, half-timbered, a sagging thatch roof and a leaning chimney
  section("house", () => {
    const from = splats.length;
    const [cx, cz] = [HOUSE[0], HOUSE[2]];
    const DOOR_X = -1.25;
    const WIN: [number, number, number, number][] = [[0.9, 1.25, 0.42, 0.5], [1.9, 2.25, 0.3, 0.38]]; // centre u, v, half-w, half-h
    const inDoor = (u: number, v: number) => Math.abs(u - DOOR_X) < 0.48 && (v < 1.85 || (u - DOOR_X) ** 2 + (v - 1.85) ** 2 < 0.48 ** 2);
    const inWin = (u: number, v: number) => WIN.some(([wu, wv, hw, hh]) => Math.abs(u - wu) < hw && Math.abs(v - wv) < hh);
    /** Half-timbering: posts, rails and braces in dark oak over lime plaster, on a fieldstone plinth. */
    const frame = (u: number, v: number, w: number): { mat: Mat; dark?: boolean } => {
      if (v < 0.42 + 0.04 * Math.sin(u * 9)) {
        const row = Math.floor(v / 0.14);
        const brick = Math.abs(fract(u * 2.2 + row * 0.5) - 0.5) > 0.45 || fract(v / 0.14) < 0.12;
        return { mat: PLASTER, dark: brick || hash(row, Math.floor(u * 2.2 + row * 0.5)) > 0.6 };
      }
      const beam =
        Math.abs(v - 0.48) < 0.07 || Math.abs(v - 1.75) < 0.07 || Math.abs(v - (WALL_H - 0.08)) < 0.08 || Math.abs(Math.abs(u) - w) < 0.1 ||
        [-w * 0.33, w * 0.33].some((p) => Math.abs(u - p) < 0.07) ||
        (v > 0.5 && v < 1.72 && Math.abs(fract((u + w) / (w * 0.666)) - (v - 0.5) / 1.25) < 0.05) ||
        (v > 1.8 && v < WALL_H - 0.1 && Math.abs(1 - fract((u + w) / (w * 0.666)) - (v - 1.8) / (WALL_H - 1.9)) < 0.05);
      if (beam) return { mat: WOOD, dark: Math.sin(u * 40 + v * 3) > 0.6 };
      const stain = Math.sin(u * 3.1 + v * 5.3) * Math.sin(u * 7.7 - v * 2.1) > 0.45 || (v < 0.75 && hash(Math.round(u * 8), Math.round(v * 8)) > 0.6);
      const crack = Math.abs(u - 0.2 - Math.sin(v * 6) * 0.08) < 0.018 && v > 2.0 && v < 2.9;
      return { mat: PLASTER, dark: stain || crack };
    };
    const zF = cz + HD;
    const zB = cz - HD;
    // front wall, with the door and windows cut out
    panel([cx - HW, 0, zF], [HW * 2, 0, 0], [0, WALL_H, 0], [0, 0, 1], 330, 0.058, (a, b) => {
      const [u, v] = [-HW + a * HW * 2, b * WALL_H];
      return inDoor(u, v) || inWin(u, v) ? null : frame(u, v, HW);
    });
    panel([cx - HW, 0, zB], [HW * 2, 0, 0], [0, WALL_H, 0], [0, 0, -1], 170, 0.07, (a, b) => {
      const [u, v] = [-HW + a * HW * 2, b * WALL_H];
      return Math.abs(u + 0.6) < 0.35 && Math.abs(v - 1.6) < 0.35 ? null : frame(u, v, HW);
    });
    // gable ends, climbing to the ridge
    for (const s of [-1, 1]) {
      panel([cx + s * HW, 0, zB], [0, 0, HD * 2], [0, RIDGE_Y - 0.1, 0], [s, 0, 0], 200, 0.065, (a, b) => {
        const [u, v] = [-HD + a * HD * 2, b * (RIDGE_Y - 0.1)];
        if (v > WALL_H + (RIDGE_Y - 0.25 - WALL_H) * (1 - Math.abs(u) / HD)) return null;
        if (s > 0 && Math.abs(u - 0.1) < 0.42 && v < RIDGE_Y) return null; // chimney stack covers it
        if (s < 0 && (u - 0.1) ** 2 + (v - 3.95) ** 2 < 0.28 ** 2) return null; // round attic window
        if (v > WALL_H) return { mat: WOOD, dark: Math.abs(fract(u * 3) - 0.5) > 0.44 }; // weatherboarded gable
        return frame(u, v, HD);
      });
    }
    // glowing windows: leaded diamond panes, candle-lit from inside
    for (const [wu, wv, hw, hh] of WIN) {
      for (let i = 0; i < hw * hh * 4 * 1400; i++) {
        const [a, b] = [rng.range(-1, 1), rng.range(-1, 1)];
        const [u, v] = [wu + a * hw, wv + b * hh];
        const lead = Math.abs(fract((u + v) * 4.5) - 0.5) > 0.42 || Math.abs(fract((u - v) * 4.5) - 0.5) > 0.42;
        const c = lead ? palette.pupil : b < -0.2 ? F2 : b < 0.4 ? F3 : F2;
        put([cx + u, v, zF - 0.02], 0.035, c);
      }
      // sill, lintel and a pair of crooked shutters
      limb([[cx + wu - hw - 0.12, wv - hh - 0.05, zF + 0.06], [cx + wu + hw + 0.12, wv - hh - 0.05, zF + 0.06]], 0.06, 0.06, lit(WOOD));
      limb([[cx + wu - hw - 0.1, wv + hh + 0.05, zF + 0.05], [cx + wu + hw + 0.1, wv + hh + 0.05, zF + 0.05]], 0.05, 0.05, lit(WOOD));
      for (const s of [-1, 1]) {
        const tilt = s > 0 ? 0.12 : -0.05;
        for (let i = 0; i < hw * hh * 2 * 500; i++) {
          const [a, b] = [rng.next(), rng.range(-1, 1)];
          const x = cx + wu + s * (hw + 0.04 + a * hw * 0.95);
          const y = wv + b * hh + a * tilt;
          const dark = fract(a * 4) < 0.12 || Math.abs(b) > 0.92 || Math.abs(b - a * 0.8) < 0.06;
          recv([x, y, zF + 0.05 + a * 0.18], [0, 0, 1], WOOD, 0.04, { dark });
        }
      }
      // a pot of herbs on the sill
      shell([cx + wu - hw * 0.5, wv - hh + 0.06, zF + 0.12], [0.1, 0.09, 0.08], lit(SOIL), undefined, 0.035);
      for (let k = 0; k < 6; k++) limb([[cx + wu - hw * 0.5, wv - hh + 0.12, zF + 0.12], [cx + wu - hw * 0.5 + rng.range(-0.12, 0.12), wv - hh + 0.35, zF + 0.12 + rng.range(-0.05, 0.08)]], 0.025, 0.012, lit(MOSS));
    }
    // round attic window on the left gable
    for (let i = 0; i < 260; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * 0.28;
      const [u, v] = [0.1 + Math.cos(a) * r, 3.95 + Math.sin(a) * r];
      const lead = Math.abs(Math.cos(a)) * r < 0.02 || Math.abs(Math.sin(a)) * r < 0.02;
      put([cx - HW - 0.02, v, cz + u], 0.035, lead ? palette.pupil : r < 0.15 ? F3 : F2);
    }
    // back window
    for (let i = 0; i < 300; i++) put([cx - 0.6 + rng.range(-0.35, 0.35), 1.6 + rng.range(-0.35, 0.35), zB - 0.02], 0.035, rng.next() < 0.15 ? palette.pupil : F2);
    glowTag(from, [[F3, F2], [F2, F1]]);

    // the door: arched planks, iron straps, a ring knocker, warm light leaking round the edges
    {
      const glow = splats.length;
      for (let i = 0; i < 200; i++) {
        const a = rng.range(-1, 1);
        const top = Math.sqrt(Math.max(0, 1 - a * a)) * 0.5;
        put([cx + DOOR_X + a * 0.5, a > 0.95 || a < -0.95 ? rng.range(0, 1.85) : 1.85 + top, zF + 0.005], 0.03, F2);
      }
      glowTag(glow, [[F2, F1]]);
      for (let i = 0; i < 2600; i++) {
        const [u, v] = [rng.range(-0.46, 0.46), rng.range(0, 2.32)];
        if (!inDoor(DOOR_X + u, v) || Math.abs(u) > 0.44) continue;
        const plank = Math.abs(fract((u + 0.46) / 0.184) - 0.5) > 0.44;
        const strap = (Math.abs(v - 0.45) < 0.05 || Math.abs(v - 1.55) < 0.05) && u < 0.25;
        if (strap) recv([cx + DOOR_X + u, v, zF + 0.09], [0, 0, 1], IRON, 0.035);
        else recv([cx + DOOR_X + u, v, zF + 0.06], [0, 0, 1], WOOD, 0.04, { dark: plank || Math.sin(v * 30 + u * 5) > 0.85 });
      }
      for (let k = 0; k < 3; k++) put([cx + DOOR_X + 0.28 + k * 0.025, 1.0 - k * 0.03, zF + 0.12], 0.03, IRON_L);
      const ring: Vec3[] = [];
      for (let i = 0; i <= 14; i++) ring.push([cx + DOOR_X + 0.3 + Math.cos((i / 14) * Math.PI * 2) * 0.08, 1.0 + Math.sin((i / 14) * Math.PI * 2) * 0.08 - 0.08, zF + 0.13]);
      limb(ring, 0.018, 0.018, () => IRON_L);
      // door frame and a crooked step
      for (const s of [-1, 1]) limb([[cx + DOOR_X + s * 0.55, 0, zF + 0.07], [cx + DOOR_X + s * 0.55, 1.9, zF + 0.07]], 0.07, 0.07, lit(WOOD));
      limb([[cx + DOOR_X - 0.6, 2.4, zF + 0.08], [cx + DOOR_X + 0.6, 2.38, zF + 0.08]], 0.09, 0.09, lit(WOOD));
      for (let i = 0; i < 600; i++) {
        const [u, w] = [rng.range(-0.65, 0.65), rng.range(0, 0.45)];
        recv([cx + DOOR_X + u, 0.14 + u * 0.03, zF + 0.05 + w], [0, 1, 0], PLASTER, 0.05, { dark: w > 0.4 || hash(u * 9, w * 9) > 0.8 });
      }
      // horseshoe over the door and a hanging lantern on a bracket
      const shoe: Vec3[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI * 0.15 + (i / 12) * Math.PI * 1.7;
        shoe.push([cx + DOOR_X + Math.cos(a) * 0.1, 2.6 - Math.sin(a) * 0.1, zF + 0.08]);
      }
      limb(shoe, 0.022, 0.022, () => IRON_M);
      const lx = cx + DOOR_X + 0.85;
      limb([[lx, 2.2, zF + 0.05], [lx, 2.2, zF + 0.45], [lx, 2.05, zF + 0.45]], 0.025, 0.02, () => IRON_D);
      const lantern = splats.length;
      for (let i = 0; i < 160; i++) {
        const [a, y] = [rng.range(0, Math.PI * 2), rng.range(0, 0.32)];
        const r = 0.12 * (1 - y * 0.6);
        const bar = Math.abs(Math.sin(a * 2)) < 0.15;
        put([lx + Math.cos(a) * r, 1.72 + y, zF + 0.45 + Math.sin(a) * r], 0.03, bar ? IRON_D : y < 0.15 ? F3 : F2);
      }
      shell([lx, 2.06, zF + 0.45], [0.1, 0.05, 0.1], () => IRON_M, undefined, 0.035);
      glowTag(lantern, [[F3, F2], [F2, F1]]);
    }

    // the thatch: two steep, sagging slopes with a rolled eave, a patterned ridge and a curled tip
    const sag = (x: number) => 0.32 * (1 - ((x - cx) / (HW + 0.6)) ** 2);
    const OVER = 0.55;
    const run = HD + OVER;
    const rise = RIDGE_Y - (WALL_H - 0.25);
    for (const s of [1, -1]) {
      const n = normalize([0, run, s * rise]);
      for (let i = 0; i < (HW * 2 + 1.4) * Math.hypot(run, rise) * 220; i++) {
        const x = cx + rng.range(-HW - 0.7, HW + 0.7);
        const k = rng.next(); // 0 eave -> 1 ridge
        const y = WALL_H - 0.25 + k * rise - sag(x) * k + 0.05 * Math.sin(x * 5 + k * 3);
        const z = cz + s * run * (1 - k);
        const strand = Math.sin(x * 34 + Math.sin(k * 9) * 2) > 0.4;
        const layer = fract(k * 6 + 0.1 * Math.sin(x * 4)) < 0.16;
        const moss = hash(Math.round(x * 3), Math.round(k * 6)) > 0.88;
        recv([x, y + rng.range(0, 0.06), z], n, moss ? MOSS : THATCH, 0.075, { dark: strand || layer });
      }
      // thick rolled eave hanging over the walls
      for (let i = 0; i < 900; i++) {
        const x = cx + rng.range(-HW - 0.7, HW + 0.7);
        const a = rng.range(0, Math.PI * 2);
        const p: Vec3 = [x, WALL_H - 0.3 + Math.sin(a) * 0.14 - 0.06 * Math.sin(x * 7) ** 2, cz + s * (run + 0.02) + Math.cos(a) * 0.14];
        recv(p, normalize([0, Math.sin(a), s * Math.cos(a)]), THATCH, 0.06, { dark: Math.sin(x * 30) > 0.3 || Math.sin(a) < -0.3 });
      }
      // hanging, ragged straw fringe
      for (let i = 0; i < 140; i++) {
        const x = cx + rng.range(-HW - 0.6, HW + 0.6);
        const h = rng.range(0.1, 0.35);
        for (let f = 0; f <= 1; f += 0.25) recv([x, WALL_H - 0.42 - h * f, cz + s * (run + 0.1)], [0, -0.3, s], THATCH, 0.03, { dark: f > 0.6 });
      }
    }
    // gable verges: thatch wraps the gable ends
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 800; i++) {
        const k = rng.next();
        const s = rng.next() < 0.5 ? 1 : -1;
        const x = cx + sx * (HW + 0.7 + rng.range(-0.08, 0.08));
        const y = WALL_H - 0.25 + k * rise - sag(x) * k;
        recv([x, y + rng.range(-0.1, 0.05), cz + s * run * (1 - k)], normalize([sx, 0.5, 0]), THATCH, 0.06, { dark: rng.next() < 0.3 });
      }
    }
    // ridge roll with a zigzag binding
    for (let i = 0; i < 1000; i++) {
      const x = cx + rng.range(-HW - 0.75, HW + 0.75);
      const a = rng.range(0, Math.PI);
      const zig = Math.abs(fract(x * 1.6) - 0.5) * 0.6;
      const p: Vec3 = [x, RIDGE_Y - sag(x) + Math.sin(a) * 0.16, cz + Math.cos(a) * 0.32];
      recv(p, normalize([0, Math.sin(a), Math.cos(a)]), THATCH, 0.055, { dark: Math.abs(Math.abs(Math.cos(a)) - zig - 0.25) < 0.08 });
    }
    // the ridge's left end curls up like a witch's hat tip
    {
      const pts: Vec3[] = [];
      for (let i = 0; i <= 16; i++) {
        const a = (i / 16) * Math.PI * 1.6;
        pts.push([cx - HW - 0.75 - Math.sin(a) * 0.35 * (1 - i / 22), RIDGE_Y + 0.05 + (1 - Math.cos(a)) * 0.3, cz]);
      }
      limb(pts, 0.16, 0.04, lit(STRAW));
    }
    // a crooked fieldstone chimney stack on the right gable
    {
      const [chx, chz] = [cx + HW + 0.38, cz + 0.1];
      for (let i = 0; i < 3400; i++) {
        const y = rng.range(0, CHIMNEY_TOP[1]);
        const w = y < 3.6 ? 0.42 : 0.3;
        const d = y < 3.6 ? 0.42 : 0.32;
        const side = Math.floor(rng.next() * 4);
        const a = rng.range(-1, 1);
        const lean = (y / CHIMNEY_TOP[1]) ** 2 * 0.25;
        const [n, p]: [Vec3, Vec3] =
          side === 0 ? [[1, 0, 0], [chx + w, y, chz + a * d]]
          : side === 1 ? [[-1, 0, 0], [chx - w, y, chz + a * d]]
          : side === 2 ? [[0, 0, 1], [chx + a * w, y, chz + d]]
          : [[0, 0, -1], [chx + a * w, y, chz - d]];
        if (side === 1 && y < RIDGE_Y - 0.3) continue;
        const along = side < 2 ? p[2] : p[0];
        const row = Math.floor(y / 0.22);
        const mortar = fract(y / 0.22) < 0.14 || Math.abs(fract(along * 2.4 + row * 0.37) - 0.5) > 0.44;
        recv([p[0] - lean, p[1], p[2]], n, PLASTER, 0.06, { dark: mortar || hash(row, Math.floor(along * 2.4 + row * 0.37)) > 0.7 });
      }
      // a soot-black, stepped crown
      for (let i = 0; i < 500; i++) {
        const a = rng.range(0, Math.PI * 2);
        const p: Vec3 = [chx - 0.25 + Math.cos(a) * 0.38, CHIMNEY_TOP[1] + rng.range(-0.05, 0.12), chz + Math.sin(a) * 0.38];
        recv(p, normalize([Math.cos(a), 0.5, Math.sin(a)]), PLASTER, 0.05, { dark: true });
      }
      shell([chx - 0.25, CHIMNEY_TOP[1] + 0.05, chz], [0.2, 0.05, 0.2], () => palette.pupil, undefined, 0.05);
    }
    // the whole house leans and twists, as if it settled into the bog over a few centuries
    sync();
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      const [x, y, z] = s.position;
      const h = y / RIDGE_Y;
      const ns: Splat = { ...s, position: [x - h * h * 0.32 + Math.sin(z * 1.3) * 0.03 * h, y - 0.06 * Math.max(0, (x - cx) / HW) * h, z + 0.08 * h * Math.sin((x - cx) * 0.9)] };
      splats[i] = ns;
    }
  });

  // ================= the fire pit: stones, crossed logs, glowing coals; flames lick the cauldron
  section("fire", () => {
    const [cx, , cz] = CAULDRON;
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const r = 1.08 + rng.range(-0.05, 0.05);
      shell([cx + Math.cos(a) * r, 0.1, cz + Math.sin(a) * r], [rng.range(0.15, 0.22), rng.range(0.1, 0.16), rng.range(0.12, 0.18)], (n, p) => {
        const i = fireBand(n, p);
        return i === 3 ? F0 : IRON[i]!;
      }, undefined, 0.045);
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + 0.3;
      const [ca, sa] = [Math.cos(a), Math.sin(a)];
      limb([[cx + ca * 0.95, 0.12, cz + sa * 0.95], [cx + ca * 0.12, 0.28, cz + sa * 0.12]], 0.1, 0.085, (n, p) => {
        const r = Math.hypot(p[0] - cx, p[2] - cz);
        if (r < 0.4) return rng.next() < 0.5 ? F1 : F2; // burning end
        if (r < 0.55) return rng.next() < 0.5 ? palette.pupil : F0;
        return Math.sin(r * 40) > 0.5 ? TIMBER[0]! : WOOD[litIdx(n, p, WOOD)]!;
      });
    }
    const coals = splats.length;
    for (let i = 0; i < 220; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * 0.75;
      const c = r < 0.4 ? (rng.next() < 0.4 ? F3 : F2) : rng.next() < 0.5 ? F1 : palette.pupil;
      put([cx + Math.cos(a) * r, 0.05 + rng.range(0, 0.06), cz + Math.sin(a) * r], 0.06, c, { tall: 0.6 });
    }
    glowTag(coals, [[F3, F2], [F2, F1], [F1, F0]]);
    // flames: tongues that rise, shrink and cool, endlessly
    for (let i = 0; i < 150; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.1, 0.72);
      const base: Vec3 = [cx + Math.cos(a) * r, 0.15, cz + Math.sin(a) * r];
      put(base, 0.09, F3, { tall: 2 });
      sync();
      meta[splats.length - 1]!.m = { kind: "flame", base, w: rng.next(), h: 0.4 + (0.75 - r) * 1.3, cols: [F3, F2, F1] };
    }
    // the cauldron: a pot-bellied iron kettle, open-mouthed, slopping brew, on three stubby legs
    const potFrom = splats.length;
    const iron: ColorFn = (n, p) => {
      if (p[1] < 0.62 && n[1] < 0.2) return rng.next() < 0.6 ? F0 : F1; // underbelly glowing from the fire
      if (Math.abs(p[1] - 1.12) < 0.03 && Math.abs(fract(Math.atan2(p[2] - cz, p[0] - cx) * 4) - 0.5) < 0.2) return IRON_L; // rivet band
      if (Math.abs(p[1] - 1.1) < 0.045) return IRON_D;
      return IRON[fireBand(n, p)]!;
    };
    for (let i = 0; i < 4400; i++) {
      const u = rng.onSphere();
      const p: Vec3 = [cx + u[0] * 0.82, 0.95 + u[1] * 0.66, cz + u[2] * 0.82];
      if (p[1] > 1.4) continue;
      put(p, 0.06, iron(normalize([u[0], u[1] * 1.2, u[2]]), p, 0), { opacity: 0.97 });
    }
    // drips of brew running down the outside
    for (let k = 0; k < 9; k++) {
      const a = rng.range(0, Math.PI * 2);
      const l = rng.range(0.2, 0.55);
      for (let f = 0; f <= 1; f += 0.1) {
        const y = 1.42 - f * l;
        const r = 0.82 * Math.sqrt(Math.max(0, 1 - ((y - 0.95) / 0.66) ** 2)) + 0.03;
        put([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], 0.035 + f * 0.015, f > 0.85 ? G3 : G2);
      }
    }
    const rimR = 0.82 * Math.sqrt(1 - ((1.4 - 0.95) / 0.66) ** 2);
    const rim: Vec3[] = [];
    for (let i = 0; i <= 48; i++) rim.push([cx + Math.cos((i / 48) * Math.PI * 2) * rimR, 1.42, cz + Math.sin((i / 48) * Math.PI * 2) * rimR]);
    limb(rim, 0.075, 0.075, iron);
    for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      const [ca, sa] = [Math.cos(a + 0.5), Math.sin(a + 0.5)];
      limb([[cx + ca * 0.55, 0.42, cz + sa * 0.55], [cx + ca * 0.7, 0.08, cz + sa * 0.7], [cx + ca * 0.82, 0.04, cz + sa * 0.82]], 0.09, 0.07, iron);
    }
    for (const s of [-1, 1]) {
      const ring: Vec3[] = [];
      for (let i = 0; i <= 12; i++) ring.push([cx + s * (0.82 + 0.13 * Math.sin((i / 12) * Math.PI * 2)), 1.25 + 0.13 * Math.cos((i / 12) * Math.PI * 2), cz]);
      limb(ring, 0.03, 0.03, iron);
    }
    tag(potFrom, () => undefined);
    // the brew: a swirling, glowing surface
    const brew = splats.length;
    for (let i = 0; i < 900; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * (rimR - 0.03);
      const swirl = Math.sin(a * 3 + r * 9);
      put([cx + Math.cos(a) * r, 1.33 + 0.02 * swirl, cz + Math.sin(a) * r], 0.055, swirl > 0.6 ? G3 : swirl > -0.3 ? G2 : G1, { tall: 0.4 });
    }
    glowTag(brew, [[G3, G2], [G2, G1]]);
    for (let i = 0; i < 28; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * (rimR - 0.12);
      put([cx + Math.cos(a) * r, 1.38, cz + Math.sin(a) * r], 0.06, G3, { opacity: 0.9 });
      sync();
      meta[splats.length - 1]!.m = { kind: "bubble", w: rng.next() };
    }
  });

  // ================= FX: steam, embers, smoke, fog, fireflies, bats
  section("fx", () => {
    for (let i = 0; i < 110; i++) {
      put(CAULDRON, 0.1, G2, { opacity: 0.6 });
      sync();
      meta[splats.length - 1]!.m = { kind: "steam", phase: rng.next(), r: rng.range(0.6, 1.3), size: rng.range(0.7, 1.3), cols: [G3, G2, G1] };
    }
    for (let i = 0; i < 40; i++) {
      const base: Vec3 = [CAULDRON[0] + rng.range(-0.7, 0.7), 0.3, CAULDRON[2] + rng.range(-0.7, 0.7)];
      put(base, 0.03, F3);
      sync();
      meta[splats.length - 1]!.m = { kind: "ember", base, w: rng.next() };
    }
    for (let i = 0; i < 70; i++) {
      put(CHIMNEY_TOP, 0.2, IRON_M, { opacity: 0.55 });
      sync();
      meta[splats.length - 1]!.m = { kind: "smoke", phase: rng.next(), r: rng.next() };
    }
    for (let i = 0; i < 50; i++) {
      const [cxf, czf] = [rng.range(-6, 6), rng.range(-4.5, 3)];
      const [w, speed] = [rng.next(), rng.range(0.4, 1.0)];
      const from = splats.length;
      for (let k = 0; k < 4; k++) put([cxf + rng.range(-0.5, 0.5), rng.range(0.05, 0.25), czf + rng.range(-0.3, 0.3)], rng.range(0.2, 0.32), k % 2 ? PLASTER[1]! : MOSS[1]!, { opacity: 0.4, tall: 0.35 });
      tag(from, () => ({ kind: "fog", w, speed }));
    }
    for (let i = 0; i < 26; i++) {
      const p: Vec3 = [rng.range(-5.5, 5.5), rng.range(0.4, 2.6), rng.range(-4.5, 3)];
      if (Math.abs(p[0] - HOUSE[0]) < HW + 0.5 && Math.abs(p[2] - HOUSE[2]) < HD + 0.6) continue;
      const from = splats.length;
      put(p, 0.035, G3);
      put(p, 0.09, G1, { opacity: 0.45 });
      const w = rng.next();
      tag(from, () => ({ kind: "firefly", w }));
    }
    // bats wheeling around the chimney smoke
    for (let k = 0; k < 5; k++) {
      const from = splats.length;
      const fur: ColorFn = (_n, _p, b) => (b > 2 ? IRON_D : palette.pupil);
      shell([0, 0, 0], [0.12, 0.09, 0.09], fur, undefined, 0.04);
      shell([0.14, 0.03, 0], [0.07, 0.07, 0.07], fur, undefined, 0.035);
      for (const s of [-1, 1]) {
        limb([[0.14, 0.07, s * 0.035], [0.14, 0.16, s * 0.05]], 0.03, 0.008, fur);
        put([0.2, 0.05, s * 0.035], 0.02, F2);
        for (let i = 0; i < 90; i++) {
          let [u, v] = [rng.next(), rng.next()];
          if (u + v > 1) [u, v] = [1 - u, 1 - v];
          const scallop = v > 0.6 && Math.sin(u * 14) > 0.2;
          if (scallop) continue;
          put([0.1 - u * 0.35 - v * 0.1, 0.05 - v * 0.04, s * (0.08 + u * 0.4 + v * 0.38)], 0.04, rng.next() < 0.3 ? IRON_D : palette.pupil);
        }
      }
      const m = { phase: (k / 5) * Math.PI * 2, r: rng.range(1.4, 2.8), h: rng.range(-0.8, 1.2), speed: rng.range(0.5, 0.8) * (k % 2 ? -1 : 1) };
      sync();
      for (let i = from; i < splats.length; i++) {
        const local = splats[i]!.position;
        meta[i]!.m = { kind: "bat", local, wing: Math.abs(local[2]) > 0.08 ? Math.abs(local[2]) : 0, ...m };
      }
    }
    // the moon, pocked and enormous, with a torn cloud across it
    shell(MOON, [1.3, 1.3, 0.3], (_n, p) => {
      const [mx, my] = [p[0] - MOON[0], p[1] - MOON[1]];
      const crater = Math.sin(mx * 3.6 + 1) * Math.sin(my * 4.4) > 0.6 || Math.hypot(mx + 0.7, my - 0.6) < 0.35 || Math.hypot(mx - 0.8, my + 0.5) < 0.45 || Math.hypot(mx - 0.2, my + 1.2) < 0.2;
      return crater || mx + my > 2.1 ? MOON_SH : MOON_LIT;
    }, undefined, 0.12);
    for (let i = 0; i < 70; i++) {
      const band = i % 3;
      const x = MOON[0] + rng.range(-3.2, 2.4) + band * 0.6;
      dot3([x, MOON[1] + [-0.9, -0.55, 1.2][band]! + (x - MOON[0]) * 0.06 + rng.range(-0.05, 0.05), MOON[2] + 0.45], rng.range(0.12, 0.2));
    }
    function dot3(p: Vec3, r: number) {
      put(p, r, IRON_D, { tall: 0.3, opacity: 0.95 });
    }
  });

  // ================= PROPS (cast firelight shadows): trees, broom, table of horrors, cat, toadstools, woodpile
  section("prop", () => {
    const bark = (n: Vec3, p: Vec3): Rgb => {
      const grain = Math.sin(p[1] * 18 + Math.sin(p[0] * 7 + p[2] * 5) * 3) > 0.55;
      const i = Math.min(2, litIdx(n, p, WOOD));
      return grain && i < 2 ? WOOD[0]! : WOOD[i]!;
    };
    function branch(from: Vec3, dir: Vec3, l: number, r: number, depth: number, hooks: Vec3[]): void {
      const j = () => rng.range(-0.35, 0.35);
      const mid: Vec3 = [from[0] + dir[0] * l * 0.5 + j() * l * 0.4, from[1] + dir[1] * l * 0.5 + j() * l * 0.3, from[2] + dir[2] * l * 0.5 + j() * l * 0.3];
      const to: Vec3 = add3(from, dir, l);
      limb([from, mid, to], r, r * 0.55, bark);
      if (depth === 0) {
        limb([to, [to[0] + dir[0] * l * 0.35, to[1] - l * 0.2, to[2] + dir[2] * l * 0.35]], r * 0.55, 0.008, bark);
        hooks.push(to);
        return;
      }
      for (let k = 0; k < (depth > 1 ? 2 : 3); k++) branch(to, normalize([dir[0] + (k - 0.5) * 1.1 + j(), dir[1] + j() * 0.5, dir[2] + j()]), l * 0.68, r * 0.55, depth - 1, hooks);
    }
    function tree(base: Vec3, h: number, r: number, lean: number): Vec3[] {
      const hooks: Vec3[] = [];
      const top: Vec3 = [base[0] + lean, base[1] + h, base[2] - 0.1];
      limb([base, [base[0] + 0.15, h * 0.3, base[2]], [base[0] - 0.2 + lean * 0.4, h * 0.65, base[2] + 0.1], top], r, r * 0.55, bark);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + rng.range(-0.3, 0.3);
        const l = rng.range(0.7, 1.3);
        limb([[base[0], 0.35, base[2]], [base[0] + Math.cos(a) * l * 0.5, 0.14, base[2] + Math.sin(a) * l * 0.5], [base[0] + Math.cos(a) * l, 0.03, base[2] + Math.sin(a) * l]], r * 0.45, 0.03, bark);
      }
      shell([base[0] + 0.1, h * 0.35, base[2] + r * 0.85], [r * 0.35, r * 0.5, 0.06], () => palette.pupil, undefined, 0.04); // a knothole like a mouth
      branch(top, normalize([-0.3, 1, 0.1]), h * 0.42, r * 0.6, 3, hooks);
      branch([base[0] - 0.1, h * 0.7, base[2]], normalize([lean > 0 ? 1 : -1, 0.5, 0.3]), h * 0.45, r * 0.5, 2, hooks);
      branch([base[0], h * 0.55, base[2]], normalize([lean > 0 ? -0.8 : 0.8, 0.6, 0.6]), h * 0.35, r * 0.4, 2, hooks);
      return hooks;
    }
    setDensity(45);
    const hooksL = tree([-4.8, 0, -1.6], 4.0, 0.32, 0.5);
    const hooksR = tree([4.9, 0, -2.2], 3.6, 0.27, -0.45);
    setDensity(120);
    // witch bottles and bone charms dangling from the left tree on twine, swinging
    hooksL
      .filter((p) => p[1] > 3 && p[1] < 6.5)
      .slice(0, 7)
      .forEach((hook, k) => {
        const from = splats.length;
        const l = rng.range(0.4, 0.9);
        for (let y = 0; y < l; y += 0.05) put([0, -y, 0], 0.012, HAIR);
        if (k % 3 === 2) {
          // a bone-and-feather charm
          limb([[-0.15, -l - 0.05, 0], [0.15, -l - 0.05, 0]], 0.025, 0.025, () => BONE);
          for (const s of [-1, 0, 1]) limb([[s * 0.1, -l - 0.05, 0], [s * 0.13, -l - 0.35, 0.02]], 0.03, 0.008, () => (s === 0 ? palette.pupil : IRON_M));
        } else {
          const c = [POT_A, POT_B, G2][k % 3]!;
          shell([0, -l - 0.15, 0], [0.11, 0.14, 0.11], (_n, p) => (p[1] > -l - 0.12 ? IRON_L : c), undefined, 0.035);
          limb([[0, -l, 0], [0, -l - 0.05, 0]], 0.035, 0.035, () => TIMBER[2]!);
          put([0.04, -l - 0.12, 0.08], 0.02, BONE);
        }
        const w = rng.next();
        sync();
        for (let i = from; i < splats.length; i++) {
          const local = splats[i]!.position;
          meta[i]!.m = { kind: "swing", pivot: hook, local, w };
          splats[i] = { ...splats[i]!, position: add3(hook, local) };
        }
      });
    // a raven on the right tree, eye glinting
    {
      const perch = hooksR.reduce((a, b) => (b[1] > a[1] && b[1] < 6 ? b : a), hooksR[0]!);
      const [rx, ry, rz] = perch;
      const feathers: ColorFn = (_n, _p, b) => (b > 2 ? IRON_D : palette.pupil);
      shell([rx, ry + 0.2, rz], [0.24, 0.16, 0.13], feathers, undefined, 0.04);
      shell([rx - 0.2, ry + 0.36, rz], [0.11, 0.1, 0.09], feathers, undefined, 0.035);
      limb([[rx - 0.3, ry + 0.36, rz], [rx - 0.5, ry + 0.3, rz]], 0.045, 0.01, () => IRON_M);
      limb([[rx + 0.18, ry + 0.2, rz], [rx + 0.5, ry + 0.06, rz]], 0.08, 0.025, feathers);
      const eye = splats.length;
      for (const s of [-1, 1]) put([rx - 0.26, ry + 0.39, rz + s * 0.08], 0.022, F3);
      tag(eye, () => ({ kind: "blink", w: 0.7, period: 3.7 }));
    }

    // the broom, leaning by the door
    {
      const bx = HOUSE[0] - 2.15;
      const bz = HOUSE[2] + HD + 0.28;
      const handle: Vec3[] = [[bx - 0.2, 0.55, bz + 0.25], [bx - 0.05, 1.6, bz + 0.08], [bx + 0.08, 2.5, bz - 0.06], [bx + 0.02, 2.85, bz - 0.1]];
      limb(handle, 0.045, 0.035, lit(WOOD));
      for (let k = 0; k < 60; k++) {
        const a = rng.range(0, Math.PI * 2);
        const r = rng.range(0.02, 0.2);
        const top: Vec3 = [bx - 0.18 + Math.cos(a) * 0.06, 0.7, bz + 0.22 + Math.sin(a) * 0.06];
        strand([top, [bx - 0.25 + Math.cos(a) * r, 0.02, bz + 0.3 + Math.sin(a) * r * 1.1]], 0.022, (p) => STRAW[litIdx([Math.cos(a), 0.2, Math.sin(a)], p, STRAW)]!);
      }
      for (const y of [0.55, 0.65]) shell([bx - 0.19, y, bz + 0.23], [0.09, 0.025, 0.09], () => palette.pupil, undefined, 0.025);
    }

    // a rickety table of horrors: spellbook, potions, a jar of eyes, a skull with a candle
    {
      const [tx, tz] = [-2.75, -0.35];
      const TY = 0.95;
      for (let i = 0; i < 1500; i++) {
        const [u, v] = [rng.range(-0.8, 0.8), rng.range(-0.42, 0.42)];
        const p: Vec3 = [tx + u, TY + (rng.next() < 0.75 ? 0 : -0.07), tz + v];
        const plank = Math.abs(fract(v * 4) - 0.5) > 0.45;
        put(p, 0.045, plank ? WOOD[0]! : WOOD[litIdx([0, 1, 0], p, WOOD)]!);
      }
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) limb([[tx + sx * 0.7, TY, tz + sz * 0.34], [tx + sx * 0.74, 0, tz + sz * 0.38]], 0.05, 0.045, lit(WOOD));
      limb([[tx - 0.72, 0.3, tz + 0.36], [tx + 0.72, 0.3, tz + 0.36]], 0.03, 0.03, lit(WOOD));
      // open spellbook with glowing runes
      const book = splats.length;
      for (const s of [-1, 1]) {
        for (let i = 0; i < 260; i++) {
          const [u, v] = [rng.next(), rng.range(-1, 1)];
          const p: Vec3 = [tx - 0.15 + s * (0.02 + u * 0.27), TY + 0.06 + Math.sin(u * Math.PI) * 0.04 * (1 - u * 0.5) + u * 0.02, tz + v * 0.2];
          const rune = u > 0.12 && u < 0.88 && Math.abs(v) < 0.78 && fract(v * 5) < 0.35 && hash(Math.floor(u * 9), Math.floor(v * 5), s) > 0.35;
          put(p, 0.026, rune ? G3 : u > 0.92 ? HAIR : BONE);
        }
        limb([[tx - 0.15 + s * 0.3, TY + 0.03, tz - 0.22], [tx - 0.15 + s * 0.3, TY + 0.03, tz + 0.22]], 0.025, 0.025, () => CLOTH[1]!);
      }
      limb([[tx - 0.15, TY + 0.08, tz + 0.2], [tx - 0.13, TY + 0.02, tz + 0.34], [tx - 0.12, TY - 0.15, tz + 0.4]], 0.018, 0.015, () => TOAD);
      glowTag(book, [[G3, G2]]);
      // potions: a round flask, a tall bottle, a squat jar of eyeballs
      const pot = splats.length;
      shell([tx + 0.4, TY + 0.2, tz - 0.1], [0.17, 0.18, 0.17], (_n, p) => (p[1] > TY + 0.28 ? IRON_L : POT_A), undefined, 0.04);
      limb([[tx + 0.4, TY + 0.35, tz - 0.1], [tx + 0.4, TY + 0.55, tz - 0.1]], 0.05, 0.045, () => IRON_L);
      shell([tx + 0.4, TY + 0.58, tz - 0.1], [0.05, 0.04, 0.05], () => TIMBER[2]!, undefined, 0.025);
      put([tx + 0.35, TY + 0.27, tz + 0.06], 0.03, BONE);
      limb([[tx + 0.65, TY, tz + 0.12], [tx + 0.65, TY + 0.48, tz + 0.12]], 0.075, 0.065, (_n, p) => (p[1] > TY + 0.36 ? IRON_L : POT_B));
      limb([[tx + 0.65, TY + 0.48, tz + 0.12], [tx + 0.65, TY + 0.66, tz + 0.12]], 0.03, 0.025, () => IRON_L);
      put([tx + 0.62, TY + 0.3, tz + 0.2], 0.025, BONE);
      glowTag(pot, [[POT_A, F0], [POT_B, IRON_M]]);
      // jar of eyeballs: glass you can just about see, eyes that follow you
      for (let i = 0; i < 160; i++) {
        const a = rng.range(0, Math.PI * 2);
        put([tx + 0.05 + Math.cos(a) * 0.16, TY + rng.range(0, 0.36), tz - 0.32 + Math.sin(a) * 0.16], 0.02, IRON_L, { opacity: 0.55 });
      }
      for (let k = 0; k < 6; k++) {
        const c: Vec3 = [tx + 0.05 + rng.range(-0.08, 0.08), TY + 0.07 + k * 0.045, tz - 0.32 + rng.range(-0.08, 0.08)];
        shell(c, [0.05, 0.05, 0.05], () => BONE, undefined, 0.025);
        put([c[0], c[1], c[2] + 0.05], 0.022, k % 2 ? G2 : TOAD);
        put([c[0], c[1], c[2] + 0.06], 0.011, palette.pupil);
      }
      shell([tx + 0.05, TY + 0.39, tz - 0.32], [0.17, 0.03, 0.17], () => TIMBER[1]!, undefined, 0.03);
      // a skull with a melted candle on its crown
      const sk: Vec3 = [tx - 0.62, TY + 0.15, tz - 0.12];
      shell(sk, [0.15, 0.14, 0.15], (n) => (shadeBand(n) > 1 ? BONE : HAIR), undefined, 0.035);
      shell([sk[0], sk[1] - 0.1, sk[2] + 0.05], [0.1, 0.05, 0.09], (n) => (shadeBand(n) > 1 ? BONE : HAIR), undefined, 0.03);
      for (const s of [-1, 1]) put([sk[0] + s * 0.055, sk[1], sk[2] + 0.13], 0.04, palette.pupil);
      put([sk[0], sk[1] - 0.06, sk[2] + 0.15], 0.02, palette.pupil);
      for (let i = -2; i <= 2; i++) put([sk[0] + i * 0.025, sk[1] - 0.13, sk[2] + 0.13], 0.012, palette.pupil, { tall: 1.4 });
      limb([[sk[0], sk[1] + 0.12, sk[2]], [sk[0], sk[1] + 0.34, sk[2]]], 0.045, 0.04, () => BONE);
      for (const d of [-1, 1]) limb([[sk[0] + d * 0.04, sk[1] + 0.3, sk[2] + 0.02], [sk[0] + d * 0.1, sk[1] + 0.12, sk[2] + 0.06], [sk[0] + d * 0.12, sk[1] + 0.02, sk[2] + 0.1]], 0.02, 0.012, () => BONE);
      const fl = splats.length;
      put([sk[0], sk[1] + 0.42, sk[2]], 0.03, F3, { tall: 2.2 });
      put([sk[0], sk[1] + 0.4, sk[2]], 0.055, F2, { tall: 1.6, opacity: 0.7 });
      glowTag(fl, [[F3, F2], [F2, F1]]);
      // a mortar and pestle, and a dead rat by the leg
      shell([tx + 0.05, TY + 0.08, tz + 0.25], [0.12, 0.08, 0.12], lit(IRON), undefined, 0.03);
      limb([[tx + 0.05, TY + 0.1, tz + 0.25], [tx + 0.15, TY + 0.3, tz + 0.18]], 0.03, 0.025, lit(IRON));
      shell([tx + 0.9, 0.08, tz + 0.55], [0.14, 0.07, 0.08], lit(IRON), undefined, 0.03);
      limb([[tx + 0.76, 0.06, tz + 0.55], [tx + 0.55, 0.03, tz + 0.7], [tx + 0.45, 0.02, tz + 0.62]], 0.015, 0.008, () => HAIR);
    }

    // the black cat, perched on a stump, eyes like coins in the firelight
    {
      const [sx, sz] = [2.25, 0.05];
      const SH = 0.6;
      for (let i = 0; i < 1100; i++) {
        const a = rng.range(0, Math.PI * 2);
        const top = rng.next() < 0.3;
        const r = top ? Math.sqrt(rng.next()) * 0.42 : 0.42 + rng.range(-0.02, 0.02);
        const y = top ? SH : rng.range(0, SH);
        const p: Vec3 = [sx + Math.cos(a) * r, y, sz + Math.sin(a) * r];
        const n: Vec3 = top ? [0, 1, 0] : [Math.cos(a), 0, Math.sin(a)];
        const rings = top && Math.abs(fract(r * 14) - 0.5) > 0.38;
        const c = top ? STRAW[rings ? 1 : litIdx(n, p, STRAW) > 1 ? 2 : 1]! : Math.sin(a * 13 + y * 3) > 0.4 ? WOOD[0]! : WOOD[litIdx(n, p, WOOD)]!;
        put(p, 0.045, c);
      }
      const fur: ColorFn = (n, p) => [palette.pupil, palette.outline, IRON_D, IRON_M][fireBand(n, p)]!;
      const o: Vec3 = [sx - 0.05, SH, sz + 0.02];
      shell([o[0], o[1] + 0.25, o[2] - 0.05], [0.28, 0.26, 0.3], fur);
      shell([o[0] - 0.03, o[1] + 0.52, o[2] + 0.08], [0.2, 0.28, 0.19], fur);
      const hd: Vec3 = [o[0] - 0.06, o[1] + 0.9, o[2] + 0.16];
      shell(hd, [0.2, 0.17, 0.17], fur);
      shell([hd[0] - 0.02, hd[1] - 0.06, hd[2] + 0.13], [0.09, 0.06, 0.07], fur, undefined, 0.03);
      put([hd[0] - 0.02, hd[1] - 0.03, hd[2] + 0.2], 0.022, TOAD);
      for (const s of [-1, 1]) {
        limb([[hd[0] + s * 0.11, hd[1] + 0.1, hd[2] - 0.02], [hd[0] + s * 0.15, hd[1] + 0.32, hd[2] - 0.03]], 0.075, 0.01, fur);
        put([hd[0] + s * 0.12, hd[1] + 0.16, hd[2] + 0.02], 0.03, TOAD_L);
        limb([[o[0] + s * 0.1, o[1] + 0.42, o[2] + 0.2], [o[0] + s * 0.1, o[1] + 0.02, o[2] + 0.24]], 0.06, 0.05, fur);
        shell([o[0] + s * 0.1, o[1] + 0.03, o[2] + 0.28], [0.06, 0.03, 0.07], fur, undefined, 0.025);
        for (let k = 0; k < 3; k++) strand([[hd[0] + s * 0.06, hd[1] - 0.06, hd[2] + 0.18], [hd[0] + s * 0.32, hd[1] - 0.02 + (k - 1) * 0.05, hd[2] + 0.14]], 0.008, () => HAIR);
      }
      const eyes = splats.length;
      for (const s of [-1, 1]) {
        put([hd[0] + s * 0.08, hd[1] + 0.02, hd[2] + 0.15], 0.042, F3);
        put([hd[0] + s * 0.08, hd[1] + 0.02, hd[2] + 0.18], 0.012, palette.pupil, { tall: 3 });
      }
      tag(eyes, () => ({ kind: "blink", w: 0, period: 4.3 }));
      shell([o[0] - 0.03, o[1] + 0.68, o[2] + 0.12], [0.16, 0.03, 0.14], () => TOAD, undefined, 0.025); // collar
      put([o[0] - 0.03, o[1] + 0.62, o[2] + 0.26], 0.035, GOLD);
      const tail = splats.length;
      const tp: Vec3[] = [];
      for (let i = 0; i <= 12; i++) {
        const f = i / 12;
        tp.push([o[0] + 0.3 + f * 0.25, o[1] + 0.08 + Math.sin(f * Math.PI) * 0.5 + f * 0.2, o[2] - 0.25 - Math.sin(f * 2.5) * 0.15]);
      }
      limb(tp, 0.055, 0.035, fur, 1);
      tag(tail, (s) => ({ kind: "tail", f: s.rig?.weight ?? 0 }));
    }

    // a ring of toadstools, and smaller ones crowding the tree roots and cottage wall
    const toadstool = (x: number, z: number, h: number, r: number, glow = false) => {
      const gl = splats.length;
      limb([[x, 0, z], [x + rng.range(-0.05, 0.05), h, z]], r * 0.28, r * 0.22, (n, p) => (litIdx(n, p, PLASTER) > 1 ? BONE : HAIR));
      for (let i = 0; i < r * r * 1200 + 20; i++) {
        const u = rng.onSphere();
        if (u[1] < -0.15) continue;
        const p: Vec3 = [x + u[0] * r, h + Math.max(0, u[1]) * r * 0.65 - 0.02, z + u[2] * r];
        const spot = hash(Math.round(u[0] * 5), Math.round(u[1] * 5), Math.round(u[2] * 5)) > 0.72 && u[1] > 0.15;
        const lift = fireLevel(u, p) > 0.14;
        put(p, Math.max(0.025, r * 0.18), glow ? (spot ? G3 : u[1] > 0.4 ? G2 : G1) : spot ? BONE : lift || u[1] > 0.6 ? TOAD_L : TOAD);
      }
      for (let i = 0; i < r * 60; i++) put([x + rng.range(-r, r) * 0.8, h - 0.03, z + rng.range(-r, r) * 0.8], 0.02, HAIR);
      if (glow) glowTag(gl, [[G3, G2], [G2, G1]]);
    };
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2 + rng.range(-0.15, 0.15);
      toadstool(2.8 + Math.cos(a) * 1.0, 2.1 + Math.sin(a) * 0.7, rng.range(0.18, 0.38), rng.range(0.12, 0.24), k % 4 === 1);
    }
    toadstool(2.75, 2.1, 0.6, 0.34);
    for (let k = 0; k < 7; k++) toadstool(-4.2 + rng.range(-0.8, 0.8), -0.6 + rng.range(-0.5, 0.5), rng.range(0.08, 0.2), rng.range(0.06, 0.12), k % 3 === 0);
    for (let k = 0; k < 6; k++) toadstool(HOUSE[0] + rng.range(-HW, HW), HOUSE[2] + HD + rng.range(0.15, 0.4), rng.range(0.08, 0.16), rng.range(0.05, 0.1), k === 2);

    // a woodpile stacked against the chimney side, axe in the chopping block
    for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 6 - row; k++) {
        const y = 0.13 + row * 0.22;
        const x = HOUSE[0] + HW + 0.75 + k * 0.23 + row * 0.11;
        const z0 = HOUSE[2] + HD - 0.2;
        limb([[x, y, z0], [x + rng.range(-0.03, 0.03), y, z0 + 1.1]], 0.11, 0.1, (n, p) => {
          if (p[2] > z0 + 1.05) return Math.abs(fract(Math.hypot(p[0] - x, p[1] - y) * 30) - 0.5) > 0.3 ? STRAW[2]! : STRAW[1]!; // ring-marked ends
          return bark(n, p);
        });
      }
    }
    {
      const [bx, bz] = [3.6, -0.3];
      limb([[bx, 0.28, bz], [bx, 0.5, bz]], 0.3, 0.28, bark);
      limb([[bx, 0.5, bz], [bx + 0.25, 0.95, bz + 0.1]], 0.03, 0.028, lit(WOOD));
      shell([bx + 0.02, 0.5, bz], [0.14, 0.12, 0.03], lit(IRON), undefined, 0.025);
      put([bx + 0.12, 0.42, bz + 0.03], 0.03, IRON_L);
    }
    // two pumpkins by the door
    for (const [px, pz, r] of [[HOUSE[0] - 0.2, HOUSE[2] + HD + 0.45, 0.3], [HOUSE[0] + 0.3, HOUSE[2] + HD + 0.35, 0.22]] as const) {
      for (let i = 0; i < r * r * 2000; i++) {
        const u = rng.onSphere();
        const ang = Math.atan2(u[2], u[0]);
        const groove = Math.pow(1 - Math.abs(Math.cos(ang * 4)), 4);
        const k = 1 - 0.1 * groove;
        const p: Vec3 = [px + u[0] * r * 1.2 * k, r * 0.85 + u[1] * r * 0.85 * k, pz + u[2] * r * 1.2 * k];
        const i2 = litIdx(u, p, palette.belly);
        put(p, 0.045, palette.belly[Math.max(0, groove > 0.3 ? i2 - 1 : i2)]!);
      }
      limb([[px, r * 1.65, pz], [px + 0.05, r * 1.9, pz], [px + 0.12, r * 1.95, pz]], 0.035, 0.02, lit(MOSS));
    }
  });

  // ================= THE WITCH: hunched over the cauldron, stirring, cackling, a spell crackling in one hand
  section("witch", () => {
    setDensity(110);
    const from = splats.length;
    const w2l = (p: Vec3): Vec3 => sub(p, WITCH);
    const cloth = fireShade(CLOTH);
    const skin = fireShade(SKIN);
    const at = (p: Vec3) => add3(p, WITCH);
    // build everything in world space (so the fire shading is right), then convert to local for pose()
    const W = (x: number, y: number, z: number): Vec3 => at([x, y, z]);
    // skirt: a long, ragged bell with patches and a tattered hem
    for (let i = 0; i < 2800; i++) {
      const y = rng.range(0.0, 1.38);
      const f = 1 - y / 1.38;
      const a = rng.range(0, Math.PI * 2);
      const tatter = f > 0.9 && hash(Math.floor(a * 9), 0) > 0.5 && y < 0.09 * hash(Math.floor(a * 9), 1);
      if (tatter) continue;
      const r = 0.3 + f * 0.32 + 0.035 * Math.sin(a * 9 + y * 2);
      const p = W(Math.cos(a) * r, y, Math.sin(a) * r);
      const n = normalize([Math.cos(a), 0.35, Math.sin(a)]);
      const patch = Math.abs(a - 1.3) < 0.25 && Math.abs(y - 0.55) < 0.15;
      const stitch = patch && (Math.abs(Math.abs(a - 1.3) - 0.24) < 0.02 || Math.abs(Math.abs(y - 0.55) - 0.14) < 0.015);
      const fold = Math.sin(a * 9 + y * 2) > 0.7;
      const b = fireBand(n, p);
      put(p, 0.055, stitch ? HAIR : patch ? CLOTH[Math.min(3, b + 1)]! : CLOTH[fold ? Math.max(0, b - 1) : b]!);
    }
    // ragged hem points
    for (let k = 0; k < 30; k++) {
      const a = (k / 30) * Math.PI * 2;
      const r = 0.63;
      strand([W(Math.cos(a) * r, 0.18, Math.sin(a) * r), W(Math.cos(a) * (r + 0.06), 0.0, Math.sin(a) * (r + 0.06))], 0.045, (p) => CLOTH[fireBand([Math.cos(a), 0, Math.sin(a)], p)]!);
    }
    // apron: grimy, with a pocket and a stain
    for (let i = 0; i < 700; i++) {
      const u = rng.range(-0.3, 0.3);
      const y = rng.range(0.25, 1.3);
      const r = 0.3 + (1 - y / 1.38) * 0.32 + 0.03;
      const a = Math.PI / 2 + u / r;
      const p = W(Math.cos(a) * r, y, Math.sin(a) * r);
      const pocket = Math.abs(u - 0.12) < 0.1 && Math.abs(y - 0.75) < 0.09 && (Math.abs(y - 0.84) < 0.015 || Math.abs(Math.abs(u - 0.12) - 0.095) < 0.015);
      const stain = Math.hypot(u + 0.1, y - 0.5) < 0.09;
      const i2 = fireBand([Math.cos(a), 0.3, Math.sin(a)], p);
      put(p, 0.045, pocket ? SOIL[1]! : stain ? G1 : PLASTER[Math.min(3, Math.max(1, i2))]!);
    }
    // belt, buckle and a pouch on the hip
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      put(W(Math.cos(a) * 0.32, 1.33, Math.sin(a) * 0.3), 0.045, palette.outline);
    }
    shell(W(0, 1.33, 0.33), [0.07, 0.06, 0.025], () => GOLD, undefined, 0.022);
    put(W(0, 1.33, 0.36), 0.025, palette.outline);
    shell(W(0.3, 1.12, 0.16), [0.1, 0.13, 0.08], (n, p) => WOOD[litIdx(n, p, WOOD)]!, undefined, 0.03);
    limb([W(0.28, 1.3, 0.2), W(0.3, 1.2, 0.2)], 0.02, 0.02, () => palette.outline);
    // pointed boots poking out under the hem, toes curled
    for (const s of [-1, 1]) limb([W(s * 0.16, 0.06, 0.3), W(s * 0.2, 0.07, 0.48), W(s * 0.22, 0.14, 0.58), W(s * 0.2, 0.2, 0.56)], 0.08, 0.02, (n, p) => [palette.pupil, palette.outline, IRON_D, IRON_M][fireBand(n, p)]!);
    // hunched torso, a hump on the back, a fringed shawl
    shell(W(0, 1.62, 0.04), [0.33, 0.38, 0.26], cloth);
    shell(W(0, 1.86, -0.12), [0.29, 0.22, 0.23], cloth);
    for (let i = 0; i < 1400; i++) {
      const u = rng.onSphere();
      if (u[1] < -0.2) continue;
      const p = W(u[0] * 0.44, 1.88 + u[1] * 0.16, 0.0 + u[2] * 0.34);
      const check = (Math.floor(u[0] * 6 + 10) + Math.floor(u[2] * 6 + 10)) % 2 === 0;
      const b = fireBand(u, p);
      put(p, 0.05, CLOTH[Math.min(3, check ? b + 1 : b)]!);
    }
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const st = W(Math.cos(a) * 0.43, 1.78, Math.sin(a) * 0.33);
      strand([st, [st[0] + Math.cos(a) * 0.03, st[1] - rng.range(0.15, 0.28), st[2] + Math.sin(a) * 0.03]], 0.02, (p) => CLOTH[Math.min(3, fireBand([Math.cos(a), 0, Math.sin(a)], p) + 1)]!);
    }
    // neck, crooked and scrawny
    limb([W(0, 1.95, 0.12), W(0, 2.06, 0.22)], 0.08, 0.07, skin);
    // head: long face, hooked nose with a wart, jutting chin, glowing eyes, a single snaggle tooth
    const H0 = W(0, 2.22, 0.28);
    const face: ColorFn = (n, p) => SKIN[Math.min(2, fireBand(n, p))]!;
    shell(H0, [0.19, 0.24, 0.2], face);
    shell(W(0, 2.3, 0.2), [0.2, 0.18, 0.2], face);
    for (const s of [-1, 1]) shell(W(s * 0.1, 2.17, 0.4), [0.06, 0.05, 0.05], skin, undefined, 0.025); // cheekbones
    limb([W(0, 2.26, 0.44), W(0, 2.22, 0.58), W(0, 2.13, 0.7), W(0, 2.05, 0.7), W(0, 2.03, 0.65)], 0.065, 0.02, skin);
    put(W(0.045, 2.16, 0.64), 0.03, SKIN[0]!);
    put(W(0.05, 2.17, 0.66), 0.012, HAIR);
    limb([W(0, 2.02, 0.36), W(0, 1.95, 0.46), W(0, 1.96, 0.54)], 0.08, 0.035, skin);
    for (let i = 0; i <= 12; i++) {
      const x = -0.13 + i * 0.022;
      put(W(x, 2.05 + 0.05 * (x / 0.13) ** 2, 0.45), 0.026, palette.pupil);
    }
    for (const s of [-1, 1]) put(W(s * 0.03, 2.07, 0.66), 0.018, palette.pupil); // nostrils
    limb([W(0.035, 2.07, 0.46), W(0.04, 2.02, 0.47)], 0.016, 0.01, () => BONE);
    limb([W(-0.05, 2.07, 0.46), W(-0.05, 2.04, 0.465)], 0.012, 0.008, () => BONE);
    for (const s of [-1, 1]) {
      put(W(s * 0.085, 2.29, 0.41), 0.075, palette.pupil, { tall: 0.8 });
      put(W(s * 0.085, 2.28, 0.46), 0.036, F3);
      put(W(s * 0.085, 2.28, 0.48), 0.012, palette.pupil, { tall: 2.5 });
      limb([W(s * 0.15, 2.37, 0.4), W(s * 0.04, 2.33, 0.47)], 0.025, 0.018, () => HAIR); // scowling brows
      limb([W(s * 0.18, 2.24, 0.22), W(s * 0.3, 2.3, 0.18)], 0.04, 0.01, skin); // pointed ears
      put(W(s * 0.14, 2.12, 0.42), 0.018, SKIN[0]!); // more warts
    }
    // long, stringy, grey hair spilling from under the hat
    for (let k = 0; k < 64; k++) {
      const th = rng.range(-0.55, 0.55) * Math.PI;
      const st = W(Math.sin(th) * 0.24, 2.4, 0.22 - Math.cos(th) * 0.22);
      const l = rng.range(0.55, 1.0);
      const out = Math.abs(Math.sin(th)) * 0.25 + 0.05;
      const wv = rng.range(0, 6);
      const pts: Vec3[] = [];
      for (let f = 0; f <= 1; f += 0.2) pts.push([st[0] + Math.sin(th) * out * f + Math.sin(f * 7 + wv) * 0.04, st[1] - l * f, st[2] - Math.cos(th) * out * f * 0.8]);
      strand(pts, 0.022, (p) => (hash(p[1] * 9, k) > 0.7 ? CLOTH[3]! : p[1] > 2.2 ? IRON_L : HAIR));
    }
    // the hat: wide, wavering brim; a tall crooked cone that bends back and flops over
    const hatFrom = splats.length;
    for (let i = 0; i < 2400; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.22, 0.68);
      const y = 2.6 + 0.05 * Math.sin(a * 3 + 1) * r + 0.2 * Math.sin(a) * r - 0.08 * (r - 0.22) ** 2;
      const p = W(Math.cos(a) * r, y, 0.12 + Math.sin(a) * r);
      put(p, 0.05, CLOTH[fireBand([0, -1, 0], p)]!);
    }
    const cone: Vec3[] = [W(0, 2.6, 0.12), W(0.02, 2.95, 0.08), W(0.06, 3.35, -0.05), W(0.18, 3.7, -0.22), W(0.42, 3.82, -0.3), W(0.62, 3.66, -0.3)];
    limb(cone, 0.3, 0.025, (n, p) => {
      const patch = Math.abs(p[1] - 3.0) < 0.1 && n[0] > 0.3 && n[2] > -0.2;
      const b = fireBand(n, p);
      return patch ? CLOTH[Math.min(3, b + 2)]! : CLOTH[Math.min(3, b + (Math.sin(p[1] * 22) > 0.85 ? 1 : 0))]!;
    });
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      put(W(Math.cos(a) * 0.29, 2.68 + 0.06 * Math.sin(a), 0.12 + Math.sin(a) * 0.28), 0.045, TOAD);
    }
    for (let i = 0; i < 40; i++) {
      const [u, v] = [rng.range(-0.08, 0.08), rng.range(-0.06, 0.06)];
      const edge = Math.abs(u) > 0.055 || Math.abs(v) > 0.035;
      put(W(u, 2.74 + v, 0.42), 0.02, edge ? GOLD : TOAD);
    }
    // a raven feather tucked in the band
    limb([W(-0.25, 2.68, 0.2), W(-0.42, 3.0, 0.15), W(-0.5, 3.25, 0.08)], 0.04, 0.012, () => palette.pupil);
    // casting arm, raised: a long bell sleeve, bony fingers splayed, black nails
    const armFrom = splats.length;
    limb([W(0.33, 1.9, 0.05), W(0.62, 2.12, 0.22), W(0.7, 2.48, 0.38)], 0.12, 0.22, cloth);
    limb([W(0.7, 2.48, 0.38), W(0.72, 2.7, 0.44)], 0.05, 0.045, skin);
    shell(W(0.72, 2.78, 0.45), [0.08, 0.09, 0.05], skin, undefined, 0.025);
    for (let k = 0; k < 5; k++) {
      const sp = (k - 2) * 0.32;
      const base = W(0.72 + Math.sin(sp) * 0.06, 2.84, 0.46);
      const l = k === 0 || k === 4 ? 0.16 : 0.24;
      const tip: Vec3 = [base[0] + Math.sin(sp) * l, base[1] + Math.cos(sp) * l, base[2] + 0.06];
      limb([base, [base[0] + Math.sin(sp) * l * 0.5, base[1] + Math.cos(sp) * l * 0.55, base[2] + 0.05], tip], 0.022, 0.012, skin);
      limb([tip, [tip[0] + Math.sin(sp) * 0.07, tip[1] + Math.cos(sp) * 0.06 - 0.02, tip[2] + 0.02]], 0.012, 0.004, () => palette.pupil);
    }
    const armEnd = splats.length;
    // convert to witch-local coordinates and remember who moves how
    sync();
    for (let i = from; i < splats.length; i++) {
      const s = splats[i]!;
      const local = w2l(s.position);
      const head = local[1] > 2.0 && local[2] > -0.35 ? 1 : 0;
      const tip = i >= hatFrom && local[1] > 3.2 ? (local[1] - 3.2) / 0.6 : 0;
      const cast = i >= armFrom && i < armEnd ? Math.max(0, (local[1] - 1.95) / 0.9) : 0;
      meta[i]!.m = { kind: "witch", local, head: head || (i >= hatFrom && i < armFrom ? 1 : 0), tip, cast };
    }
  });
  // the stirring arm and the long ladle: a little rig solved fresh each frame
  section("witch", () => {
    const from = splats.length;
    for (let i = 0; i < 900; i++) {
      const f = rng.next();
      const sleeve = f < 0.72;
      const r = sleeve ? 0.11 + (f / 0.72) * 0.11 : f > 0.94 ? 0.065 : 0.045;
      const u = rng.onSphere();
      const off: Vec3 = [u[0] * r, u[1] * r, u[2] * r];
      const band = shadeBand(u);
      put([0, 0, 0], sleeve ? 0.055 : 0.03, sleeve ? CLOTH[Math.min(3, band)]! : SKIN[Math.min(3, band + 1)]!);
      sync();
      meta[splats.length - 1]!.m = { kind: "stir", part: "arm", f, off };
    }
    for (let i = 0; i < 420; i++) {
      const f = rng.next();
      const bowl = i < 120;
      const u = rng.onSphere();
      const r = bowl ? 0.13 : 0.035;
      const off: Vec3 = bowl ? [u[0] * r, Math.min(0, u[1]) * r, u[2] * r] : [u[0] * r, u[1] * r, u[2] * r];
      put([0, 0, 0], bowl ? 0.035 : 0.03, bowl ? IRON_M : u[0] > 0 ? TIMBER[2]! : TIMBER[1]!);
      sync();
      meta[splats.length - 1]!.m = { kind: "stir", part: "ladle", f: bowl ? 0 : f, off };
    }
    for (let i = from; i < splats.length; i++) splats[i] = { ...splats[i]!, position: placeStir(meta[i]!.m as Extract<Motion, { kind: "stir" }>, 0) };
  });
  // spell sparks crackling round the raised hand
  section("fx", () => {
    for (let i = 0; i < 70; i++) {
      put([0, 0, 0], rng.range(0.02, 0.045), [G3, BONE, GOLD, G2][i % 4]!);
      sync();
      meta[splats.length - 1]!.m = { kind: "spell", phase: rng.next(), r: rng.range(0.08, 0.45), tilt: rng.range(-1, 1) };
    }
  });

  // ================= MOONLIGHT: bake cast shadows from the moon onto every receiver
  sync();
  // rest pose: only the bats were built in local space, everything else already sits where it starts
  const posed0 = splats.map((s, i) => {
    const m = meta[i]!.m;
    return m?.kind === "bat" ? { ...s, position: placeBat(m, 0) } : m?.kind === "witch" ? { ...s, position: placeWitch(m, 0) } : s;
  });
  const moonCasters: Occluder[] = [];
  posed0.forEach((s, i) => {
    const r = meta[i]!.role;
    if (r === "house" || r === "prop" || r === "witch" || r === "fire") moonCasters.push({ position: s.position, radius: Math.max(s.scale[0], s.scale[1], s.scale[2]) * 0.9 });
  });
  const inMoonShadow = directionalShadow(moonCasters, MOON_DIR, 0.055, 0.16);
  return posed0.map((s, i) => {
    const mt = meta[i]!;
    let out = s;
    if (mt.m?.kind === "lit") {
      const moon = dot(mt.m.n, MOON_DIR) > 0.08 && !inMoonShadow(s.position) ? 1 : 0;
      mt.m = { ...mt.m, moon };
      out = { ...s, color: mt.m.mat[Math.max(0, moon - (mt.m.dark ? 1 : 0))]! };
    }
    META.set(out, mt);
    return out;
  });
}

function placeWitch(m: Extract<Motion, { kind: "witch" }>, t: number): Vec3 {
  const [x, y, z] = m.local;
  const a = sway(t);
  const c = cackle(t) * m.head;
  const lift = castLift(t) * m.cast;
  const tip = m.tip * Math.sin(t * 1.7) * 0.1;
  const k = WITCH_SCALE;
  const lx = x * Math.cos(a) - y * Math.sin(a) + tip;
  const ly = x * Math.sin(a) + y * Math.cos(a) + c * 0.04 + lift * 0.12;
  return [WITCH[0] + lx * k, WITCH[1] + ly * k, WITCH[2] + (z + c * 0.025 + lift * 0.05) * k];
}

/** Two-bone arm: the ladle tip circles the brew, the hand follows, the elbow splits the difference. */
function placeStir(m: Extract<Motion, { kind: "stir" }>, t: number): Vec3 {
  const a = t * 1.5;
  const T: Vec3 = [CAULDRON[0] + Math.cos(a) * 0.26, 1.3, CAULDRON[2] + Math.sin(a) * 0.26];
  const D: Vec3 = [-0.45, 1.05, -0.8];
  const H = add3(T, D);
  if (m.part === "ladle") return add3(lerp3(T, add3(T, D, 1.3), m.f), m.off);
  const S = placeWitch({ kind: "witch", local: SHOULDER, head: 0, tip: 0, cast: 0 }, t);
  const E = add3(lerp3(S, H, 0.5), [-0.2, -0.16, 0.06]);
  const p = m.f < 0.5 ? lerp3(S, E, m.f * 2) : lerp3(E, H, (m.f - 0.5) * 2);
  return add3(p, m.off);
}

function placeBat(m: Extract<Motion, { kind: "bat" }>, t: number): Vec3 {
  const a = m.phase + t * m.speed;
  const cx = BAT_ORBIT[0] + Math.cos(a) * m.r;
  const cz = BAT_ORBIT[2] + Math.sin(a) * m.r * 0.6;
  const cy = BAT_ORBIT[1] + m.h + Math.sin(t * 2.1 + m.phase * 3) * 0.3;
  const dir = Math.sign(m.speed);
  const [hx0, hz0] = [-Math.sin(a) * dir, Math.cos(a) * 0.6 * dir];
  const hl = Math.hypot(hx0, hz0) || 1;
  const [hx, hz] = [hx0 / hl, hz0 / hl];
  const [lx, ly, lz] = m.local;
  const flap = m.wing > 0 ? Math.sin(t * 14 + m.phase * 5) * 0.6 * m.wing : 0;
  return [cx + lx * hx - lz * hz, cy + ly + flap, cz + lx * hz + lz * hx];
}

/** Everything that moves, as a pure function of t. */
function place(s: Splat, m: Motion | undefined, t: number): Splat {
  if (!m) return s;
  const [x, y, z] = s.position;
  switch (m.kind) {
    case "lit":
      return s;
    case "glow": {
      const f = Math.sin(t * 11 + m.w * 17) + Math.sin(t * 6.3 + m.w * 5) + Math.sin(t * 2.9);
      return f > 1.4 ? { ...s, color: m.dim } : s;
    }
    case "flame": {
      const a = fract(t * 1.6 + m.w);
      const wob = Math.sin(t * 7 + m.w * 20) * 0.06;
      const s0 = 0.1 * (1 - a * 0.8);
      const color = a < 0.3 ? m.cols[0] : a < 0.65 ? m.cols[1] : m.cols[2];
      return { ...s, position: [m.base[0] + wob * a, m.base[1] + a * m.h, m.base[2] + wob * 0.6 * a], scale: [s0, s0 * 2.2, s0], opacity: 0.95 * Math.min(1, (1 - a) * 2.5), color };
    }
    case "ember": {
      const a = fract(t * 0.35 + m.w);
      return { ...s, position: [m.base[0] + Math.sin(t * 2 + m.w * 9) * 0.3 * a + a * 0.4, m.base[1] + a * 4.2, m.base[2] + Math.cos(t * 1.7 + m.w * 7) * 0.3 * a], opacity: a > 0.85 || (t * 7 + m.w * 30) % 1 < 0.2 ? 0 : 1 };
    }
    case "bubble": {
      const a = fract(t * 0.7 + m.w);
      const r = 0.02 + a * 0.08;
      return { ...s, scale: [r, r * 0.8, r], position: [x, 1.36 + a * 0.05, z], opacity: a > 0.9 ? 0 : 0.95 };
    }
    case "steam": {
      const a = fract(t * 0.22 + m.phase);
      const ang = m.phase * Math.PI * 2 * 7 + t * 0.9 + a * 4;
      const r = 0.12 + a * m.r * 0.6;
      const sz = (0.035 + a * 0.08) * m.size;
      const color = a < 0.2 ? m.cols[0] : a < 0.55 ? m.cols[1] : m.cols[2];
      return { ...s, color, position: [CAULDRON[0] + Math.cos(ang) * r + a * a * 1.6, 1.45 + a * 1.3, CAULDRON[2] + Math.sin(ang) * r * 0.7 + a * 0.5], scale: [sz, sz, sz], opacity: 0.85 * Math.min(1, a * 8) * (1 - a) ** 2 };
    }
    case "smoke": {
      const a = fract(t * 0.12 + m.phase);
      const sz = 0.07 + a * 0.18;
      return { ...s, position: [CHIMNEY_TOP[0] - 0.3 + a * 2.2 + Math.sin(t * 0.8 + m.r * 9) * 0.2 * a, CHIMNEY_TOP[1] + 0.2 + a * 2.6, CHIMNEY_TOP[2] + (m.r - 0.5) * a * 1.2], scale: [sz, sz * 0.8, sz], opacity: 0.5 * (1 - a) };
    }
    case "witch":
      return { ...s, position: placeWitch(m, t) };
    case "stir":
      return { ...s, position: placeStir(m, t) };
    case "spell": {
      const hand = placeWitch({ kind: "witch", local: [0.72, 3.0, 0.5], head: 0, tip: 0, cast: 1 }, t);
      const a = t * (2 + m.r * 3) + m.phase * Math.PI * 2;
      const pulse = 0.8 + 0.4 * Math.sin(t * 3 + m.phase * 9);
      const twinkle = fract(t * 2.3 + m.phase * 7) < 0.3;
      return { ...s, position: [hand[0] + Math.cos(a) * m.r * pulse, hand[1] + Math.sin(a) * m.r * m.tilt * pulse + m.r * 0.5, hand[2] + Math.sin(a) * m.r * pulse], opacity: twinkle ? 0 : 1 };
    }
    case "tail": {
      const k = m.f * m.f;
      return { ...s, position: [x + Math.sin(t * 1.8 - m.f * 2.5) * 0.25 * k, y + Math.sin(t * 1.1) * 0.06 * k, z + Math.cos(t * 1.8 - m.f * 2.5) * 0.12 * k] };
    }
    case "blink":
      return (t + m.w) % m.period < 0.16 ? { ...s, opacity: 0 } : s;
    case "swing": {
      const ang = Math.sin(t * 1.3 + m.w * 6) * 0.22;
      const ang2 = Math.cos(t * 0.9 + m.w * 4) * 0.15;
      const [lx, ly, lz] = m.local;
      return { ...s, position: [m.pivot[0] + lx * Math.cos(ang) - ly * Math.sin(ang), m.pivot[1] + lx * Math.sin(ang) + ly * Math.cos(ang) * Math.cos(ang2), m.pivot[2] + lz + ly * Math.sin(ang2)] };
    }
    case "bat":
      return { ...s, position: placeBat(m, t) };
    case "fog": {
      const nx = ((((x + 6 + t * 0.25 * m.speed) % 12) + 12) % 12) - 6;
      const fade = Math.min(1, (6 - Math.abs(nx)) / 1.4);
      return { ...s, position: [nx, y + Math.sin(t * 0.8 + m.w * 6) * 0.05, z], opacity: s.opacity * Math.max(0, fade) };
    }
    case "firefly": {
      const a = t * 0.7 + m.w * 9;
      const on = Math.sin(t * 1.9 + m.w * 13) > -0.2;
      return { ...s, position: [x + Math.sin(a) * 0.5, y + Math.sin(a * 1.6) * 0.3, z + Math.cos(a * 0.8) * 0.4], opacity: on ? s.opacity : 0 };
    }
  }
}

// ---- firelight with real cast shadows, rebuilt each frame because the witch keeps moving
interface FireCache {
  readonly base: PointShadow; // static occluders, stamped once
  readonly moving: readonly number[];
  readonly receivers: readonly { i: number; cell: number; dist: number; k: number }[];
}
const FIRE_CACHE = new WeakMap<readonly Splat[], FireCache>();
const occluderRadius = (s: Splat) => Math.max(s.scale[0], s.scale[1], s.scale[2]) * 0.85;

function fireCache(splats: readonly Splat[]): FireCache {
  const hit = FIRE_CACHE.get(splats);
  if (hit) return hit;
  const base = createPointShadow(FIRE_LIGHT, 200);
  const moving: number[] = [];
  const receivers: { i: number; cell: number; dist: number; k: number }[] = [];
  splats.forEach((s, i) => {
    const mt = META.get(s);
    if (!mt) return;
    if (mt.m?.kind === "lit") {
      const d = sub(FIRE_LIGHT, s.position);
      const dist = len(d);
      const lam = dot(mt.m.n, [d[0] / dist, d[1] / dist, d[2] / dist]);
      const k = Math.max(0, lam) ** 0.6 * Math.max(0, 1 - dist / FIRE_R);
      if (k * 1.25 > 0.14) receivers.push({ i, cell: pointCell(base, s.position).cell, dist, k });
      return;
    }
    if (mt.role !== "prop" && mt.role !== "witch") return;
    if (len(sub(s.position, FIRE_LIGHT)) > FIRE_R) return;
    if (mt.m && (mt.m.kind === "witch" || mt.m.kind === "stir" || mt.m.kind === "tail" || mt.m.kind === "swing")) moving.push(i);
    else stampPoint(base, s.position, occluderRadius(s));
  });
  const c = { base, moving, receivers };
  FIRE_CACHE.set(splats, c);
  return c;
}

/** The brew bubbles, the witch stirs and cackles, and the fire throws her shadow huge across the cottage. */
export function poseWitch(splats: readonly Splat[], t: number): Splat[] {
  const posed = splats.map((s) => place(s, META.get(s)?.m, t));
  const cache = fireCache(splats);
  const map = clonePointShadow(cache.base);
  for (const i of cache.moving) stampPoint(map, posed[i]!.position, occluderRadius(posed[i]!));
  const fl = flicker(t);
  for (const r of cache.receivers) {
    const level = r.k * fl;
    if (level < 0.14) continue;
    if (map.depth[r.cell]! < r.dist - SHADOW_BIAS) continue; // something stands between it and the fire
    const s = posed[r.i]!;
    const m = META.get(splats[r.i]!)!.m as Extract<Motion, { kind: "lit" }>;
    const idx = Math.min(m.mat.length - 1, level > 0.42 ? 3 : 2) - (m.dark ? 1 : 0);
    posed[r.i] = { ...s, color: m.mat[Math.max(m.moon, idx)]! };
  }
  return posed;
}
