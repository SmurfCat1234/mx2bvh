/* Small vector / quaternion helpers. Quaternions are [x, y, z, w], Hamilton
 * product: mul(a, b) applies b first, then a. */
(function (root) {
  "use strict";

  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  function norm(a) {
    const l = len(a);
    return l < 1e-12 ? [0, 0, 0] : scale(a, 1 / l);
  }

  const IDENTITY = Object.freeze([0, 0, 0, 1]);
  const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
  const conj = (q) => [-q[0], -q[1], -q[2], q[3]];
  function normalize(q) {
    const l = Math.hypot(q[0], q[1], q[2], q[3]);
    return l < 1e-12 ? [0, 0, 0, 1] : [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
  }
  function rotate(q, v) {
    const t = scale(cross(q, v), 2);
    return add(add(v, scale(t, q[3])), cross(q, t));
  }
  function axisAngle(axis, radians) {
    const n = norm(axis);
    const s = Math.sin(radians / 2);
    return [n[0] * s, n[1] * s, n[2] * s, Math.cos(radians / 2)];
  }
  /** Shortest rotation taking direction `from` onto direction `to`. */
  function arc(from, to) {
    const a = norm(from);
    const b = norm(to);
    const d = dot(a, b);
    if (d < -0.999999) {
      let axis = cross([1, 0, 0], a);
      if (len(axis) < 1e-6) axis = cross([0, 1, 0], a);
      return axisAngle(axis, Math.PI);
    }
    const c = cross(a, b);
    return normalize([c[0], c[1], c[2], 1 + d]);
  }
  /** Rotation matrix given by its three columns -> quaternion. */
  function fromColumns(x, y, z) {
    const m00 = x[0], m01 = y[0], m02 = z[0];
    const m10 = x[1], m11 = y[1], m12 = z[1];
    const m20 = x[2], m21 = y[2], m22 = z[2];
    const trace = m00 + m11 + m22;
    let q;
    if (trace > 0) {
      const s = Math.sqrt(trace + 1) * 2;
      q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
    } else if (m00 > m11 && m00 > m22) {
      const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
    } else if (m11 > m22) {
      const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
    } else {
      const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
    }
    return normalize(q);
  }
  function slerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let e = b;
    if (d < 0) {
      d = -d;
      e = [-b[0], -b[1], -b[2], -b[3]];
    }
    let s = 1 - t;
    let u = t;
    if (d < 0.9995) {
      const th = Math.acos(d);
      s = Math.sin(s * th) / Math.sin(th);
      u = Math.sin(t * th) / Math.sin(th);
    }
    return normalize([a[0] * s + e[0] * u, a[1] * s + e[1] * u, a[2] * s + e[2] * u, a[3] * s + e[3] * u]);
  }
  /** Angle between two orientations, degrees. */
  function angleBetween(a, b) {
    const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
    return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI;
  }

  const api = { add, sub, scale, dot, cross, len, norm, IDENTITY, mul, conj, normalize, rotate, axisAngle, arc, fromColumns, slerp, angleBetween };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.M2S = root.M2S || {}).qmath = api;
})(this);
