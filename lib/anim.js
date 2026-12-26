/* Writes Second Life's internal .anim format directly, which the viewer can
 * upload as is. Compared with BVH this keeps full precision, sets priority,
 * loop and ease inside the file, and leaves key reduction to us.
 * Layout: LLKeyframeMotion::serialize in secondlife/viewer. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Q = node ? require("./qmath.js") : root.M2S.qmath;

  const MAX_DURATION = 60;
  const MAX_BYTES = 250000;
  const MAX_PELVIS = 5;

  class Writer {
    constructor() { this.bytes = []; }
    put(size, fn, v) {
      const b = new Uint8Array(size);
      new DataView(b.buffer)[fn](0, v, true);
      this.bytes.push(...b);
    }
    u16(v) { this.put(2, "setUint16", v); }
    s32(v) { this.put(4, "setInt32", v); }
    u32(v) { this.put(4, "setUint32", v); }
    f32(v) { this.put(4, "setFloat32", v); }
    str(s) { for (const c of s) this.bytes.push(c.charCodeAt(0) & 255); this.bytes.push(0); }
  }

  // Same truncation as the viewer's F32_to_U16.
  const u16 = (v, lo, hi) => Math.floor(((Math.max(lo, Math.min(hi, v)) - lo) * 65535) / (hi - lo) + 1e-6);
  // Rotations and offsets have no exact zero in this format; round instead.
  const u16r = (v, lo, hi) => Math.round(((Math.max(lo, Math.min(hi, v)) - lo) * 65535) / (hi - lo));

  /** Indices of the frames needed to stay within `tolerance` (Douglas-Peucker). */
  function reduce(values, tolerance, interpolate, distance) {
    const last = values.length - 1;
    if (last <= 0) return [0];
    if (values.every((v) => distance(v, values[0]) <= tolerance)) return [0];
    const keep = new Set([0, last]);
    const stack = [[0, last]];
    while (stack.length) {
      const [a, b] = stack.pop();
      let worst = tolerance;
      let at = -1;
      for (let i = a + 1; i < b; i++) {
        const d = distance(values[i], interpolate(values[a], values[b], (i - a) / (b - a)));
        if (d > worst) { worst = d; at = i; }
      }
      if (at >= 0) {
        keep.add(at);
        stack.push([a, at], [at, b]);
      }
    }
    return [...keep].sort((x, y) => x - y);
  }
  const lerp3 = (a, b, t) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);

  function encode(motion, o, tolerance) {
    const frames = motion.times.length;
    const duration = Math.max(motion.times[frames - 1], motion.dt);
    const w = new Writer();
    w.u16(1); w.u16(0);
    w.s32(o.priority);
    w.f32(duration);
    w.str("");
    w.f32(o.loop ? o.loopIn * duration : 0);
    w.f32(o.loop ? o.loopOut * duration : duration);
    w.s32(o.loop ? 1 : 0);
    const ease = Math.min(1, duration / (o.easeIn + o.easeOut || 1));
    w.f32(o.easeIn * ease);
    w.f32(o.easeOut * ease);
    w.u32(1); // hand pose: relaxed; finger keys override it
    const joints = motion.bones.filter((b) => motion.rotations[b.name]);
    w.u32(joints.length);
    let keys = 0;
    for (const bone of joints) {
      const track = motion.rotations[bone.name];
      w.str(bone.name);
      w.s32(o.priority);
      const rot = reduce(track, tolerance, Q.slerp, Q.angleBetween);
      w.s32(rot.length);
      for (const i of rot) {
        let q = Q.normalize(track[i]);
        if (q[3] < 0) q = q.map((v) => -v);
        w.u16(u16(motion.times[i], 0, duration));
        for (let c = 0; c < 3; c++) w.u16(u16r(q[c], -1, 1));
      }
      keys += rot.length;
      if (bone.name !== "mPelvis") {
        w.s32(0);
        continue;
      }
      const pos = reduce(motion.pelvis, 0.001 + tolerance * 0.002, lerp3, (a, b) => Q.len(Q.sub(a, b)));
      w.s32(pos.length);
      for (const i of pos) {
        w.u16(u16(motion.times[i], 0, duration));
        for (let c = 0; c < 3; c++) w.u16(u16r(motion.pelvis[i][c], -MAX_PELVIS, MAX_PELVIS));
      }
      keys += pos.length;
    }
    w.s32(0); // constraints
    return { bytes: Uint8Array.from(w.bytes), duration, keys, tolerance, joints: joints.length };
  }

  /**
   * @param options {priority, loop, loopIn, loopOut (0..1), easeIn, easeOut,
   *                 tolerance (degrees), maxBytes}
   */
  function writeAnim(motion, options = {}) {
    const o = { priority: 3, loop: false, loopIn: 0, loopOut: 1, easeIn: 0.3, easeOut: 0.3, tolerance: 0.25, maxBytes: MAX_BYTES, ...options };
    if (!(Number.isInteger(o.priority) && o.priority >= 0 && o.priority <= 6)) throw new Error("Priority must be a whole number from 0 to 6");
    const duration = motion.times[motion.times.length - 1];
    if (duration > MAX_DURATION) {
      throw new Error(`Animation is ${duration.toFixed(1)} s; Second Life allows ${MAX_DURATION} s. Set a start and end to cut it.`);
    }
    let tolerance = o.tolerance;
    let result = encode(motion, o, tolerance);
    while (result.bytes.length > o.maxBytes && tolerance < 4) {
      tolerance = Math.max(0.1, tolerance * 1.5);
      result = encode(motion, o, tolerance);
    }
    if (result.bytes.length > o.maxBytes) {
      throw new Error(`Animation is ${result.bytes.length} bytes even when simplified; the limit is ${o.maxBytes}. Shorten it or turn off fingers.`);
    }
    return result;
  }

  const api = { writeAnim, MAX_DURATION, MAX_BYTES };
  if (node) module.exports = api;
  else (root.M2S = root.M2S || {}).anim = api;
})(this);
