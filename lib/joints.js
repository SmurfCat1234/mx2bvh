/* Joint positions for drawing: the converted SL avatar and the Mixamo source,
 * both in SL axes, metres. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Q = node ? require("./qmath.js") : root.M2S.qmath;
  const R = node ? require("./retarget.js") : root.M2S.retarget;
  const SL = node ? require("./sl_skeleton.js") : root.M2S.skeleton;

  /** Adds the drawing-only points (bone tips, nose) to a posed frame. */
  function tips(pos, world) {
    const along = (from, v) => Q.add(pos[from], Q.rotate(world[from], v));
    pos.headTop = along("mHead", [0, 0, 0.14]);
    pos.nose = Q.add(pos.headTop, Q.rotate(world.mHead, [0.1, 0, -0.05]));
    return pos;
  }

  /** Forward kinematics of the converter's own result. */
  function slClip(motion) {
    const frames = motion.times.map((_, f) => {
      const world = {}, pos = {};
      for (const bone of SL.bones) {
        const local = motion.rotations[bone.name] ? motion.rotations[bone.name][f] : Q.IDENTITY;
        if (!bone.parent) {
          world[bone.name] = local;
          pos[bone.name] = Q.add(bone.offset, motion.pelvis[f]);
        } else {
          world[bone.name] = Q.mul(world[bone.parent], local);
          pos[bone.name] = Q.add(pos[bone.parent], Q.rotate(world[bone.parent], bone.offset));
        }
      }
      return tips(pos, world);
    });
    return { dt: motion.dt, frames };
  }

  const NAMES = { mPelvis: "Hips", mTorso: "Spine", mChest: "Spine2", mNeck: "Neck", mHead: "Head", headTop: "HeadTop_End" };
  for (const s of ["Left", "Right"]) {
    Object.assign(NAMES, {
      ["mCollar" + s]: s + "Shoulder", ["mShoulder" + s]: s + "Arm", ["mElbow" + s]: s + "ForeArm",
      ["mWrist" + s]: s + "Hand", ["mHip" + s]: s + "UpLeg", ["mKnee" + s]: s + "Leg",
      ["mAnkle" + s]: s + "Foot", ["mFoot" + s]: s + "ToeBase", ["mToe" + s]: s + "Toe_End",
    });
    for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
      for (const i of [1, 2, 3]) NAMES[`mHand${f}${i}${s}`] = `${s}Hand${f}${i}`;
    }
  }

  /** The source skeleton, scaled to the avatar. `motion` is its conversion. */
  function sourceClip(dae, motion) {
    const pre = dae.up === "Z_UP" ? [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1] : null;
    const scale = motion.info.scale;
    // The avatar's path starts at the first kept frame: so does the source's.
    const start = R.worldMatrices(dae, motion.picked ? motion.picked[0] : 0, pre).Hips;
    const origin = [start[3], start[11]];
    const frames = dae.times.map((_, f) => {
      const worlds = R.worldMatrices(dae, f, pre);
      const pos = {};
      for (const [sl, src] of Object.entries(NAMES)) {
        const m = worlds[src];
        if (!m) continue;
        pos[sl] = R.toSL([(m[3] - origin[0]) * scale, m[7] * scale, (m[11] - origin[1]) * scale]);
      }
      // Hips not imported: keep the source on the avatar, to compare poses.
      if (motion.info.noHips && pos.mPelvis) {
        const shift = Q.sub(SL.bones[0].offset, pos.mPelvis);
        for (const name of Object.keys(pos)) pos[name] = Q.add(pos[name], shift);
      }
      if (pos.headTop && pos.mHead) pos.nose = Q.add(pos.headTop, [0.1, 0, -0.05]);
      return pos;
    });
    return { dt: motion.dt, frames };
  }

  const api = { slClip, sourceClip, NAMES, tips };
  if (node) module.exports = api;
  else (root.M2S = root.M2S || {}).joints = api;
})(this);
