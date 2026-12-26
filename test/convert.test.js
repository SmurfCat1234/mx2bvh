"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const Q = require("../lib/qmath.js");
const skeleton = require("../lib/sl_skeleton.js");
const { convert, load } = require("../lib/convert.js");
const { eulerZXY } = require("../lib/bvh.js");
const { importBvh, readAnim, pose } = require("./viewer_sim.js");
const { sourcePositions, score } = require("./metrics.js");
const { dae, random, thin } = require("./synthetic.js");

const root = path.join(__dirname, "..");
const samples = fs.readdirSync(root).filter((n) => n.endsWith(".dae"));
const read = (n) => fs.readFileSync(path.join(root, n), "utf8");
const still = () => Q.IDENTITY;
const RAD = Math.PI / 180;

/** Largest angle any joint turns away from the SL rest pose. */
function largestTurn(motion, t = 0) {
  const p = pose(motion, skeleton.bones, t);
  return Math.max(...skeleton.bones.map((b) => Q.angleBetween(p.world[b.name], Q.IDENTITY)));
}

for (const name of samples) {
  test(`sample "${name}": both formats follow the source`, () => {
    const text = read(name);
    const source = sourcePositions(text);
    for (const format of ["bvh", "anim"]) {
      const data = convert(text, { format }).data;
      const s = score(source, format === "bvh" ? importBvh(data) : readAnim(data));
      const limit = format === "anim" ? 1 : 5;
      for (const bone of ["upper arm", "forearm", "thigh", "shin", "fingers"]) {
        assert.ok(s[`${bone} direction (deg)`].max < limit, `${format} ${bone}: ${s[`${bone} direction (deg)`].max}`);
      }
      assert.ok(s["planted toe height error (cm)"].mean < 1.5, `${format} feet: ${s["planted toe height error (cm)"].mean}`);
      assert.ok(s["hip height change (cm)"].max < 0.5);
      // Constant offset from the different rest hands; it must not drift.
      assert.ok(s["palm facing (deg)"].max - s["palm facing (deg)"].mean < 4);
    }
  });
}

test("T-pose input gives the SL rest pose", () => {
  const motion = readAnim(convert(dae(still), { format: "anim" }).data);
  const spread = readAnim(convert(dae(still), { format: "anim", fingerSpread: true }).data);
  assert.ok(largestTurn(spread) < 7, `only the legs straighten, by a few degrees: ${largestTurn(spread)}`);
  const p = pose(motion, skeleton.bones, 0);
  for (const b of ["mPelvis", "mTorso", "mChest", "mNeck", "mHead", "mWristLeft", "mWristRight", "mAnkleLeft", "mElbowLeft"]) {
    assert.ok(Q.angleBetween(p.world[b], Q.IDENTITY) < 0.5, b);
  }
  assert.ok(Math.abs(p.pos.mPelvis[2] - skeleton.PELVIS_HEIGHT) < 0.02, `pelvis height ${p.pos.mPelvis[2]}`);
});

for (const [label, axis, degrees] of [
  ["lying on the back", [1, 0, 0], -90],
  ["face down", [1, 0, 0], 90],
  ["upside down", [0, 0, 1], 180],
  ["turned around", [0, 1, 0], 180],
]) {
  test(`whole body ${label} converts exactly`, () => {
    const turn = Q.axisAngle(axis, degrees * RAD);
    const text = dae((n) => (n === "Hips" ? turn : Q.IDENTITY));
    for (const format of ["bvh", "anim"]) {
      const data = convert(text, { format }).data;
      const motion = format === "bvh" ? importBvh(data) : readAnim(data);
      const q = pose(motion, skeleton.bones, motion.duration / 2).world.mPelvis;
      const want = [turn[2], turn[0], turn[1], turn[3]];
      // Viewer quaternions are the mirror-order twin; compare where axes end up.
      assert.ok(Q.angleBetween(q, want) < 0.1, `${format}: ${q} vs ${want}`);
    }
  });
}

test("random poses: every limb points where the source points", () => {
  const rnd = random(7);
  for (let round = 0; round < 12; round++) {
    const turns = new Map();
    const pick = (n, f) => {
      const key = n + ":" + f;
      if (!turns.has(key)) turns.set(key, Q.axisAngle([rnd(), rnd(), rnd()], rnd() * 70 * RAD));
      return turns.get(key);
    };
    const text = dae(pick, { frames: 3 });
    const s = score(sourcePositions(text), readAnim(convert(text, { format: "anim", tolerance: 0.01 }).data));
    for (const bone of ["upper arm", "forearm", "thigh", "shin", "fingers"]) {
      assert.ok(s[`${bone} direction (deg)`].max < 0.3, `round ${round} ${bone} ${s[`${bone} direction (deg)`].max}`);
    }
  }
});

test("Euler angles survive gimbal lock and arbitrary rotations", () => {
  const rnd = random(3);
  const cases = [];
  for (let i = 0; i < 2000; i++) cases.push(Q.normalize([rnd(), rnd(), rnd(), rnd()]));
  for (const x of [90, -90, 89.9999, -89.9999]) {
    for (let z = -180; z <= 180; z += 45) {
      for (let y = -180; y <= 180; y += 45) {
        cases.push(Q.mul(Q.mul(Q.axisAngle([0, 0, 1], z * RAD), Q.axisAngle([1, 0, 0], x * RAD)), Q.axisAngle([0, 1, 0], y * RAD)));
      }
    }
  }
  for (const q of cases) {
    const [z, x, y] = eulerZXY(q);
    const back = Q.mul(Q.mul(Q.axisAngle([0, 0, 1], z * RAD), Q.axisAngle([1, 0, 0], x * RAD)), Q.axisAngle([0, 1, 0], y * RAD));
    assert.ok(Q.angleBetween(q, back) < 0.01, `${q} -> ${z} ${x} ${y}`);
  }
});

