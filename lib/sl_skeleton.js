/* Second Life avatar skeleton (rest pose), the joints this converter drives.
 * SPDX-License-Identifier: LGPL-2.1-only (LICENSES/LGPL-2.1.txt)
 * Converted to a JavaScript table, 2026.
 * Values from indra/newview/character/avatar_skeleton.xml, secondlife/viewer
 * (LGPL-2.1, Copyright Linden Research, Inc.). Metres; +X forward, +Y left, +Z up.
 * Folded bones (mSpine1-4) are skipped; their offsets cancel out. */
(function (root) {
  "use strict";
  // [name, parent, offset from parent, end of bone]
  const BONES = [
    ["mPelvis", null, [0.0, 0.0, 1.067], [0.0, 0.0, 0.084]],
    ["mTorso", "mPelvis", [0.0, 0.0, 0.084], [-0.015, 0.0, 0.205]],
    ["mChest", "mTorso", [-0.015, 0.0, 0.205], [-0.01, 0.0, 0.25]],
    ["mNeck", "mChest", [-0.01, 0.0, 0.251], [0.0, 0.0, 0.077]],
    ["mHead", "mNeck", [0.0, 0.0, 0.076], [0.0, 0.0, 0.079]],
    ["mCollarLeft", "mChest", [-0.021, 0.085, 0.165], [0.0, 0.079, 0.0]],
    ["mShoulderLeft", "mCollarLeft", [0.0, 0.079, 0.0], [0.0, 0.247, 0.0]],
    ["mElbowLeft", "mShoulderLeft", [0.0, 0.248, 0.0], [0.0, 0.205, 0.0]],
    ["mWristLeft", "mElbowLeft", [0.0, 0.205, 0.0], [0.0, 0.06, 0.0]],
    ["mHipLeft", "mPelvis", [0.034, 0.127, -0.041], [-0.001, -0.046, -0.491]],
    ["mKneeLeft", "mHipLeft", [-0.001, -0.046, -0.491], [-0.029, 0.001, -0.469]],
    ["mAnkleLeft", "mKneeLeft", [-0.029, 0.001, -0.468], [0.112, 0.0, -0.061]],
    ["mFootLeft", "mAnkleLeft", [0.112, 0.0, -0.061], [0.105, 0.008, 0.001]],
    ["mToeLeft", "mFootLeft", [0.109, 0.0, 0.0], [0.02, 0.0, 0.0]],
    ["mHandThumb1Left", "mWristLeft", [0.031, 0.026, 0.004], [0.028, 0.032, 0.0]],
    ["mHandThumb2Left", "mHandThumb1Left", [0.028, 0.032, -0.001], [0.023, 0.031, 0.0]],
    ["mHandThumb3Left", "mHandThumb2Left", [0.023, 0.031, -0.001], [0.015, 0.025, 0.0]],
    ["mHandIndex1Left", "mWristLeft", [0.038, 0.097, 0.015], [0.017, 0.036, -0.006]],
    ["mHandIndex2Left", "mHandIndex1Left", [0.017, 0.036, -0.006], [0.014, 0.032, -0.006]],
    ["mHandIndex3Left", "mHandIndex2Left", [0.014, 0.032, -0.006], [0.011, 0.025, -0.004]],
    ["mHandMiddle1Left", "mWristLeft", [0.013, 0.101, 0.015], [-0.001, 0.04, -0.006]],
    ["mHandMiddle2Left", "mHandMiddle1Left", [-0.001, 0.04, -0.006], [-0.001, 0.049, -0.008]],
    ["mHandMiddle3Left", "mHandMiddle2Left", [-0.001, 0.049, -0.008], [-0.002, 0.033, -0.006]],
    ["mHandRing1Left", "mWristLeft", [-0.01, 0.099, 0.009], [-0.013, 0.038, -0.008]],
    ["mHandRing2Left", "mHandRing1Left", [-0.013, 0.038, -0.008], [-0.013, 0.04, -0.009]],
    ["mHandRing3Left", "mHandRing2Left", [-0.013, 0.04, -0.009], [-0.01, 0.028, -0.006]],
    ["mHandPinky1Left", "mWristLeft", [-0.031, 0.095, 0.003], [-0.024, 0.025, -0.006]],
    ["mHandPinky2Left", "mHandPinky1Left", [-0.024, 0.025, -0.006], [-0.015, 0.018, -0.004]],
    ["mHandPinky3Left", "mHandPinky2Left", [-0.015, 0.018, -0.004], [-0.013, 0.016, -0.004]],
    ["mCollarRight", "mChest", [-0.021, -0.085, 0.165], [0.0, -0.079, 0.0]],
    ["mShoulderRight", "mCollarRight", [0.0, -0.079, 0.0], [0.0, -0.247, 0.0]],
    ["mElbowRight", "mShoulderRight", [0.0, -0.248, 0.0], [0.0, -0.205, 0.0]],
    ["mWristRight", "mElbowRight", [0.0, -0.205, 0.0], [0.0, -0.06, 0.0]],
    ["mHipRight", "mPelvis", [0.034, -0.129, -0.041], [-0.001, 0.049, -0.491]],
    ["mKneeRight", "mHipRight", [-0.001, 0.049, -0.491], [-0.029, 0.0, -0.469]],
    ["mAnkleRight", "mKneeRight", [-0.029, 0.0, -0.468], [0.112, 0.0, -0.061]],
    ["mFootRight", "mAnkleRight", [0.112, 0.0, -0.061], [0.105, -0.01, 0.0]],
    ["mToeRight", "mFootRight", [0.109, 0.0, 0.0], [0.02, 0.0, 0.0]],
    ["mHandThumb1Right", "mWristRight", [0.031, -0.026, 0.004], [0.028, -0.032, 0.0]],
    ["mHandThumb2Right", "mHandThumb1Right", [0.028, -0.032, -0.001], [0.023, -0.031, 0.0]],
    ["mHandThumb3Right", "mHandThumb2Right", [0.023, -0.031, -0.001], [0.015, -0.025, 0.0]],
    ["mHandIndex1Right", "mWristRight", [0.038, -0.097, 0.015], [0.017, -0.036, -0.006]],
    ["mHandIndex2Right", "mHandIndex1Right", [0.017, -0.036, -0.006], [0.014, -0.032, -0.006]],
    ["mHandIndex3Right", "mHandIndex2Right", [0.014, -0.032, -0.006], [0.011, -0.025, -0.004]],
    ["mHandMiddle1Right", "mWristRight", [0.013, -0.101, 0.015], [-0.001, -0.04, -0.006]],
    ["mHandMiddle2Right", "mHandMiddle1Right", [-0.001, -0.04, -0.006], [-0.001, -0.049, -0.008]],
    ["mHandMiddle3Right", "mHandMiddle2Right", [-0.001, -0.049, -0.008], [-0.002, -0.033, -0.006]],
    ["mHandRing1Right", "mWristRight", [-0.01, -0.099, 0.009], [-0.013, -0.038, -0.008]],
    ["mHandRing2Right", "mHandRing1Right", [-0.013, -0.038, -0.008], [-0.013, -0.04, -0.009]],
    ["mHandRing3Right", "mHandRing2Right", [-0.013, -0.04, -0.009], [-0.01, -0.028, -0.006]],
    ["mHandPinky1Right", "mWristRight", [-0.031, -0.095, 0.003], [-0.024, -0.025, -0.006]],
    ["mHandPinky2Right", "mHandPinky1Right", [-0.024, -0.025, -0.006], [-0.015, -0.018, -0.004]],
    ["mHandPinky3Right", "mHandPinky2Right", [-0.015, -0.018, -0.004], [-0.013, -0.016, -0.004]],
  ];
  const skeleton = {
    PELVIS_HEIGHT: 1.067,
    bones: BONES.map(([name, parent, offset, end]) => ({ name, parent, offset, end })),
  };
  if (typeof module !== "undefined" && module.exports) module.exports = skeleton;
  else (root.M2S = root.M2S || {}).skeleton = skeleton;
})(this);
