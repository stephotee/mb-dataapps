import type { View } from "./camera";

/**
 * The placed point drawn nearest a screen position, or −1 when none is within `radius` pixels.
 * Runs the camera's projection inline: it is called on every pointer move over tens of thousands of points.
 */
export function pickPoint(positions: Float32Array, placed: Uint8Array, view: View, screenX: number, screenY: number, radius = 10): number {
  const { cosYaw, sinYaw, cosPitch, sinPitch, zoom, pivotX, pivotY, anchorX, anchorY, distance } = view;
  let best = -1;
  let bestDistance = radius * radius;
  for (let i = 0; i < placed.length; i++) {
    if (!placed[i]) {
      continue;
    }
    const rx = positions[i * 3] - pivotX;
    const ry = positions[i * 3 + 1] - pivotY;
    const z = positions[i * 3 + 2];
    const x1 = cosYaw * rx + sinYaw * z;
    const z1 = -sinYaw * rx + cosYaw * z;
    const k = (zoom * distance) / Math.max(distance - (sinPitch * ry + cosPitch * z1), 1);
    const dx = anchorX + x1 * k - screenX;
    if (dx > radius || dx < -radius) {
      continue;
    }
    const dy = anchorY + (cosPitch * ry - sinPitch * z1) * k - screenY;
    const d = dx * dx + dy * dy;
    if (d < bestDistance) {
      bestDistance = d;
      best = i;
    }
  }
  return best;
}
