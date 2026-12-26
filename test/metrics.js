/* Scores a played-back SL animation against the Mixamo source. Everything is
 * measured from joint positions and anatomy, not from the converter's own
 * rotation model. */
"use strict";

const { parseDae, mul4 } = require("../lib/collada.js");
const skeleton = require("../lib/sl_skeleton.js");
const { pose, vrot } = require("./viewer_sim.js");

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(...a);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const degrees = (a, b) => (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (len(a) * len(b) || 1)))) * 180) / Math.PI;

/** Source joint positions per frame, in SL axes and metres. */
function sourcePositions(text) {
  const dae = parseDae(text);
  return dae.times.map((t, f) => {
    const world = {}, pos = {};
    for (const name of dae.order) {
      const track = dae.tracks[name];
      const local = track ? track.mats[Math.min(f, track.mats.length - 1)] : dae.joints[name].rest;
      const parent = dae.joints[name].parent;
      world[name] = parent ? mul4(world[parent], local) : local;
      const m = world[name];
      pos[name] = [m[11] * dae.unit, m[3] * dae.unit, m[7] * dae.unit];
    }
    return { time: t - dae.times[0], pos };
  });
}

// [label, SL from, SL to, source from, source to]
const BONES = [];
for (const s of ["Left", "Right"]) {
  BONES.push(
    ["upper arm", "mShoulder" + s, "mElbow" + s, s + "Arm", s + "ForeArm"],
    ["forearm", "mElbow" + s, "mWrist" + s, s + "ForeArm", s + "Hand"],
    ["thigh", "mHip" + s, "mKnee" + s, s + "UpLeg", s + "Leg"],
    ["shin", "mKnee" + s, "mAnkle" + s, s + "Leg", s + "Foot"]
  );
  for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
    for (const i of [1, 2]) {
      BONES.push(["fingers", `mHand${f}${i}${s}`, `mHand${f}${i + 1}${s}`, `${s}Hand${f}${i}`, `${s}Hand${f}${i + 1}`]);
    }
  }
}

const stat = () => ({ sum: 0, n: 0, max: 0 });
function push(s, v) { s.sum += v; s.n++; s.max = Math.max(s.max, v); }
const done = (s) => ({ mean: s.n ? s.sum / s.n : 0, max: s.max });

/**
 * @param source result of sourcePositions()
 * @param motion result of importBvh() or readAnim()
 * @param shift seconds to add to source times (the BVH path has none)
 */
function score(source, motion) {
  const result = {};
  const stats = {};
  const of = (name) => (stats[name] = stats[name] || stat());
  const floor = { left: Infinity, right: Infinity };
  for (const f of source) {
    floor.left = Math.min(floor.left, f.pos.LeftToeBase[2]);
    floor.right = Math.min(floor.right, f.pos.RightToeBase[2]);
  }
  const bones = skeleton.bones;
  const restToe = 1.067 - 0.041 - 0.491 - 0.468 - 0.061;
  let previous = null;
  for (const frame of source) {
    const p = pose(motion, bones, frame.time);
    for (const [label, a, b, sa, sb] of BONES) {
      if (!frame.pos[sa] || !frame.pos[sb]) continue;
      push(of(label + " direction (deg)"), degrees(sub(p.pos[b], p.pos[a]), sub(frame.pos[sb], frame.pos[sa])));
    }
    for (const s of ["Left", "Right"]) {
      // Palm facing: normal of the wrist -> index / wrist -> pinky plane.
      const slN = cross(sub(p.pos[`mHandIndex1${s}`], p.pos["mWrist" + s]), sub(p.pos[`mHandPinky1${s}`], p.pos["mWrist" + s]));
      const srcN = cross(sub(frame.pos[`${s}HandIndex1`], frame.pos[s + "Hand"]), sub(frame.pos[`${s}HandPinky1`], frame.pos[s + "Hand"]));
      push(of("palm facing (deg)"), degrees(slN, srcN));
      // A knee is a hinge: its axis must stay the thigh's left-right axis.
      const axis = vrot([0, 1, 0], p.local["mKnee" + s]);
      push(of("knee off its hinge (deg)"), degrees(axis, [0, 1, 0]));
      // Which way the toes point (undefined when the foot points straight down).
      const slFoot = sub(p.pos["mFoot" + s], p.pos["mAnkle" + s]);
      const srcFoot = sub(frame.pos[s + "ToeBase"], frame.pos[s + "Foot"]);
      if (Math.hypot(srcFoot[0], srcFoot[1]) > 0.5 * len(srcFoot)) {
        push(of("foot heading (deg)"), degrees([slFoot[0], slFoot[1], 0], [srcFoot[0], srcFoot[1], 0]));
      }
      // Planted feet: how far the SL toe joint is from standing on the ground.
      const low = floor[s.toLowerCase()];
      if (frame.pos[s + "ToeBase"][2] - low < 0.015) {
        push(of("planted toe height error (cm)"), Math.abs(p.pos["mFoot" + s][2] - restToe) * 100);
      }
    }
    // Head and chest facing.
    const forward = (names) => sub(frame.pos[names[0]], frame.pos[names[1]]);
    push(of("chest facing (deg)"), degrees(cross(sub(p.pos.mCollarLeft, p.pos.mCollarRight), sub(p.pos.mNeck, p.pos.mChest)), cross(forward(["LeftShoulder", "RightShoulder"]), forward(["Neck", "Spine2"]))));
    // Hip height change, scaled to SL leg length.
    const hips = frame.pos.Hips[2] - source[0].pos.Hips[2];
    const slHips = p.pos.mPelvis[2] - (previous ? previous.first : p.pos.mPelvis[2]);
    push(of("hip height change (cm)"), Math.abs(slHips - hips * 1.045) * 100);
    if (!previous) previous = { first: p.pos.mPelvis[2] };
  }
  for (const [name, s] of Object.entries(stats)) result[name] = done(s);
  return result;
}

module.exports = { sourcePositions, score };
