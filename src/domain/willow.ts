import { hex, ramp, type Palette, type Rgb } from "@domain/palette";
import { createRng } from "@domain/rng";
import { createSculptor, type ColorFn } from "@domain/sculpt";
import { directionalShadow, type Occluder } from "@domain/shadow";
import { quatAxis, quatMirrorY, quatMul, type Quat, type Splat } from "@domain/splat";
import { cross, dot, normalize, type Vec3 } from "@domain/vec3";

/**
 * Willow Pond: the showcase for oriented splats and big scenes. A floating meadow island where ~50k blades
 * of grass sway in travelling gusts, a weeping willow hangs ~20k leaf strokes on a few hundred strands and
 * throws a dappled shadow, and a grey heron, laid feather by feather out of strokes, stands in a pond that
 * reflects it, then lunges.
 *
 * body/belly/plate = the heron's slate back, pale breast and neck, yellow beak, legs and eye; extras are scenery:
 * [grass x4, willow x3, bark x2, water x3, earth x2, stone x2, reed x2, cattail, lily x2, petal x3, glow, core]
 */
interface Scenery {
  grass: string[];
  willow: string[];
  bark: string[];
  water: string[];
  earth: string[];
  stone: string[];
  reed: string[];
  cattail: string;
  lily: string[];
  petal: string[];
  glow: string;
  core: string;
}
const pondPalette = (name: string, heron: { body: string[]; belly: string[]; plate: string[] }, sc: Scenery, outline = "#14121a"): Palette => ({
  name,
  body: ramp(...heron.body),
  belly: ramp(...heron.belly),
  plate: ramp(...heron.plate),
  outline: hex(outline),
  eyeWhite: hex("#fffbe8"),
  pupil: hex("#0c0a10"),
  extras: [sc.grass, sc.willow, sc.bark, sc.water, sc.earth, sc.stone, sc.reed, [sc.cattail], sc.lily, sc.petal, [sc.glow, sc.core]].flatMap((r) => ramp(...r)),
});

const GREY_HERON = { body: ["#3a4050", "#606878", "#8e96a4", "#c4cad2"], belly: ["#9aa0a6", "#c6cacc", "#e6e8e8", "#ffffff"], plate: ["#7a5410", "#b8861a", "#e8b838", "#ffe680"] };
const SOIL = { bark: ["#3a2a20", "#6a5038"], earth: ["#3a2618", "#6a4428"], stone: ["#5a5650", "#8e8a80"], cattail: "#5a3418" };

export const WILLOW_PALETTES: readonly Palette[] = [
  pondPalette("spring", GREY_HERON, {
    ...SOIL,
    grass: ["#1f3a1c", "#2f5a24", "#4f8a32", "#8cc24a"],
    willow: ["#3a6a2a", "#6aa040", "#b4d870"],
    water: ["#1c3a58", "#3a6c8c", "#9cd0e0"],
    reed: ["#5a6a2a", "#9aa84a"],
    lily: ["#2a5a2c", "#5c9a40"],
    petal: ["#c0507a", "#f08cb0", "#ffe0ea"],
    glow: "#d8f070",
    core: "#ffffc0",
  }),
  pondPalette("autumn", GREY_HERON, {
    ...SOIL,
    grass: ["#3a2a14", "#6a4a1c", "#a8762a", "#e0b04a"],
    willow: ["#7a5a14", "#c8961e", "#f4d04a"],
    water: ["#1a2c40", "#3a5470", "#a0b8c8"],
    reed: ["#6a4a1a", "#b08a3a"],
    lily: ["#4a4a1c", "#8a7a2a"],
    petal: ["#8a2a1a", "#d0502a", "#ffa070"],
    glow: "#ffd060",
    core: "#fff0c0",
  }),
  pondPalette(
    "moonlit",
    { body: ["#1e2230", "#363c50", "#585e78", "#8a90a8"], belly: ["#5e6478", "#8a90a6", "#b6bcd0", "#e0e4f0"], plate: ["#5a4418", "#8a6a24", "#c09a3a", "#f0d070"] },
    {
      grass: ["#0c1a1c", "#14302e", "#245046", "#3e7a62"],
      willow: ["#14363a", "#2a5e5a", "#5a9a88"],
      bark: ["#16141c", "#2e2a34"],
      water: ["#0a1428", "#1a3456", "#6a9ac8"],
      earth: ["#1a1418", "#2e2428"],
      stone: ["#2a2c34", "#4a4e5a"],
      reed: ["#1e3428", "#3a5a40"],
      cattail: "#2a1c18",
      lily: ["#123020", "#24503a"],
      petal: ["#5a4a9a", "#9a8ae0", "#e0dcff"],
      glow: "#b0ff70",
      core: "#f4ffd0",
    },
    "#06060c",
  ),
];

export const WILLOW_VIEW = { target: [0, 0.9, 0] as Vec3, span: 11, pitch: 0.42 };

// rig groups; a reflection is its original's group + MIRROR
const STILL = 0;
const GRASS = 1;
const LEAF = 2;
const REED = 3;
const NECK = 4;
const HEAD = 5;
const FLY = 6;
const RIPPLE = 7;
const PAD = 8;
const MIRROR = 100;

