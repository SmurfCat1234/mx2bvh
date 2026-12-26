/* Mixamo -> Second Life retargeting.
 *
 * Every SL joint gets the rotation its Mixamo bone has *relative to the T-pose*,
 * which keeps twist and needs no guessing from joint positions. Mixamo files
 * downloaded "without skin" do not contain a T-pose (their node matrices are
 * the first animation frame), so it is rebuilt from Mixamo's bone axis
 * convention: +Y runs along the bone, elbows bend about Z, knees about X.
 *
 * Source space: +X character left, +Y up, +Z forward.
 * SL space:     +X forward, +Y left, +Z up.
 */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Q = node ? require("./qmath.js") : root.M2S.qmath;
  const SL = node ? require("./sl_skeleton.js") : root.M2S.skeleton;
  const { mul4 } = node ? require("./collada.js") : root.M2S.collada;

  const toSL = (v) => [v[2], v[0], v[1]];
  const quatToSL = (q) => [q[2], q[0], q[1], q[3]];
  const DEG = Math.PI / 180;

  const SIDES = ["Left", "Right"];
  const FINGERS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];

  /* SL joint -> how it follows the source.
   *  src   Mixamo bone whose rotation is copied
   *  child source bone that SL's bone must point at exactly (limbs and fingers) */
  const MAP = {
    mPelvis: { src: "Hips" },
    mTorso: { src: "Spine1" },
    mChest: { src: "Spine2" },
    mNeck: { src: "Neck" },
    mHead: { src: "Head" },
  };
  for (const s of SIDES) {
    MAP["mCollar" + s] = { src: s + "Shoulder", child: s + "Arm" };
    MAP["mShoulder" + s] = { src: s + "Arm", child: s + "ForeArm" };
    MAP["mElbow" + s] = { src: s + "ForeArm", child: s + "Hand" };
    MAP["mWrist" + s] = { src: s + "Hand" };
    MAP["mHip" + s] = { src: s + "UpLeg", child: s + "Leg" };
    MAP["mKnee" + s] = { src: s + "Leg", child: s + "Foot" };
    MAP["mAnkle" + s] = { src: s + "Foot" };
    MAP["mFoot" + s] = { src: s + "ToeBase" };
    for (const f of FINGERS) {
      for (let i = 1; i <= 3; i++) {
        MAP[`mHand${f}${i}${s}`] = { src: `${s}Hand${f}${i}`, child: `${s}Hand${f}${i + 1}`, finger: true };
      }
    }
  }

  /* Body parts that can be left out, so that whatever else is playing in world
   * (an AO, a sit pose) keeps driving them. Fingers have their own option. */
  const PARTS = {
    hips: ["mPelvis"],
    spine: ["mTorso", "mChest"],
    head: ["mNeck", "mHead"],
  };
  for (const s of SIDES) {
    PARTS["arm-" + s.toLowerCase()] = ["Collar", "Shoulder", "Elbow", "Wrist"].map((b) => "m" + b + s);
    // A hand goes with its arm: its fingers would be wrong without it.
    for (const f of FINGERS) for (let i = 1; i <= 3; i++) PARTS["arm-" + s.toLowerCase()].push(`mHand${f}${i}${s}`);
    PARTS["leg-" + s.toLowerCase()] = ["Hip", "Knee", "Ankle", "Foot"].map((b) => "m" + b + s);
  }

  const translation = (m) => [m[3], m[7], m[11]];
  function rotationOf(m) {
    const x = Q.norm([m[0], m[4], m[8]]);
    let y = [m[1], m[5], m[9]];
    y = Q.norm(Q.sub(y, Q.scale(x, Q.dot(x, y))));
    return Q.fromColumns(x, y, Q.cross(x, y));
  }

  /** World matrices of every source joint for one frame. */
  function worldMatrices(dae, frame, pre) {
    const out = {};
    for (const name of dae.order) {
      const track = dae.tracks[name];
      let local = track ? track.mats[Math.min(frame, track.mats.length - 1)] : dae.joints[name].rest;
      const parent = dae.joints[name].parent;
      out[name] = parent ? mul4(out[parent], local) : pre ? mul4(pre, local) : local;
    }
    return out;
  }

  const Z_UP_TO_Y_UP = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];

  /** Uniform scale of the non-joint nodes above the skeleton. */
  function wrapperScale(dae) {
    let name = "Hips";
    while (dae.joints[name].parent) name = dae.joints[name].parent;
    const m = dae.joints[name].pre;
    return Math.hypot(m[0], m[4], m[8]) || 1;
  }

  /** Downward pitch of the foot bone when the foot stands flat, degrees. */
  function footPitch(dae, worlds) {
    const samples = [];
    for (const side of SIDES) {
      const foot = side + "Foot";
      const toe = side + "ToeBase";
      if (!dae.joints[foot] || !dae.joints[toe]) continue;
      const length = Q.len(translation(dae.joints[toe].rest)) * wrapperScale(dae);
      if (!(length > 0)) continue;
      const floor = Math.min(...worlds.map((w) => w[toe][7]));
      for (const w of worlds) {
        if (w[toe][7] - floor > length * 0.12) continue;
        const d = Q.sub(translation(w[toe]), translation(w[foot]));
        samples.push(Math.asin(Math.max(-1, Math.min(1, -d[1] / (Q.len(d) || 1)))) / DEG);
      }
    }
    if (!samples.length) return 38;
    samples.sort((a, b) => a - b);
    return Math.max(25, Math.min(48, samples[samples.length >> 1]));
  }

  /** Canonical T-pose orientation (source space) of each Mixamo bone. */
  function tPose(dae, pitch) {
    const c = Math.cos(pitch * DEG);
    const s = Math.sin(pitch * DEG);
    const trunk = Q.IDENTITY.slice();
    const arm = {
      Left: Q.fromColumns([0, 0, -1], [1, 0, 0], [0, -1, 0]),
      Right: Q.fromColumns([0, 0, 1], [-1, 0, 0], [0, -1, 0]),
    };
    const leg = Q.fromColumns([-1, 0, 0], [0, -1, 0], [0, 0, 1]);
    const foot = Q.fromColumns([-1, 0, 0], [0, -s, c], [0, c, s]);
    const toe = Q.fromColumns([-1, 0, 0], [0, 0, 1], [0, 1, 0]);

    const frames = {};
    for (const name of Object.keys(dae.joints)) {
      const side = name.startsWith("Left") ? "Left" : name.startsWith("Right") ? "Right" : null;
      if (!side) frames[name] = trunk;
      else if (/UpLeg$|Leg$/.test(name)) frames[name] = leg;
      else if (/Foot$/.test(name)) frames[name] = foot;
      else if (/Toe/.test(name)) frames[name] = toe;
      else frames[name] = arm[side];
    }
    // Thumbs leave the hand at an angle: take the roll from the hand, swung
    // towards where the thumb root sits.
    for (const side of SIDES) {
      const root1 = dae.joints[side + "HandThumb1"];
      if (!root1) continue;
      const along = Q.rotate(arm[side], Q.norm(translation(root1.rest)));
      const swung = Q.mul(Q.arc(Q.rotate(arm[side], [0, 1, 0]), along), arm[side]);
      for (let i = 1; i <= 4; i++) frames[`${side}HandThumb${i}`] = swung;
    }
    return frames;
  }

  /**
   * @param dae parsed Collada data
   * @param options {inPlace, scale, fingers, fingerSpread, footPitch}
   * @returns {{times, dt, bones, rotations, pelvis, info, warnings}}
   *   rotations[joint] = local quaternion per frame, SL space;
   *   pelvis = pelvis offset from its rest position per frame, metres.
   */
  function retarget(dae, options = {}) {
    const warnings = [];
    const pre = dae.up === "Z_UP" ? Z_UP_TO_Y_UP : null;
    const count = dae.times.length;
    const worlds = [];
    for (let f = 0; f < count; f++) worlds.push(worldMatrices(dae, f, pre));

    const pitch = options.footPitch !== undefined ? options.footPitch : footPitch(dae, worlds);
    const bind = tPose(dae, pitch);

    const skip = options.skip || [];
    for (const part of skip) {
      if (!PARTS[part]) throw new Error(`Unknown body part "${part}". Use: ${Object.keys(PARTS).join(", ")}`);
    }
    const skipped = new Set(skip.flatMap((part) => PARTS[part]));

    const active = [];
    const missing = [];
    for (const bone of SL.bones) {
      const map = MAP[bone.name];
      if (!map || skipped.has(bone.name)) continue;
      if (map.finger && options.fingers === false) continue;
      if (!dae.joints[map.src]) {
        missing.push(map.src);
        continue;
      }
      // Without a tracked child the direction cannot be matched; rotation still follows.
      const hasChild = map.child && dae.joints[map.child] && !(map.finger && options.fingerSpread);
      let align = Q.IDENTITY;
      if (hasChild) {
        const srcDir = toSL(Q.rotate(bind[map.src], Q.norm(translation(dae.joints[map.child].rest))));
        const slChild = SL.bones.find((b) => b.name === nextSl(bone.name));
        const slDir = slChild ? slChild.offset : bone.end;
        if (Q.len(srcDir) > 0.5) align = Q.arc(slDir, srcDir);
      }
      active.push({ name: bone.name, map, align });
    }
    if (!active.length) throw new Error("Nothing to import: every body part is switched off");
    if (missing.length) warnings.push(`Source has no bone for: ${missing.join(", ")}`);

    const driven = new Set(active.map((a) => a.name));
    const rotations = {};
    for (const a of active) rotations[a.name] = new Array(count);
    const parentOf = Object.fromEntries(SL.bones.map((b) => [b.name, b.parent]));

    // Hips left out: the avatar's hips face wherever the other animation has
    // them, so the upper body keeps the source's lean but not its turning.
    const facing = (f) => {
      const q = quatToSL(Q.mul(rotationOf(worlds[f].Hips), Q.conj(bind.Hips)));
      const l = Math.hypot(q[2], q[3]);
      return l > 1e-6 ? [0, 0, q[2] / l, q[3] / l] : Q.IDENTITY;
    };

    for (let f = 0; f < count; f++) {
      const world = {};
      for (const bone of SL.bones) {
        const parent = parentOf[bone.name];
        const parentQ = parent ? world[parent] : Q.IDENTITY;
        if (!driven.has(bone.name)) {
          world[bone.name] = bone.name === "mPelvis" && skipped.has("mPelvis") ? facing(f) : parentQ;
          continue;
        }
        const a = active.find((x) => x.name === bone.name);
        const delta = Q.mul(rotationOf(worlds[f][a.map.src]), Q.conj(bind[a.map.src]));
        const q = Q.normalize(Q.mul(quatToSL(delta), a.align));
        world[bone.name] = q;
        let local = Q.normalize(Q.mul(Q.conj(parentQ), q));
        const prev = f ? rotations[bone.name][f - 1] : Q.IDENTITY;
        if (local[0] * prev[0] + local[1] * prev[1] + local[2] * prev[2] + local[3] * prev[3] < 0) {
          local = local.map((v) => -v);
        }
        rotations[bone.name][f] = local;
      }
    }

    const root = root_motion(dae, worlds, pitch, options);
    warnings.push(...root.warnings);
    // Without the hips the file must not move the avatar at all.
    const noHips = skipped.has("mPelvis");
    if (noHips) root.pelvis = root.pelvis.map(() => [0, 0, 0]);

    return {
      times: dae.times.map((t) => t - dae.times[0]),
      dt: count > 1 ? (dae.times[count - 1] - dae.times[0]) / (count - 1) : 1 / 30,
      bones: SL.bones,
      rotations,
      pelvis: root.pelvis,
      info: { frames: count, noHips, footPitch: pitch, scale: root.scale, restHipHeight: root.restHeight, joints: active.length },
      warnings,
    };
  }

  /** The SL joint that a limb bone points at. */
  function nextSl(name) {
    const chain = [["mCollar", "mShoulder"], ["mShoulder", "mElbow"], ["mElbow", "mWrist"], ["mHip", "mKnee"], ["mKnee", "mAnkle"]];
    for (const [from, to] of chain) if (name.startsWith(from)) return name.replace(from, to);
    const finger = name.match(/^(mHand\w+?)([12])(Left|Right)$/);
    return finger ? `${finger[1]}${+finger[2] + 1}${finger[3]}` : null;
  }

  function root_motion(dae, worlds, pitch, options) {
    const warnings = [];
    const unit = wrapperScale(dae);
    const lengthOf = (name) => (dae.joints[name] ? Q.len(translation(dae.joints[name].rest)) * unit : 0);
    const thigh = lengthOf("LeftLeg");
    const shin = lengthOf("LeftFoot");
    const hipDrop = dae.joints.LeftUpLeg ? Math.abs(translation(dae.joints.LeftUpLeg.rest)[1]) * unit : 0;
    const ankleHeight = lengthOf("LeftToeBase") * Math.sin(pitch * DEG);
    const slBone = (n) => SL.bones.find((b) => b.name === n);
    const slLeg = -(slBone("mHipLeft").offset[2] + slBone("mKneeLeft").offset[2] + slBone("mAnkleLeft").offset[2]);

    const hips = worlds.map((w) => translation(w.Hips));
    let restHeight;
    let scale;
    if (thigh > 0 && shin > 0) {
      restHeight = hipDrop + thigh + shin + ankleHeight;
      scale = slLeg / (hipDrop + thigh + shin);
    } else {
      warnings.push("Source has no legs: hip height is taken from the first frame");
      restHeight = hips[0][1];
      scale = dae.unit;
    }
    if (options.scale === false) scale = dae.unit;

    const pelvis = hips.map((p) => {
      const d = [
        options.inPlace ? 0 : p[0] - hips[0][0],
        p[1] - restHeight,
        options.inPlace ? 0 : p[2] - hips[0][2],
      ];
      return toSL(Q.scale(d, scale));
    });
    return { pelvis, scale, restHeight: restHeight * dae.unit, warnings };
  }

  /** Keeps the hips within Second Life's 5 m. Call after trimming. */
  function limitTravel(motion) {
    let clipped = false;
    const pelvis = motion.pelvis.map((p) =>
      p.map((v) => {
        if (Math.abs(v) > 5) clipped = true;
        return Math.max(-5, Math.min(5, v));
      }));
    if (!clipped) return motion;
    const warning = "The hips travel more than 5 m, Second Life's limit: clipped. Turn on in place, or cut a shorter part.";
    return { ...motion, pelvis, warnings: [...motion.warnings, warning] };
  }

  const api = { PARTS, limitTravel, retarget, MAP, toSL, quatToSL, footPitch, tPose, worldMatrices };
  if (node) module.exports = api;
  else (root.M2S = root.M2S || {}).retarget = api;
})(this);
