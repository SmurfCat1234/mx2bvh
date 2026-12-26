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
        qmath: require("./qmath.js"),
      }
    : root.M2S;

  /** Cut to [start, end] seconds and optionally lower the frame rate to `fps`. */
  function trim(motion, { start, end, fps }) {
    const all = motion.times;
    const from = Math.max(0, start || 0);
    const to = Math.min(all[all.length - 1], end === undefined ? all[all.length - 1] : end);
    const inside = all.map((_, i) => i).filter((i) => all[i] >= from - 1e-6 && all[i] <= to + 1e-6);
    if (!inside.length || (!(to > from) && all.length > 1)) {
      throw new Error("No frames between start and end: check them against the length of the animation");
    }
    const first = all[inside[0]];
    const span = all[inside[inside.length - 1]] - first;
    const resample = fps > 0 && 1 / fps > motion.dt + 1e-6 && span > 0;
    if (!resample && inside.length === all.length) return motion;

    // Evenly spaced instants from the first to the last kept frame, so that the
    // end pose survives and BVH's single frame time is right.
    const count = resample ? Math.max(2, Math.round(span * fps) + 1) : inside.length;
    const times = resample
      ? Array.from({ length: count }, (_, k) => (span * k) / (count - 1))
      : inside.map((i) => all[i] - first);
    let j = inside[0];
    const at = times.map((t) => {
      if (!resample) return null;
      while (j < all.length - 2 && all[j + 1] <= first + t + 1e-9) j++;
      return [j, Math.max(0, Math.min(1, (first + t - all[j]) / (all[j + 1] - all[j])))];
    });
    const sample = (track, mix) =>
      resample ? at.map(([i, f]) => mix(track[i], track[i + 1], f)) : inside.map((i) => track[i]);
    const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

    const rotations = {};
    for (const [name, track] of Object.entries(motion.rotations)) rotations[name] = sample(track, M.qmath.slerp);
    const pelvis = sample(motion.pelvis, lerp);
    const picked = resample ? at.map(([i, f]) => (f < 0.5 ? i : i + 1)) : inside;
    return {
      ...motion,
      picked,
      times,
      dt: count > 1 ? span / (count - 1) : motion.dt,
      rotations,
      // Keep height; restart the horizontal path at the avatar.
      pelvis: pelvis.map((p) => [p[0] - pelvis[0][0], p[1] - pelvis[0][1], p[2]]),
      info: { ...motion.info, frames: count },
    };
  }

  function load(text, options = {}) {
    const dae = M.collada.parseDae(text);
    const motion = M.retarget.retarget(dae, options);
    return { dae, motion: M.retarget.limitTravel(trim(motion, options)) };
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
    if (duration > M.anim.MAX_DURATION) {
      warnings.push(`${duration.toFixed(1)} s is longer than Second Life's ${M.anim.MAX_DURATION} s: the viewer will refuse it`);
    } else if (M.anim.writeAnim(motion, { maxBytes: Infinity }).bytes.length > M.anim.MAX_BYTES) {
      warnings.push("This BVH is likely over Second Life's size limit once imported. Use .anim, or cut it shorter or lower the fps.");
    }
    const data = M.bvh.writeBvh(motion);
    return { data, motion, duration, warnings, bytes: data.length };
  }

  const api = { convert, load, trim };
  if (node) module.exports = api;
  else (root.M2S = root.M2S || {}).convert = api;
})(this);
