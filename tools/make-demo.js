/* Writes demo.dae, the example behind "Try the demo" on the web page: a wave
 * followed by a squat, generated here, so it carries no Mixamo animation. */
"use strict";

const fs = require("fs");
const path = require("path");
const Q = require("../lib/qmath.js");
const S = require("../test/synthetic.js");

const FPS = 30;
const FRAMES = 180;
const DEG = Math.PI / 180;

const about = (axis, degrees) => {
  const a = (degrees * DEG) / 2;
  const s = Math.sin(a);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(a)];
};
const X = [1, 0, 0];
const Z = [0, 0, 1];
/** 0 -> 1 -> 0 between `from` and `to`, with soft ends. */
const bump = (t, from, to, ramp = 0.4) => {
  const s = Math.max(0, Math.min(1, (t - from) / ramp, (to - t) / ramp));
  return s * s * (3 - 2 * s);
};

function motion(name, frame) {
  const t = frame / FPS;
  const wave = bump(t, 0, 3);
  const squat = bump(t, 3, 6, 1);
  const swing = Math.sin(t * Math.PI * 3);
  if (name === "LeftArm") return about(X, 70 - 115 * wave);
  if (name === "RightArm") return about(X, 70);
  if (name === "LeftForeArm") return about(Z, wave * (60 + 30 * swing));
  if (name === "Head") return about(Z, 8 * wave * swing);
  if (name === "Spine") return about(X, 15 * squat);
  if (name.endsWith("UpLeg")) return about(X, 75 * squat);
  if (name.endsWith("Leg")) return about(X, -110 * squat);
  if (name.endsWith("Foot")) return about(X, 35 * squat);
  return Q.IDENTITY;
}

const length = (name) => {
  const m = S.base.joints[name].rest;
  return Math.hypot(m[3], m[7], m[11]);
};
const thigh = length("LeftLeg");
const shin = length("LeftFoot");
/** Hip position that keeps the ankles where they stand. */
function hips(frame) {
  const q = bump(frame / FPS, 3, 6, 1);
  const a = 75 * q * DEG;
  const b = 35 * q * DEG;
  return [0, 104.4 - thigh * (1 - Math.cos(a)) - shin * (1 - Math.cos(b)), -(thigh * Math.sin(a) - shin * Math.sin(b))];
}

const text = S.dae(motion, {
  frames: FRAMES,
  fps: FPS,
  hips,
});
fs.writeFileSync(path.join(__dirname, "..", "demo.dae"), text);
console.log(`demo.dae: ${text.length} bytes`);
