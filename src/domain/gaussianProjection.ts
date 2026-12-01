import { quatMatrix, type Splat } from "@domain/splat";
import type { Vec3 } from "@domain/vec3";

export interface Camera {
  readonly yaw: number;
  readonly pitch: number;
  readonly target: Vec3;
  readonly pixelsPerUnit: number;
  readonly width: number;
  readonly height: number;
  /** Only keep splats that reach pixel rows [from, to): a worker drawing one strip needn't sort the rest. */
  readonly rows?: readonly [number, number];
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
 * Each 3D covariance (R Q) diag(s^2) (R Q)^T (Q: the splat's own rotation, if any) becomes a 2D conic; only its screen-facing 2x2 block matters.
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
  const [top, bottom] = cam.rows ?? [0, cam.height];
  let m = 0;
  for (let i = 0; i < n; i++) {
    const s = splats[i]!;
    if (s.opacity < minOpacity) continue;
    const [px, py, pz] = s.position;
    const [x0, y0, z0] = [px - tx, py - ty, pz - tz];
    const sx = s.scale[0];
    const sy = s.scale[1];
    const sz = s.scale[2];
    const s0 = sx * sx;
    const s1 = sy * sy;
    const s2 = sz * sz;
    // Screen-x and screen-y rows of (view rotation x splat rotation); without a splat rotation, the view's own.
    let u0 = r00, u1 = r01, u2 = r02, v0 = r10, v1 = r11, v2 = r12;
    if (s.rotation) {
      const [q0, q1, q2] = quatMatrix(s.rotation);
      u0 = r00 * q0[0] + r01 * q1[0] + r02 * q2[0];
      u1 = r00 * q0[1] + r01 * q1[1] + r02 * q2[1];
      u2 = r00 * q0[2] + r01 * q1[2] + r02 * q2[2];
      v0 = r10 * q0[0] + r11 * q1[0] + r12 * q2[0];
      v1 = r10 * q0[1] + r11 * q1[1] + r12 * q2[1];
      v2 = r10 * q0[2] + r11 * q1[2] + r12 * q2[2];
    }
    const a = (u0 * u0 * s0 + u1 * u1 * s1 + u2 * u2 * s2) * k + LOW_PASS;
    const b = -(u0 * v0 * s0 + u1 * v1 * s1 + u2 * v2 * s2) * k; // negated: screen y points down
    const c = (v0 * v0 * s0 + v1 * v1 * s1 + v2 * v2 * s2) * k + LOW_PASS;
    const det = a * c - b * b;
    if (det <= 0) continue;
    // 3 sigma box of the 2D covariance [[a, b], [b, c]]: sqrt(9 a) wide, sqrt(9 c) tall.
    const rx = 3 * Math.sqrt(a);
    const ry = 3 * Math.sqrt(c);
    const x = hw + (r00 * x0 + r01 * y0 + r02 * z0) * cam.pixelsPerUnit;
    const y = hh - (r10 * x0 + r11 * y0 + r12 * z0) * cam.pixelsPerUnit;
    if (x + rx < 0 || x - rx > cam.width || y + ry < top || y - ry > bottom) continue;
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
