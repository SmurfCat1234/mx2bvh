/* Writes the BVH that the Second Life viewer's importer expects. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Q = node ? require("./qmath.js") : root.M2S.qmath;

  const INCH = 0.02540005; // the viewer's constant
  const PELVIS_REF = 42.1; // inches; only the change from frame 0 matters
  const RAD = 180 / Math.PI;

  // The viewer maps BVH (x, y, z) onto SL (z, x, y).
  const vecToBvh = (v) => [v[1], v[2], v[0]];
  const quatToBvh = (q) => [q[1], q[2], q[0], q[3]];

  /** Angles [z, x, y] in degrees with R = Rz * Rx * Ry, safe at x = +-90. */
  function eulerZXY(q) {
    const X = Q.rotate(q, [1, 0, 0]);
    const Y = Q.rotate(q, [0, 1, 0]);
    const Z = Q.rotate(q, [0, 0, 1]);
    const sx = Math.max(-1, Math.min(1, Y[2]));
    const cx = Math.hypot(Y[0], Y[1]);
    const x = Math.atan2(sx, cx);
    let y, z;
    if (cx > 1e-6) {
      z = Math.atan2(-Y[0], Y[1]);
      y = Math.atan2(-X[2], Z[2]);
    } else {
      y = 0;
      z = Math.atan2(X[1], X[0]);
    }
    return [z * RAD, x * RAD, y * RAD];
  }

  function writeBvh(motion) {
    const bones = motion.bones;
    const children = (name) => bones.filter((b) => b.parent === name);
    const lines = ["HIERARCHY"];
    const order = [];
    const fixed = (v) => (Math.abs(v) < 5e-7 ? 0 : v).toFixed(6);
    const offset = (v) => vecToBvh(v).map((n) => fixed(n / INCH)).join(" ");

    (function write(bone, depth) {
      const pad = "  ".repeat(depth);
      order.push(bone.name);
      lines.push(`${pad}${depth ? "JOINT" : "ROOT"} ${bone.name}`, `${pad}{`);
      lines.push(`${pad}  OFFSET ${offset(depth ? bone.offset : [0, 0, 0])}`);
      lines.push(
        depth
          ? `${pad}  CHANNELS 3 Zrotation Xrotation Yrotation`
          : `${pad}  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation`
      );
      const kids = children(bone.name);
      if (!kids.length) lines.push(`${pad}  End Site`, `${pad}  {`, `${pad}    OFFSET ${offset(bone.end)}`, `${pad}  }`);
      else for (const kid of kids) write(kid, depth + 1);
      lines.push(`${pad}}`);
    })(bones[0], 0);

    const frames = motion.times.length;
    lines.push("MOTION", `Frames: ${frames + 1}`, `Frame Time: ${motion.dt.toFixed(6)}`);
    const row = (frame) => {
      const out = [];
      for (const name of order) {
        if (name === "mPelvis") {
          const p = frame === null ? [0, 0, 0] : vecToBvh(motion.pelvis[frame]).map((n) => n / INCH);
          out.push(p[0], PELVIS_REF + p[1], p[2]);
        }
        const track = frame === null ? null : motion.rotations[name];
        out.push(...(track ? eulerZXY(quatToBvh(track[frame])) : [0, 0, 0]));
      }
      return out.map(fixed).join(" ");
    };
    lines.push(row(null)); // reference frame: the viewer skips it
    for (let f = 0; f < frames; f++) lines.push(row(f));
    return lines.join("\n") + "\n";
  }

  const api = { writeBvh, eulerZXY };
  if (node) module.exports = api;
  else (root.M2S = root.M2S || {}).bvh = api;
})(this);