const ISLAND = 4.6;
const DEPTH = 3;
const POND: Vec3 = [-0.6, 0, 0.9];
const WILLOW: Vec3 = [2.4, 0, -2.0];
const HERON: Vec3 = [-1.0, 0, 1.0];
const HERON_YAW = -0.5;
const FLIES = 46;
/** Sunlight from the right and above, so the willow's shadow falls across the meadow beside it. */
const SUN = normalize([0.8, 0.75, 0.15]);

const fract = (x: number) => x - Math.floor(x);
const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};
const band = (n: Vec3): number => {
  const l = dot(n, SUN);
  return l < -0.15 ? 0 : l < 0.25 ? 1 : l < 0.65 ? 2 : 3;
};
const clamp = (v: number, hi: number) => Math.max(0, Math.min(hi, v));
const rotY = (v: Vec3, a: number): Vec3 => [v[0] * Math.cos(a) + v[2] * Math.sin(a), v[1], -v[0] * Math.sin(a) + v[2] * Math.cos(a)];
/** Heron space (x forward, y up, standing at the origin) to the world. */
const HERON_SCALE = 1.45;
const heronToWorld = (p: Vec3): Vec3 => {
  const r = rotY([p[0] * HERON_SCALE, p[1] * HERON_SCALE, p[2] * HERON_SCALE], HERON_YAW);
  return [HERON[0] + r[0], r[1], HERON[2] + r[2]];
};
const rotZ = (v: Vec3, a: number): Vec3 => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];

/** <1 inside the pond, whose shore wobbles. */
function pondF(x: number, z: number): number {
  const dx = (x - POND[0]) / 2.6;
  const dz = (z - POND[2]) / 1.8;
  const th = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) / (1 + 0.08 * Math.sin(3 * th) + 0.05 * Math.sin(5 * th + 1));
}
const islandEdge = (th: number) => ISLAND * (1 + 0.04 * Math.sin(5 * th) + 0.03 * Math.sin(9 * th + 2));
/** Gusts that roll across the island: the same everywhere along a wavefront, so the meadow ripples. */
const wind = (x: number, z: number, t: number) => 0.6 * Math.sin(t * 1.3 + x * 0.55 + z * 0.35) + 0.4 * Math.sin(t * 2.1 - x * 0.9 + z * 1.1) + 0.3;
const WIND_DIR = normalize([1, 0, 0.35]);

/** Heron neck spine: a cubic S-curve from the shoulders (s = 0) to the back of the head (s = 1). */
function neck(s: number): Vec3 {
  const P: Vec3[] = [[0.3, 1.4, 0], [0.58, 1.62, 0], [0.12, 1.98, 0], [0.46, 2.2, 0]];
  const u = 1 - s;
  const w = [u * u * u, 3 * u * u * s, 3 * u * s * s, s * s * s];
  return [0, 1, 2].map((i) => P.reduce((acc, p, k) => acc + p[i]! * w[k]!, 0)) as unknown as Vec3;
}
const HEAD_PIVOT: Vec3 = [0.5, 2.22, 0];
/** Heron-space offset of the head, and its nod: idle, cock back, lunge at the water, hold, recover. */
function strike(t: number): { off: Vec3; tilt: number } {
  const f = fract(t / 8);
  const idle: Vec3 = [0, 0.015 * Math.sin(t * 2), 0];
  const back: Vec3 = [-0.12, -0.05, 0];
  const lunge: Vec3 = [0.55, -1.6, 0];
  const mix = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  if (f < 0.55) return { off: idle, tilt: 0 };
  if (f < 0.75) return { off: mix(idle, back, smooth((f - 0.55) / 0.2)), tilt: 0.15 * smooth((f - 0.55) / 0.2) };
  if (f < 0.8) {
    const k = smooth((f - 0.75) / 0.05);
    return { off: mix(back, lunge, k), tilt: 0.15 - 1.15 * k };
  }
  if (f < 0.88) return { off: lunge, tilt: -1 };
  const k = smooth((f - 0.88) / 0.12);
  return { off: mix(lunge, idle, k), tilt: -1 + k };
}

