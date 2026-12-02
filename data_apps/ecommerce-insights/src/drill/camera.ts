/**
 * The camera over the points: spin (yaw, pitch), zoom and pan. At rest it is the identity, so the plane
 * the layouts are drawn in (z = 0) sits pixel for pixel on the stage. The vertex shader in engine.ts
 * does the same arithmetic as `project` here; keep the two in step.
 */

export type Camera = { yaw: number; pitch: number; zoom: number; panX: number; panY: number };

export const HOME: Camera = { yaw: 0, pitch: 0, zoom: 1, panX: 0, panY: 0 };
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 12;
/** From this zoom on, single points can be picked: "50% zoomed in". */
export const PICK_ZOOM = 1.5;

export type View = {
  cosYaw: number;
  sinYaw: number;
  cosPitch: number;
  sinPitch: number;
  zoom: number;
  /** The point of the stage the view spins around (z = 0). */
  pivotX: number;
  pivotY: number;
  /** Where that point sits on screen. */
  anchorX: number;
  anchorY: number;
  /** Eye distance: sets how strong the perspective is. */
  distance: number;
};

export function makeView(camera: Camera, pivot: { x: number; y: number }, stage: { width: number; height: number }): View {
  return {
    cosYaw: Math.cos(camera.yaw),
    sinYaw: Math.sin(camera.yaw),
    cosPitch: Math.cos(camera.pitch),
    sinPitch: Math.sin(camera.pitch),
    zoom: camera.zoom,
    pivotX: pivot.x,
    pivotY: pivot.y,
    anchorX: pivot.x + camera.panX,
    anchorY: pivot.y + camera.panY,
    distance: Math.max(2000, 1.8 * Math.max(stage.width, stage.height)),
  };
}

export const isHome = (camera: Camera) =>
  camera.yaw === 0 && camera.pitch === 0 && camera.zoom === 1 && camera.panX === 0 && camera.panY === 0;

/** A stage point on screen, and how much perspective scales things there. */
export function project(view: View, x: number, y: number, z = 0): { x: number; y: number; scale: number; depth: number } {
  const rx = x - view.pivotX;
  const ry = y - view.pivotY;
  const x1 = view.cosYaw * rx + view.sinYaw * z;
  const z1 = -view.sinYaw * rx + view.cosYaw * z;
  const y2 = view.cosPitch * ry - view.sinPitch * z1;
  const z2 = view.sinPitch * ry + view.cosPitch * z1;
  const scale = view.distance / Math.max(view.distance - z2, 1);
  return { x: view.anchorX + view.zoom * x1 * scale, y: view.anchorY + view.zoom * y2 * scale, scale, depth: z2 };
}

/** The point of the layout plane (z = 0) under a screen position; null when the plane is seen edge-on. */
export function toPlane(view: View, screenX: number, screenY: number): { x: number; y: number } | null {
  const ux = (screenX - view.anchorX) / view.zoom;
  const uy = (screenY - view.anchorY) / view.zoom;
  // Rotation rows: X = (cy, 0, sy), Y = (sp·sy, cp, −sp·cy), Z = (−cp·sy, sp, cp·cy). The plane's
  // normal in view space is the third column: (sy, −sp·cy, cp·cy).
  const { cosYaw: cy, sinYaw: sy, cosPitch: cp, sinPitch: sp, distance } = view;
  const nx = sy;
  const ny = -sp * cy;
  const nz = cp * cy;
  const a = nx * ux + ny * uy;
  const denominator = nz - a / distance;
  if (Math.abs(denominator) < 0.12) {
    return null;
  }
  const w = -a / denominator;
  const k = (distance - w) / distance;
  if (k <= 0) {
    return null;
  }
  const qx = ux * k;
  const qy = uy * k;
  // back through the rotation (its transpose)
  return { x: view.pivotX + cy * qx + sp * sy * qy - cp * sy * w, y: view.pivotY + cp * qy + sp * w };
}

/** Zoom by `factor`, keeping the stage point under (screenX, screenY) where it is. */
export function zoomAt(camera: Camera, pivot: { x: number; y: number }, factor: number, screenX: number, screenY: number): Camera {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, camera.zoom * factor));
  const ratio = zoom / camera.zoom;
  const anchorX = pivot.x + camera.panX;
  const anchorY = pivot.y + camera.panY;
  return {
    ...camera,
    zoom,
    panX: screenX + (anchorX - screenX) * ratio - pivot.x,
    panY: screenY + (anchorY - screenY) * ratio - pivot.y,
  };
}
