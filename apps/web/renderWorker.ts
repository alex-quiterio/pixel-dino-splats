/// <reference lib="webworker" />
import { buildScene, type Scene } from "@application/buildScene";
import { renderScene } from "@application/renderScene";
import { creatureById } from "@domain/creatures";

/** What the page asks for: one frame of one scene from one viewpoint. */
export interface FrameRequest {
  readonly id: string;
  readonly seed: number;
  readonly size: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly zoom: number;
  readonly t: number;
}

export interface FrameReply {
  readonly data: Uint8ClampedArray<ArrayBuffer>;
  readonly size: number;
  readonly splats: number;
  readonly ms: number;
}

// Rendering lives here, off the main thread, so dragging and the UI stay smooth whatever the frame costs.
let scene: Scene | undefined;
self.onmessage = (e: MessageEvent<FrameRequest>) => {
  const r = e.data;
  if (!scene || scene.creature.id !== r.id || scene.seed !== r.seed) scene = buildScene(creatureById(r.id), r.seed);
  const t0 = performance.now();
  const frame = renderScene(scene, { size: r.size, yaw: r.yaw, pitch: r.pitch, zoom: r.zoom, t: r.t });
  const data = frame.data as Uint8ClampedArray<ArrayBuffer>;
  const reply: FrameReply = { data, size: r.size, splats: scene.splats.length, ms: performance.now() - t0 };
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(reply, [data.buffer]);
};
