import type { Splat } from "@domain/splat";
import type { Vec3 } from "@domain/vec3";

export interface Camera {
  readonly yaw: number;
  readonly pitch: number;
  readonly target: Vec3;
  readonly pixelsPerUnit: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Every visible splat projected to screen space, as flat typed arrays (one entry per splat):
 * no per-splat objects, so a 100k-splat frame doesn't feed the garbage collector.
 */
export interface ProjectedSplats {
  readonly count: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly depth: Float32Array;
  /** Inverse 2D covariance (a, b, c) in pixel space: the conic. */
  readonly a: Float32Array;
  readonly b: Float32Array;
  readonly c: Float32Array;
  /** Half-extent of the 3-sigma ellipse along x and y, in pixels. */
  readonly rx: Float32Array;
  readonly ry: Float32Array;
  readonly opacity: Float32Array;
  /** Index of the source splat (for its colour). */
  readonly source: Uint32Array;
}

type Row = readonly [number, number, number];
export type Mat3 = readonly [Row, Row, Row];

/** R = Rx(pitch) * Ry(yaw). Camera looks down -z, orthographic. */
export function viewRotation(yaw: number, pitch: number): Mat3 {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const [cp, sp] = [Math.cos(pitch), Math.sin(pitch)];
  return [
    [c, 0, s],
    [sp * s, cp, -sp * c],
    [-cp * s, sp, cp * c],
  ];
}

const LOW_PASS = 0.25; // px^2, keeps sub-pixel splats from vanishing

/**
 * Project splats through an orthographic camera, dropping ones that are invisible or off screen.
 * Each 3D covariance R diag(s^2) R^T becomes a 2D conic; only its screen-facing 2x2 block matters.
 */
export function projectSplats(splats: readonly Splat[], R: Mat3, cam: Camera, minOpacity: number): ProjectedSplats {
  const n = splats.length;
  const out = {
    count: 0,
    x: new Float32Array(n),
    y: new Float32Array(n),
    depth: new Float32Array(n),
    a: new Float32Array(n),
    b: new Float32Array(n),
    c: new Float32Array(n),
    rx: new Float32Array(n),
    ry: new Float32Array(n),
    opacity: new Float32Array(n),
    source: new Uint32Array(n),
  };
  const [[r00, r01, r02], [r10, r11, r12], [r20, r21, r22]] = R;
  const [tx, ty, tz] = cam.target;
  const k = cam.pixelsPerUnit ** 2;
  const [hw, hh] = [cam.width / 2, cam.height / 2];
  let m = 0;
  for (let i = 0; i < n; i++) {
    const s = splats[i]!;
    if (s.opacity < minOpacity) continue;
    const [px, py, pz] = s.position;
    const [x0, y0, z0] = [px - tx, py - ty, pz - tz];
    const [sx, sy, sz] = s.scale;
    const [s0, s1, s2] = [sx * sx, sy * sy, sz * sz];
    const a = (r00 * r00 * s0 + r01 * r01 * s1 + r02 * r02 * s2) * k + LOW_PASS;
    const b = (r00 * r10 * s0 + r01 * r11 * s1 + r02 * r12 * s2) * k;
    const c = (r10 * r10 * s0 + r11 * r11 * s1 + r12 * r12 * s2) * k + LOW_PASS;
    const det = a * c - b * b;
    if (det <= 0) continue;
    // 3 sigma box of the 2D covariance [[a, b], [b, c]]: sqrt(9 a) wide, sqrt(9 c) tall.
    const rx = 3 * Math.sqrt(a);
    const ry = 3 * Math.sqrt(c);
    const x = hw + (r00 * x0 + r01 * y0 + r02 * z0) * cam.pixelsPerUnit;
    const y = hh - (r10 * x0 + r11 * y0 + r12 * z0) * cam.pixelsPerUnit;
    if (x + rx < 0 || x - rx > cam.width || y + ry < 0 || y - ry > cam.height) continue;
    out.x[m] = x;
    out.y[m] = y;
    out.depth[m] = r20 * x0 + r21 * y0 + r22 * z0;
    out.a[m] = c / det;
    out.b[m] = -b / det;
    out.c[m] = a / det;
    out.rx[m] = rx;
    out.ry[m] = ry;
    out.opacity[m] = s.opacity;
    out.source[m] = i;
    m++;
  }
  out.count = m;
  return out;
}
