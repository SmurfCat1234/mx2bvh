/* The whole pipeline, shared by the command line and the web page. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const M = node
    ? {
        collada: require("./collada.js"),
        retarget: require("./retarget.js"),
        bvh: require("./bvh.js"),
        anim: require("./anim.js"),
      }
    : root.M2S;

  /** Cut to [start, end] seconds and optionally drop frames to reach `fps`. */
  function trim(motion, { start, end, fps }) {
    const last = motion.times[motion.times.length - 1];
    const from = Math.max(0, start || 0);
    const to = Math.min(last, end === undefined ? last : end);
    if (!(to > from) && motion.times.length > 1) throw new Error("--start must be before --end and inside the animation");
    const step = fps ? Math.max(motion.dt, 1 / fps) : motion.dt;
    const picked = [];
    let next = from;
    motion.times.forEach((t, i) => {
      if (t < from - 1e-6 || t > to + 1e-6) return;
      if (t + motion.dt / 2 >= next) {
        picked.push(i);
        next += step;
      }
    });
    if (picked.length === motion.times.length) return motion;
    const rotations = {};
    for (const [name, track] of Object.entries(motion.rotations)) rotations[name] = picked.map((i) => track[i]);
    const t0 = motion.times[picked[0]];
    const times = picked.map((i) => motion.times[i] - t0);
    const origin = motion.pelvis[picked[0]];
    return {
      ...motion,
      picked: picked.map((i) => (motion.picked ? motion.picked[i] : i)),
      times,
      dt: picked.length > 1 ? times[times.length - 1] / (picked.length - 1) : motion.dt,
      rotations,
      // Keep height; restart the horizontal path at the avatar.
      pelvis: picked.map((i) => [motion.pelvis[i][0] - origin[0], motion.pelvis[i][1] - origin[1], motion.pelvis[i][2]]),
      info: { ...motion.info, frames: picked.length },
    };
  }

  function load(text, options = {}) {
    const dae = M.collada.parseDae(text);
    const motion = M.retarget.retarget(dae, options);
    return { dae, motion: trim(motion, options) };
  }

  function convert(text, options = {}) {
    const { motion } = load(text, options);
    const format = options.format || "bvh";
    const warnings = [...motion.warnings];
    const duration = motion.times[motion.times.length - 1];
    if (format === "anim") {
      const out = M.anim.writeAnim(motion, options);
      if (out.tolerance > (options.tolerance === undefined ? 0.25 : options.tolerance)) {
        warnings.push(`Simplified to ${out.tolerance.toFixed(2)} degrees to fit Second Life's size limit`);
      }
      return { data: out.bytes, motion, duration, warnings, bytes: out.bytes.length };
    }
    if (duration > M.anim.MAX_DURATION) warnings.push(`${duration.toFixed(1)} s is longer than Second Life's ${M.anim.MAX_DURATION} s: the viewer will refuse it`);
    const data = M.bvh.writeBvh(motion);
    return { data, motion, duration, warnings, bytes: data.length };
  }

  const api = { convert, load, trim };
  if (node) module.exports = api;
  else (root.M2S = root.M2S || {}).convert = api;
})(this);
