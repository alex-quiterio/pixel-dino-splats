/// <reference lib="webworker" />
import { buildScene, type Scene } from "@application/buildScene";
import { rasterRows, type PreparedFrame } from "@application/renderPixelFrame";
import { prepareScene } from "@application/renderScene";
import { creatureById } from "@domain/creatures";

/** One band of rows of one frame of one scene, from one viewpoint. */
export interface BandRequest {
  readonly frame: number;
  readonly id: string;
  readonly seed: number;
  readonly size: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
  readonly t: number;
  readonly rows: readonly [number, number];
}

export interface BandReply {
  readonly frame: number;
  readonly rows: readonly [number, number];
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  readonly splats: number;
}

// Rendering lives off the main thread. Several of these workers split each frame into bands; each one
// poses, projects and sorts the frame once, then rasterises whatever bands it's handed from that.
let scene: Scene | undefined;
let prepared: { frame: number; f: PreparedFrame } | undefined;
self.onmessage = (e: MessageEvent<BandRequest>) => {
  const r = e.data;
  if (!scene || scene.creature.id !== r.id || scene.seed !== r.seed) {
    scene = buildScene(creatureById(r.id), r.seed);
    prepared = undefined;
  }
  if (prepared?.frame !== r.frame) prepared = { frame: r.frame, f: prepareScene(scene, { size: r.size, yaw: r.yaw, pitch: r.pitch, zoom: r.zoom, t: r.t }) };
  const band = rasterRows(prepared.f, r.rows);
  const data = band.data as Uint8ClampedArray<ArrayBuffer>;
  const reply: BandReply = { frame: r.frame, rows: r.rows, data, splats: scene.splats.length };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [data.buffer]);
};