export function buildWillow(seed: number, palette: Palette): Splat[] {
  const rng = createRng(seed + 31000);
  const { splats, limb, dot: blob, stroke, setDensity } = createSculptor(rng, 120);
  const X = palette.extras;
  const GRASS_C = X.slice(0, 4);
  const LEAF_C = X.slice(4, 7);
  const BARK = X.slice(7, 9);
  const WATER = X.slice(9, 12);
  const EARTH = X.slice(12, 14);
  const STONE = X.slice(14, 16);
  const REED_C = X.slice(16, 18);
  const CATTAIL = X[18]!;
  const LILY = X.slice(19, 21);
  const PETAL = X.slice(21, 24);
  const [GLOW, CORE] = [X[24]!, X[25]!];
  const { body: SLATE, belly: PALE, plate: GOLD, pupil: INK } = palette;
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(rng.next() * xs.length)]!;
  const up: Vec3 = [0, 1, 0];

  // ---- Willow: trunk, root flares and boughs as sphere chains, then hanging strands of leaf strokes.
  const willowFrom = splats.length;
  setDensity(130);
  const bark: ColorFn = (n, _p, b) => BARK[b >= 2 ? 1 : 0]!;
  const W = (dx: number, y: number, dz: number): Vec3 => [WILLOW[0] + dx, y, WILLOW[2] + dz];
  limb([W(0, -0.05, 0), W(0.12, 1, 0.05), W(-0.06, 2, 0.1), W(0.08, 2.9, 0)], 0.36, 0.2, bark);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2 + rng.range(-0.3, 0.3);
    limb([W(0, 0.45, 0), W(Math.cos(a) * 0.45, 0.12, Math.sin(a) * 0.45), W(Math.cos(a) * 0.75, -0.02, Math.sin(a) * 0.75)], 0.17, 0.05, bark);
  }
  const DOME: Vec3 = W(0, 3.55, 0);
  const DOME_R: Vec3 = [1.8, 0.95, 1.7];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const r = rng.range(0.9, 1.5);
    limb([W(0.08, 2.8, 0), W(Math.cos(a) * r * 0.5, 3.35, Math.sin(a) * r * 0.5), W(Math.cos(a) * r, rng.range(3.7, 4.2), Math.sin(a) * r)], 0.13, 0.04, bark);
  }
  const leafColour = (n: Vec3, lift: number): Rgb => {
    let b = band(n) + lift;
    const r = rng.next();
    if (r < 0.15) b++;
    else if (r < 0.3) b--;
    return LEAF_C[clamp(b - 1, 2)]!;
  };
  for (let k = 0; k < 300; k++) {
    let u = rng.onSphere();
    if (u[1] < -0.15) u = [u[0], -u[1], u[2]];
    const p: Vec3 = [DOME[0] + u[0] * DOME_R[0], DOME[1] + u[1] * DOME_R[1], DOME[2] + u[2] * DOME_R[2]];
    const out = normalize([u[0], 0, u[2]]);
    const side = cross(out, up);
    const end = rng.range(0.35, 1.4) + (1 - Math.hypot(u[0], u[2])) * 1.2;
    const length = p[1] - end;
    const reach = rng.range(0.25, 0.55);
    const at = (f: number): Vec3 => {
      const o = reach * (1 - (1 - Math.min(1, f * 1.6)) ** 3);
      return [p[0] + out[0] * o, p[1] + 0.12 * Math.sin(Math.PI * Math.min(1, f * 3)) - length * f ** 1.15, p[2] + out[2] * o];
    };
    const segs = 12;
    for (let i = 0; i < segs; i++) stroke(at(i / segs), at((i + 1) / segs), 0.008, LEAF_C[0]!, { rig: { group: LEAF, weight: (i + 0.5) / segs } });
    const facing = normalize([out[0], 0.35, out[2]]);
    const lift = u[1] > 0.4 ? 1 : 0;
    for (let d = 0.02, alt = 1; d < length; d += 0.045, alt = -alt) {
      const f = d / length;
      const a = at(f);
      const j = rng.onSphere();
      const dir = normalize([-0.0 + out[0] * 0.45 + side[0] * 0.5 * alt + j[0] * 0.35, -0.75 + j[1] * 0.3, out[2] * 0.45 + side[2] * 0.5 * alt + j[2] * 0.35]);
      const L = rng.range(0.09, 0.14);
      stroke(a, [a[0] + dir[0] * L, a[1] + dir[1] * L, a[2] + dir[2] * L], 0.016, leafColour(facing, lift - (f > 0.8 ? 1 : 0)), { flat: 0.9, face: facing, rig: { group: LEAF, weight: f } });
    }
  }
  // a leafy crown over the dome, so the strands don't hang from bare air
  for (let k = 0; k < 5500; k++) {
    let u = rng.onSphere();
    if (u[1] < 0) u = [u[0], -u[1], u[2]];
    const k2 = rng.range(0.9, 1.05);
    const p: Vec3 = [DOME[0] + u[0] * DOME_R[0] * k2, DOME[1] + u[1] * DOME_R[1] * k2 + 0.05, DOME[2] + u[2] * DOME_R[2] * k2];
    const n = normalize([u[0] / DOME_R[0], u[1] / DOME_R[1], u[2] / DOME_R[2]]);
    const j = rng.onSphere();
    const dir = normalize([n[0] * 0.5 + j[0] * 0.5, -0.6 + j[1] * 0.3, n[2] * 0.5 + j[2] * 0.5]);
    stroke(p, [p[0] + dir[0] * 0.12, p[1] + dir[1] * 0.12, p[2] + dir[2] * 0.12], 0.017, leafColour(n, 0), { flat: 0.9, face: n, rig: { group: LEAF, weight: 0.04 } });
  }
  const willowTo = splats.length;

  // ---- Heron, in its own space, then placed. Every feather is one stroke lying flat on the body.
  const heronFrom = splats.length;
  const H = heronToWorld;
  const HN = (n: Vec3) => rotY(n, HERON_YAW);
  const feather = (p: Vec3, dir: Vec3, n: Vec3, L: number, w: number, c: Rgb, rig = { group: STILL, weight: 0 }) =>
    stroke(H([p[0] - dir[0] * L * 0.25 + n[0] * 0.008, p[1] - dir[1] * L * 0.25 + n[1] * 0.008, p[2] - dir[2] * L * 0.25 + n[2] * 0.008]), H([p[0] + dir[0] * L * 0.75, p[1] + dir[1] * L * 0.75, p[2] + dir[2] * L * 0.75]), w, c, { flat: 1, face: HN(n), rig });
  // body: a tilted egg, filled with soft down, then shingled with feathers pointing to the tail
  const BODY: Vec3 = [0, 1.25, 0];
  const BODY_R: Vec3 = [0.42, 0.24, 0.22];
  const TILT = 0.35;
  const bodyPoint = (u: Vec3, k = 1) => {
    const lp = rotZ([u[0] * BODY_R[0] * k, u[1] * BODY_R[1] * k, u[2] * BODY_R[2] * k], TILT);
    return { p: [BODY[0] + lp[0], BODY[1] + lp[1], BODY[2] + lp[2]] as Vec3, n: rotZ(normalize([u[0] / BODY_R[0], u[1] / BODY_R[1], u[2] / BODY_R[2]]), TILT), u };
  };
  for (let k = 0; k < 700; k++) {
    const { p, n } = bodyPoint(rng.onSphere(), rng.range(0.85, 0.97));
    blob(H(p), 0.05, (n[1] < -0.3 ? PALE : SLATE)[clamp(band(HN(n)), 3)]!, { opacity: 0.95 });
  }
  const tailward = rotZ([-1, -0.12, 0], TILT);
  for (let k = 0; k < 1100; k++) {
    const { p, n, u } = bodyPoint(rng.onSphere());
    const t = normalize([tailward[0] - dot(tailward, n) * n[0], tailward[1] - dot(tailward, n) * n[1], tailward[2] - dot(tailward, n) * n[2]]);
    const b = band(HN(n));
    const belly = u[1] < -0.35;
    const wing = !belly && Math.abs(u[2]) > 0.5;
    const c = belly ? PALE[clamp(b, 3)]! : wing ? SLATE[clamp(b - 1, 3)]! : SLATE[clamp(b, 3)]!;
    feather(p, t, n, belly ? 0.1 : wing ? 0.17 : 0.13, belly ? 0.028 : 0.036, c);
  }
  // long dark flight feathers folded over the tail, and a short grey tail
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const y = 1.32 - i * 0.02;
      const a: Vec3 = [-0.1 - i * 0.02, y, sz * 0.2];
      const b: Vec3 = [-0.6 - i * 0.012, y - 0.2 - i * 0.012, sz * (0.15 - i * 0.005)];
      stroke(H(a), H(b), 0.022, i < 2 ? INK : SLATE[i < 5 ? 0 : 1]!, { flat: 1, face: HN([0, 0.3, sz]) });
    }
  }
  for (let i = 0; i < 7; i++) stroke(H([-0.35, 1.1, (i - 3) * 0.03]), H([-0.58, 1.02, (i - 3) * 0.035]), 0.03, SLATE[1]!, { flat: 1, face: HN(up) });
  // neck: a ring of down, then feathers pointing back down the neck; black streaks down the throat
  const neckR = (s: number) => 0.062 - 0.024 * s;
  for (let s = 0; s <= 1.0001; s += 0.02) {
    const c = neck(s);
    const tan = normalize([neck(Math.min(1, s + 0.01))[0] - neck(Math.max(0, s - 0.01))[0], neck(Math.min(1, s + 0.01))[1] - neck(Math.max(0, s - 0.01))[1], 0]);
    const side1: Vec3 = [0, 0, 1];
    const side2 = cross(tan, side1);
    const rig = { group: NECK, weight: s };
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + s * 7;
      const n: Vec3 = [side1[0] * Math.cos(a) + side2[0] * Math.sin(a), side1[1] * Math.cos(a) + side2[1] * Math.sin(a), side1[2] * Math.cos(a) + side2[2] * Math.sin(a)];
      const r = neckR(s);
      const p: Vec3 = [c[0] + n[0] * r * 0.85, c[1] + n[1] * r * 0.85, c[2] + n[2] * r * 0.85];
      const front = n[0] > 0.3;
      const colour = (front ? PALE : s > 0.25 ? PALE : SLATE)[clamp(band(HN(n)) + (front ? 0 : -1), 3)]!;
      blob(H(p), 0.032, colour, { rig });
      if (i % 2 === 0) feather([p[0] + n[0] * r * 0.15, p[1] + n[1] * r * 0.15, p[2] + n[2] * r * 0.15], [-tan[0], -tan[1], -tan[2]], n, 0.07, 0.022, colour, rig);
    }
    if (s > 0.2 && s < 0.85 && Math.round(s * 50) % 2 === 0) {
      const n = normalize([-side2[0], -side2[1], 0]);
      const front: Vec3 = n[0] > 0 ? n : [-n[0], -n[1], 0];
      blob(H([c[0] + front[0] * neckR(s), c[1] + front[1] * neckR(s), 0]), 0.012, INK, { rig });
    }
  }
  // breast plumes hanging from the base of the neck
  for (let i = 0; i < 12; i++) {
    const s = rng.range(0.08, 0.3);
    const c = neck(s);
    const z = rng.range(-0.05, 0.05);
    stroke(H([c[0] + 0.06, c[1], z]), H([c[0] + 0.14, c[1] - rng.range(0.28, 0.38), z * 1.6]), 0.012, PALE[3]!, { rig: { group: NECK, weight: s } });
  }
  // head, black brow stripe and crest plumes, yellow eye, dagger beak in segments (so it can turn as a whole)
  const headRig = { group: HEAD, weight: 1 };
  const HEADC: Vec3 = [0.52, 2.23, 0];
  for (let k = 0; k < 160; k++) {
    const u = rng.onSphere();
    const n = normalize([u[0] / 0.085, u[1] / 0.06, u[2] / 0.055]);
    blob(H([HEADC[0] + u[0] * 0.08, HEADC[1] + u[1] * 0.056, HEADC[2] + u[2] * 0.052]), 0.024, PALE[clamp(band(HN(n)) + 1, 3)]!, { rig: headRig });
  }
  for (const sz of [-1, 1]) {
    stroke(H([0.57, 2.272, sz * 0.035]), H([0.43, 2.27, sz * 0.03]), 0.014, INK, { rig: headRig });
    blob(H([0.565, 2.245, sz * 0.05]), 0.016, GOLD[3]!, { rig: headRig });
    blob(H([0.568, 2.245, sz * 0.058]), 0.007, INK, { rig: headRig });
  }
  stroke(H([0.46, 2.275, 0.01]), H([0.18, 2.18, 0.03]), 0.01, INK, { rig: headRig });
  stroke(H([0.46, 2.27, -0.01]), H([0.22, 2.15, -0.02]), 0.009, INK, { rig: headRig });
  const BEAK_A: Vec3 = [0.59, 2.222, 0];
  const BEAK_B: Vec3 = [0.97, 2.185, 0];
  for (let i = 0; i < 5; i++) {
    const at = (f: number): Vec3 => [BEAK_A[0] + (BEAK_B[0] - BEAK_A[0]) * f, BEAK_A[1] + (BEAK_B[1] - BEAK_A[1]) * f, 0];
    const w = 0.024 - i * 0.0035;
    stroke(H(at(i / 5)), H(at((i + 1) / 5)), w, GOLD[2]!, { flat: 0.4, face: HN([0, 0, 1]), rig: headRig });
    const top = (f: number): Vec3 => [at(f)[0], at(f)[1] + w * 0.5, 0];
    stroke(H(top(i / 5)), H(top((i + 1) / 5)), w * 0.4, GOLD[3]!, { rig: headRig });
  }
  // legs: thigh, backward-bending ankle, shank, spread toes
  const feet: Vec3[] = [];
  for (const sz of [-1, 1]) {
    const hip: Vec3 = [0.02, 1.08, sz * 0.07];
    const ankle: Vec3 = [-0.01, 0.56, sz * 0.078];
    const foot: Vec3 = [0.04, 0.0, sz * 0.085];
    stroke(H(hip), H(ankle), 0.024, GOLD[1]!);
    blob(H(ankle), 0.026, GOLD[1]!);
    stroke(H(ankle), H(foot), 0.02, GOLD[1]!);
    for (const toe of [[0.17, sz * 0.05], [0.16, 0], [0.13, -sz * 0.04], [-0.09, 0]] as const) stroke(H(foot), H([foot[0] + toe[0], 0, foot[2] + toe[1]]), 0.012, GOLD[0]!);
    feet.push(H(foot));
  }
  const heronTo = splats.length;

  // ---- Light: a shadow map of the willow and the heron, seen from the sun.
  const casters: Occluder[] = [];
  for (let i = willowFrom; i < willowTo; i++) casters.push({ position: splats[i]!.position, radius: Math.max(0.035, splats[i]!.scale[1] * 2) });
  for (let i = heronFrom; i < heronTo; i++) casters.push({ position: splats[i]!.position, radius: 0.04 });
  const inShadow = directionalShadow(casters, SUN, 0.05, 0.12);

  // ---- The island: turf on top, a tapering earth skirt with strata and stones, roots dangling below.
  for (let x = -ISLAND; x <= ISLAND; x += 0.09) {
    for (let z = -ISLAND; z <= ISLAND; z += 0.09) {
      const px = x + rng.range(-0.03, 0.03);
      const pz = z + rng.range(-0.03, 0.03);
      if (Math.hypot(px, pz) > islandEdge(Math.atan2(pz, px)) - 0.02) continue;
      const pf = pondF(px, pz);
      if (pf < 0.97) continue;
      const shade = inShadow([px, 0.02, pz]);
      const c = pf < 1.12 ? EARTH[shade ? 0 : 1]! : GRASS_C[shade ? 0 : rng.next() < 0.7 ? 0 : 1]!;
      splats.push({ position: [px, 0, pz], scale: [0.075, 0.02, 0.075], color: c, opacity: 1 });
    }
  }
  const skirtR = (y: number, th: number) => islandEdge(th) * (1 - 0.6 * (-y / DEPTH) ** 1.6);
  for (let y = -0.02; y > -DEPTH; y -= 0.1) {
    const r0 = skirtR(y, 0);
    const steps = Math.ceil((2 * Math.PI * r0) / 0.1);
    for (let i = 0; i < steps; i++) {
      const th = (i / steps) * Math.PI * 2 + rng.range(-0.01, 0.01);
      const r = skirtR(y, th);
      const n = normalize([Math.cos(th), 0.25, Math.sin(th)]);
      const lit = band(n) >= 2 ? 1 : 0;
      const strata = y + 0.08 * Math.sin(th * 3 + y * 2);
      const stone = rng.next() < 0.06 + (-y / DEPTH) * 0.3;
      const c = strata > -0.18 ? GRASS_C[lit]! : stone ? STONE[lit]! : strata > -0.9 || (strata < -1.3 && strata > -1.6) ? EARTH[lit]! : EARTH[0]!;
      splats.push({ position: [Math.cos(th) * r, y, Math.sin(th) * r], scale: [0.08, 0.08, 0.08], color: c, opacity: 1 });
    }
  }
  for (let r = 0; r < skirtR(-DEPTH, 0); r += 0.12) {
    const steps = Math.max(1, Math.ceil((2 * Math.PI * r) / 0.12));
    for (let i = 0; i < steps; i++) splats.push({ position: [Math.cos((i / steps) * 6.283) * r, -DEPTH, Math.sin((i / steps) * 6.283) * r], scale: [0.09, 0.05, 0.09], color: STONE[0]!, opacity: 1 });
  }
  for (let k = 0; k < 45; k++) {
    const th = rng.range(0, Math.PI * 2);
    const y0 = rng.range(-DEPTH * 0.9, -0.6);
    let p: Vec3 = [Math.cos(th) * skirtR(y0, th) * 0.97, y0, Math.sin(th) * skirtR(y0, th) * 0.97];
    for (let i = 0; i < 6; i++) {
      const q: Vec3 = [p[0] + Math.cos(th) * 0.05 + rng.range(-0.06, 0.06), p[1] - rng.range(0.12, 0.22), p[2] + Math.sin(th) * 0.05 + rng.range(-0.06, 0.06)];
      stroke(p, q, 0.02 - i * 0.0025, BARK[0]!);
      p = q;
    }
  }

  // ---- Pond: translucent water over the heron's and reeds' reflections, a dark deep below.
  for (let x = POND[0] - 2.8; x <= POND[0] + 2.8; x += 0.085) {
    for (let z = POND[2] - 2; z <= POND[2] + 2; z += 0.085) {
      const px = x + rng.range(-0.02, 0.02);
      const pz = z + rng.range(-0.02, 0.02);
      if (pondF(px, pz) > 1.02) continue;
      const c = inShadow([px, 0.01, pz]) ? WATER[0]! : WATER[1]!;
      splats.push({ position: [px, 0.012, pz], scale: [0.07, 0.008, 0.07], color: c, opacity: 0.32 });
    }
  }
  // sky glints: thin streaks lying on the water
  for (let k = 0; k < 90; k++) {
    const p: Vec3 = [POND[0] + rng.range(-2.4, 2.4), 0.016, POND[2] + rng.range(-1.6, 1.6)];
    const L = rng.range(0.12, 0.35);
    if (pondF(p[0] - L, p[2]) > 0.9 || pondF(p[0] + L, p[2]) > 0.9) continue;
    stroke([p[0] - L, p[1], p[2]], [p[0] + L, p[1], p[2]], 0.012, WATER[2]!, { flat: 1, face: up, opacity: 0.8, rig: { group: PAD, weight: 1 } });
  }
  for (let x = POND[0] - 4; x <= POND[0] + 4; x += 0.14) {
    for (let z = POND[2] - 4; z <= POND[2] + 3; z += 0.14) {
      if (Math.hypot(x, z) > skirtR(-2.4, Math.atan2(z, x)) - 0.1) continue;
      splats.push({ position: [x, -2.4, z], scale: [0.11, 0.04, 0.11], color: WATER[0]!, opacity: 1 });
    }
  }
  // lily pads (fans of flat strokes with a notch) and lotus flowers
  const pads: Vec3[] = [];
  for (let tries = 0; pads.length < 13 && tries < 400; tries++) {
    const p: Vec3 = [POND[0] + rng.range(-2, 2), 0.025, POND[2] + rng.range(-1.4, 1.4)];
    if (pondF(p[0], p[2]) > 0.8 || Math.hypot(p[0] - HERON[0], p[2] - HERON[2]) < 0.5 || pads.some((q) => Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.5)) continue;
    pads.push(p);
    const r = rng.range(0.16, 0.28);
    const notch = rng.range(0, Math.PI * 2);
    const shade = inShadow(p) ? 0 : 1;
    for (let i = 0; i < 16; i++) {
      const a = notch + 0.35 + (i / 16) * (Math.PI * 2 - 0.5);
      stroke(p, [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r], r * 0.26, LILY[(i % 3 === 0 ? 0 : 1) * shade]!, { flat: 1, face: up, rig: { group: PAD, weight: 1 } });
    }
  }
  for (const p of pads.slice(0, 4)) {
    for (const [count, rise, len, c] of [[10, 0.06, 0.15, PETAL[1]!], [7, 0.12, 0.11, PETAL[2]!], [5, 0.16, 0.07, PETAL[0]!]] as const) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + rise * 10;
        const out: Vec3 = [Math.cos(a), 0, Math.sin(a)];
        const base: Vec3 = [p[0] + out[0] * 0.02, p[1] + 0.02, p[2] + out[2] * 0.02];
        stroke(base, [base[0] + out[0] * len * 0.8, base[1] + rise + len * 0.3, base[2] + out[2] * len * 0.8], 0.032, c, { flat: 0.8, face: normalize([out[0], 0.6, out[2]]), rig: { group: PAD, weight: 1 } });
      }
    }
    blob([p[0], p[1] + 0.06, p[2]], 0.03, GLOW, { rig: { group: PAD, weight: 1 } });
  }

  // ---- Reeds and cattails, thickest along the far shore.
  const reedFrom = splats.length;
  for (let k = 0; k < 190; k++) {
    const th = rng.next() < 0.75 ? rng.range(Math.PI * 1.05, Math.PI * 1.95) : rng.range(0, Math.PI * 2);
    const rr = rng.range(0.9, 1.06);
    const shoreR = 1 + 0.08 * Math.sin(3 * th) + 0.05 * Math.sin(5 * th + 1);
    const b: Vec3 = [POND[0] + Math.cos(th) * 2.6 * rr * shoreR, 0, POND[2] + Math.sin(th) * 1.8 * rr * shoreR];
    if (Math.hypot(b[0] - HERON[0], b[2] - HERON[2]) < 0.45) continue;
    const h = rng.range(0.6, 1.4);
    const lean: Vec3 = [rng.range(-0.25, 0.25), 0, rng.range(-0.25, 0.25)];
    const at = (f: number): Vec3 => [b[0] + lean[0] * f * f, b[1] + h * f, b[2] + lean[2] * f * f];
    const c = inShadow(at(0.5)) ? REED_C[0]! : rng.next() < 0.4 ? GRASS_C[2]! : REED_C[rng.next() < 0.3 ? 0 : 1]!;
    for (let i = 0; i < 3; i++) stroke(at(i / 3), at((i + 1) / 3), 0.016 - i * 0.003, c, { rig: { group: REED, weight: (i + 0.5) / 3 } });
    if (rng.next() < 0.3) {
      const top = at(0.82);
      splats.push({ position: top, scale: [0.032, 0.11, 0.032], color: CATTAIL, opacity: 1, rig: { group: REED, weight: 0.82 } });
      stroke(at(0.92), at(1.05), 0.006, c, { rig: { group: REED, weight: 1 } });
    }
  }
  const reedTo = splats.length;

  // ---- Reflections: the heron and reeds mirrored under the water line.
  for (const [from, to] of [[heronFrom, heronTo], [reedFrom, reedTo]] as const) {
    for (let i = from; i < to; i++) {
      const s = splats[i]!;
      if (s.position[1] < 0) continue;
      const q = s.rotation;
      splats.push({
        ...s,
        position: [s.position[0], -s.position[1], s.position[2]],
        ...(q ? { rotation: quatMirrorY(q) } : {}),
        rig: { group: MIRROR + (s.rig?.group ?? STILL), weight: s.rig?.weight ?? 0 },
      });
    }
  }

  // ---- Meadow: grass blades in two bending segments, darker at the root, dark in the willow's shadow.
  let blades = 0;
  while (blades < 50000) {
    const r = Math.sqrt(rng.next()) * ISLAND;
    const th = rng.range(0, Math.PI * 2);
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (r > islandEdge(th) - 0.05 || pondF(x, z) < 1.04) continue;
    if (Math.hypot(x - WILLOW[0], z - WILLOW[2]) < 0.4) continue;
    blades++;
    const h = rng.range(0.12, 0.34) * (pondF(x, z) < 1.25 ? 1.4 : 1);
    const lean = rng.onSphere();
    const tip: Vec3 = [x + lean[0] * h * 0.35, h, z + lean[2] * h * 0.35];
    const mid: Vec3 = [x + lean[0] * h * 0.1, h * 0.55, z + lean[2] * h * 0.1];
    let b = 1 + (rng.next() < 0.3 ? 1 : 0) - (rng.next() < 0.15 ? 1 : 0);
    if (inShadow([x, 0.1, z])) b -= 2;
    const width = rng.range(0.009, 0.014);
    stroke([x, 0, z], mid, width, GRASS_C[clamp(b, 3)]!, { flat: 0.6, roll: th, rig: { group: GRASS, weight: 0.3 } });
    stroke(mid, tip, width * 0.75, GRASS_C[clamp(b + 1, 3)]!, { flat: 0.6, roll: th, rig: { group: GRASS, weight: 0.85 } });
  }
  // wildflowers: a stalk and five petal strokes facing the sky
  for (let k = 0; k < 600; k++) {
    const r = Math.sqrt(rng.next()) * (ISLAND - 0.2);
    const th = rng.range(0, Math.PI * 2);
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    if (pondF(x, z) < 1.1 || Math.hypot(x - WILLOW[0], z - WILLOW[2]) < 0.6) continue;
    const h = rng.range(0.25, 0.45);
    const head: Vec3 = [x, h, z];
    stroke([x, 0, z], head, 0.008, GRASS_C[2]!, { rig: { group: GRASS, weight: 0.6 } });
    const c = rng.next() < 0.3 ? GLOW : pick(PETAL.slice(1));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + k;
      stroke(head, [x + Math.cos(a) * 0.045, h + 0.008, z + Math.sin(a) * 0.045], 0.016, c, { flat: 1, face: up, rig: { group: GRASS, weight: 1 } });
    }
    blob([x, h + 0.01, z], 0.012, c === GLOW ? PETAL[0]! : GLOW, { rig: { group: GRASS, weight: 1 } });
  }

  // ---- Ripples around the heron's feet, and fireflies.
  for (const f of feet) {
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 26; i++) splats.push({ position: [f[0], 0.02, f[2]], scale: [0.025, 0.006, 0.025], color: WATER[2]!, opacity: 0.85, rig: { group: RIPPLE, weight: ring + i / 26 } });
    }
  }
  for (let k = 0; k < FLIES; k++) {
    const r = Math.sqrt(rng.next()) * (ISLAND - 0.6);
    const th = rng.range(0, Math.PI * 2);
    const p: Vec3 = [Math.cos(th) * r, rng.range(0.3, 2.6), Math.sin(th) * r];
    const rig = { group: FLY, weight: k / FLIES };
    blob(p, 0.07, GLOW, { opacity: 0.35, rig });
    blob(p, 0.018, CORE, { rig });
  }
  return splats;
}

