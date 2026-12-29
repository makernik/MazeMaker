import { Quaternion, Vector3 } from 'three';

const MIN_DISTANCE = 1.62;
const MAX_DISTANCE = 4.4;
const FOLLOW_MS = 180;

// The globe stays fixed. Local +Z points out of the globe toward the eye.
// Rotate in the current screen frame so latitude and world up never enter
// the drag calculation, including immediately after crossing a pole.
export function createSphereCamera(camera, invalidate) {
  const axis = new Vector3();
  const delta = new Quaternion();
  let follow = null;

  function place(distance) {
    camera.position.set(0, 0, distance).applyQuaternion(camera.quaternion);
    camera.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.updateMatrixWorld();
    invalidate();
  }

  function reset(position) {
    follow = null;
    camera.position.copy(position);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    place(camera.position.length());
  }

  function spin(dx, dy, height) {
    follow = null;
    const pixels = Math.hypot(dx, dy);
    if (!pixels || height <= 0) return;
    const distance = camera.position.length();
    // Match the local perspective scale at the front of the sphere.
    const radians = 2 * pixels * (distance - 1) / (height * camera.projectionMatrix.elements[5]);
    axis.set(-dy, -dx, 0).normalize();
    delta.setFromAxisAngle(axis, radians);
    camera.quaternion.multiply(delta).normalize();
    place(distance);
  }

  function zoom(ratio) {
    follow = null;
    if (!(ratio > 0)) return;
    const distance = 1 + (camera.position.length() - 1) / ratio;
    place(Math.max(MIN_DISTANCE, Math.min(MAX_DISTANCE, distance)));
  }

  function center(point, animate = false) {
    const eye = camera.position.clone().normalize();
    const target = new Vector3().copy(point).normalize();
    const turn = new Quaternion().setFromUnitVectors(eye, target);
    // At the antipode there is no unique shortest turn. Use screen up.
    if (eye.dot(target) < -1 + 1e-12) turn.setFromAxisAngle(camera.up, Math.PI);
    const end = turn.multiply(camera.quaternion).normalize();
    const distance = camera.position.length();
    follow = null;
    if (animate) {
      follow = { start: camera.quaternion.clone(), end, distance, time: performance.now() };
      invalidate();
    } else {
      camera.quaternion.copy(end);
      place(distance);
    }
  }

  function advance(now) {
    if (!follow) return;
    const t = Math.max(0, Math.min(1, (now - follow.time) / FOLLOW_MS));
    camera.quaternion.slerpQuaternions(follow.start, follow.end, 1 - (1 - t) ** 3);
    place(follow.distance);
    if (t === 1) follow = null;
  }

  return { reset, spin, zoom, center, advance, stop() { follow = null; } };
}
