/* Builds small Mixamo-style .dae files for poses the samples do not cover. */
"use strict";

const fs = require("fs");
const path = require("path");
const { parseDae } = require("../lib/collada.js");
const Q = require("../lib/qmath.js");
const { tPose } = require("../lib/retarget.js");

const sample = path.join(__dirname, "..", "Fishing Idle.dae");
const base = parseDae(fs.readFileSync(sample, "utf8"));
const bind = tPose(base, 38);
const offset = (name) => {
  const m = base.joints[name].rest;
  return [m[3], m[7], m[11]];
};

/** Local rotation of a joint in the canonical T-pose. */
function restLocal(name) {
  const parent = base.joints[name].parent;
  return parent ? Q.mul(Q.conj(bind[parent]), bind[name]) : bind[name];
}

function matrix(q, t) {
  const x = Q.rotate(q, [1, 0, 0]);
  const y = Q.rotate(q, [0, 1, 0]);
  const z = Q.rotate(q, [0, 0, 1]);
  return [x[0], y[0], z[0], t[0], x[1], y[1], z[1], t[1], x[2], y[2], z[2], t[2], 0, 0, 0, 1].join(" ");
}

/**
 * @param pose (name, frame) -> extra local rotation applied to the T-pose
 * @param options {frames, fps, prefix, hips(frame) -> [x,y,z], skip(name), up, unit}
 */
function dae(pose, options = {}) {
  const { frames = 4, fps = 30, prefix = "mixamorig_", skip = () => false, up = "Y_UP", unit = 0.01 } = options;
  const hips = options.hips || (() => [0, 104.4, 0]);
  const names = base.order.filter((n) => !skip(n));
  const local = (name, f) => Q.normalize(Q.mul(restLocal(name), pose(name, f)));
  const node = (name) =>
    `<node id="${prefix}${name}" name="${prefix}${name}" sid="${prefix}${name}" type="JOINT">` +
    `<matrix sid="transform">${matrix(local(name, 0), name === "Hips" ? hips(0) : offset(name))}</matrix>` +
    names.filter((n) => base.joints[n].parent === name).map(node).join("") +
    "</node>";
  const times = Array.from({ length: frames }, (_, f) => (f / fps).toFixed(6)).join(" ");
  const animation = (name) => {
    const id = `${prefix}${name}`.replace(/:/g, "_");
    const mats = Array.from({ length: frames }, (_, f) => matrix(local(name, f), name === "Hips" ? hips(f) : offset(name)));
    return (
      `<animation id="${id}-anim">` +
      `<source id="${id}-in"><float_array id="${id}-in-array">${times}</float_array></source>` +
      `<source id="${id}-out"><float_array id="${id}-out-array">${mats.join(" ")}</float_array></source>` +
      `<sampler id="${id}-s"><input semantic="INPUT" source="#${id}-in"/><input semantic="OUTPUT" source="#${id}-out"/></sampler>` +
      `<channel source="#${id}-s" target="${prefix}${name}/transform"/></animation>`
    );
  };
  return (
    `<?xml version="1.0"?><COLLADA><asset><unit meter="${unit}"/><up_axis>${up}</up_axis></asset>` +
    `<library_animations>${names.map(animation).join("")}</library_animations>` +
    `<library_visual_scenes><visual_scene>${node("Hips")}</visual_scene></library_visual_scenes></COLLADA>`
  );
}

/** Deterministic pseudo random numbers in [-1, 1]. */
function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/** Keep only some keys of one bone's track, as keyframe reduction does. */
function thin(text, bone, keep) {
  const id = `mixamorig_${bone}-`;
  const pick = (source, size) => {
    const values = source.split(" ");
    return keep.flatMap((i) => values.slice(i * size, i * size + size)).join(" ");
  };
  return text
    .replace(new RegExp(`(id="${id}in-array">)([^<]*)`), (_, a, v) => a + pick(v, 1))
    .replace(new RegExp(`(id="${id}out-array">)([^<]*)`), (_, a, v) => a + pick(v, 16));
}

module.exports = { dae, random, base, thin };