export function poseWillow(splats: readonly Splat[], t: number): Splat[] {
  const { off, tilt } = strike(t);
  const offW = rotY([off[0] * HERON_SCALE, off[1] * HERON_SCALE, off[2] * HERON_SCALE], HERON_YAW);
  const pivotW = heronToWorld([HEAD_PIVOT[0] + off[0], HEAD_PIVOT[1] + off[1], HEAD_PIVOT[2] + off[2]]);
  const axis = rotY([0, 0, 1], HERON_YAW);
  const [ct, st] = [Math.cos(tilt), Math.sin(tilt)];
  const nod = quatAxis(axis, tilt);
  return splats.map((s) => {
    const rig = s.rig;
    if (!rig) return s;
    const mirror = rig.group >= MIRROR;
    const g = mirror ? rig.group - MIRROR : rig.group;
    let [x, y, z] = s.position;
    if (mirror) y = -y;
    let opacity = s.opacity;
    let rotation: Quat | undefined;
    const w = rig.weight;
    switch (g) {
      case GRASS:
      case REED: {
        const k = wind(x, z, t) * w * w * (g === GRASS ? 0.07 : 0.1);
        x += WIND_DIR[0] * k;
        z += WIND_DIR[2] * k;
        break;
      }
      case LEAF: {
        const k = wind(x, z, t * 0.8) * w ** 1.5 * 0.3;
        const flutter = 0.03 * Math.sin(t * 5 + x * 13 + y * 7) * w;
        x += WIND_DIR[0] * k + flutter;
        z += WIND_DIR[2] * k - flutter;
        break;
      }
      case NECK: {
        const k = w ** 1.7;
        x += offW[0] * k;
        y += offW[1] * k;
        z += offW[2] * k;
        break;
      }
      case HEAD: {
        // move with the neck's tip, then nod about the head (Rodrigues about the heron's side axis)
        x += offW[0];
        y += offW[1];
        z += offW[2];
        const v: Vec3 = [x - pivotW[0], y - pivotW[1], z - pivotW[2]];
        const c = cross(axis, v);
        const d = dot(axis, v) * (1 - ct);
        x = pivotW[0] + v[0] * ct + c[0] * st + axis[0] * d;
        y = pivotW[1] + v[1] * ct + c[1] * st + axis[1] * d;
        z = pivotW[2] + v[2] * ct + c[2] * st + axis[2] * d;
        if (s.rotation) rotation = mirror ? quatMirrorY(quatMul(nod, quatMirrorY(s.rotation))) : quatMul(nod, s.rotation);
        break;
      }
      case FLY: {
        const k = Math.round(w * FLIES);
        x += 0.5 * Math.sin(t * 0.37 + k * 1.9);
        y += 0.3 * Math.sin(t * 0.53 + k * 2.7);
        z += 0.5 * Math.cos(t * 0.41 + k * 1.3);
        const blink = Math.max(0, Math.sin(t * 1.7 + k * 2.3));
        opacity *= 0.15 + 0.85 * blink * blink;
        break;
      }
      case RIPPLE: {
        const ring = Math.floor(w);
        const a = (w - ring) * Math.PI * 2;
        const phase = fract(t * 0.35 + ring * 0.5);
        const r = 0.08 + 0.75 * phase;
        x += Math.cos(a) * r;
        z += Math.sin(a) * r;
        opacity *= (1 - phase) ** 1.5;
        break;
      }
      case PAD:
        y += 0.008 * Math.sin(t * 1.2 + x * 3 + z * 2);
        break;
      default:
        if (!mirror) return s;
    }
    if (mirror) {
      y = -y;
      x += 0.02 * Math.sin(y * 9 + t * 2.5); // the water shivers the reflection
    }
    return { ...s, position: [x, y, z], opacity, ...(rotation ? { rotation } : {}) };
  });
}