test("other file flavours: colon prefix, no fingers, metres", () => {
  const colon = readAnim(convert(dae(still, { prefix: "mixamorig:" }), { format: "anim" }).data);
  assert.ok(colon.joints.mHandIndex1Left);
  const bare = convert(dae(still, { skip: (n) => /Hand\w/.test(n) }), { format: "anim" });
  assert.ok(bare.warnings.some((w) => w.includes("no bone")));
  assert.ok(!readAnim(bare.data).joints.mHandIndex1Left);
  assert.ok(readAnim(bare.data).joints.mElbowLeft);
});

test("--no-fingers leaves the hands alone", () => {
  const motion = readAnim(convert(read("Fishing Cast.dae"), { format: "anim", fingers: false }).data);
  assert.ok(!Object.keys(motion.joints).some((n) => n.startsWith("mHand")));
});

test("hips travel is scaled to SL legs, clipped at 5 m, removable", () => {
  const walk = dae(still, { frames: 31, hips: (f) => [0, 104.4, f * 40] });
  const out = convert(walk, { format: "anim" });
  assert.ok(out.warnings.some((w) => w.includes("5 m")));
  const inPlace = load(walk, { inPlace: true }).motion.pelvis;
  assert.ok(inPlace.every((p) => p[0] === 0 && p[1] === 0));
  const short = load(dae(still, { frames: 31, hips: (f) => [0, 104.4, f * 3] })).motion;
  assert.ok(Math.abs(short.pelvis[30][0] - 0.9 * short.info.scale * 100) < 0.01);
});

test("trimming, frame rate and length limits", () => {
  const text = read("Fishing Cast.dae");
  const cut = convert(text, { start: 1, end: 3, fps: 15, format: "anim" });
  assert.ok(Math.abs(cut.duration - 2) < 0.1, `duration ${cut.duration}`);
  assert.ok(cut.motion.times.length <= 31);
  assert.throws(() => convert(text, { start: 5, end: 2 }), /start/);
  const long = dae(still, { frames: 62 * 2 + 1, fps: 2 });
  assert.throws(() => convert(long, { format: "anim" }), /60 s/);
  assert.ok(convert(long).warnings.some((w) => w.includes("longer")));
});

test("a busy 60 s animation is simplified to fit 250000 bytes", () => {
  const rnd = random(11);
  const text = dae((n) => Q.axisAngle([1, rnd(), rnd()], rnd() * 2 * RAD), { frames: 901, fps: 15 });
  const out = convert(text, { format: "anim" });
  assert.ok(out.bytes <= 250000, `${out.bytes}`);
  assert.ok(out.warnings.some((w) => w.includes("Simplified")));
  readAnim(out.data);
});

test("loop, priority and ease are written to the .anim", () => {
  const motion = readAnim(convert(read("Fishing Idle.dae"), { format: "anim", loop: true, priority: 4, easeIn: 0.5 }).data);
  assert.strictEqual(motion.priority, 4);
  assert.strictEqual(motion.loop, 1);
  assert.ok(Math.abs(motion.loopOut - motion.duration) < 1e-4);
  assert.ok(Math.abs(motion.easeIn - 0.5) < 1e-6);
  assert.throws(() => convert(read("Fishing Idle.dae"), { format: "anim", priority: 9 }), /Priority/);
});

test("broken input gives a clear error", () => {
  assert.throws(() => convert("hello"), /Collada/);
  assert.throws(() => convert("<COLLADA><library_visual_scenes/></COLLADA>"), /Hips/);
  assert.throws(() => convert("<COLLADA><a></b></COLLADA>"), /Broken XML/);
});

test("command line: old two-file form, folders, failures", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "mx2bvh-test-"));
  try {
    const run = (...args) => execFileSync(process.execPath, [path.join(root, "mix2bvh.js"), ...args], { encoding: "utf8", stdio: "pipe" });
    run(path.join(root, "Fishing Idle.dae"), path.join(tmp, "a.bvh"));
    assert.ok(fs.readFileSync(path.join(tmp, "a.bvh"), "utf8").startsWith("HIERARCHY"));
    run(root, "--anim", "--out", path.join(tmp, "all"));
    assert.strictEqual(fs.readdirSync(path.join(tmp, "all")).length, samples.length);
    fs.writeFileSync(path.join(tmp, "bad.dae"), "nope");
    assert.throws(() => run(path.join(tmp, "bad.dae")), /Collada/);
    assert.throws(() => run("x.dae", "--wrong"), /Unknown option/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("bones with their own key times are matched by time, not by key number", () => {
  const swing = (n, f) => (n === "LeftArm" || n === "RightArm" ? Q.axisAngle([1, 0, 0], f * 5 * RAD) : Q.IDENTITY);
  const full = dae(swing, { frames: 11 });
  const reduced = thin(thin(full, "LeftArm", [0, 5, 10]), "Spine", [0, 10]);
  const a = load(full).motion;
  const b = load(reduced).motion;
  assert.strictEqual(b.times.length, a.times.length);
  for (let f = 0; f < 11; f++) {
    assert.ok(Q.angleBetween(a.rotations.mShoulderLeft[f], b.rotations.mShoulderLeft[f]) < 0.01, `frame ${f}`);
  }
});

test("a trimmed result remembers which source frames it shows", () => {
  const { motion } = load(read("Fishing Idle.dae"), { start: 1, end: 2 });
  assert.strictEqual(motion.picked.length, motion.times.length);
  assert.strictEqual(motion.picked[0], 30);
});
