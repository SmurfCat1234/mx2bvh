/* What the Second Life viewer will actually play.
 *
 * SPDX-License-Identifier: LGPL-2.1-only (LICENSES/LGPL-2.1.txt)
 * Derived from secondlife/viewer, Copyright Linden Research, Inc.
 * Ported to JavaScript, 2026.
 *
 * A port of the parts of secondlife/viewer that matter: the BVH importer
 * (llbvhloader.cpp: translations, optimize, serialize) and the .anim reader
 * (llkeyframemotion.cpp). It deliberately shares no code with lib/, so that it
 * can judge the converter. Quaternions here follow the viewer: a*b = a then b.
 */
"use strict";

const INCH = 0.02540005;
const DEG = Math.PI / 180;

const llmul = (a, b) => [
  b[3] * a[0] + b[0] * a[3] + b[1] * a[2] - b[2] * a[1],
  b[3] * a[1] + b[1] * a[3] + b[2] * a[0] - b[0] * a[2],
  b[3] * a[2] + b[2] * a[3] + b[0] * a[1] - b[1] * a[0],
  b[3] * a[3] - b[0] * a[0] - b[1] * a[1] - b[2] * a[2],
];
const prod = (...qs) => qs.reduce(llmul);
const conj = (q) => [-q[0], -q[1], -q[2], q[3]];
function normalize(q) {
  const l = Math.hypot(...q);
  return q.map((v) => v / l);
}
/** v * q */
function vrot(v, q) {
  const p = llmul(llmul(conj(q), [v[0], v[1], v[2], 0]), q);
  return [p[0], p[1], p[2]];
}
const axis = (deg, x, y, z) => {
  const s = Math.sin((deg * DEG) / 2);
  return [x * s, y * s, z * s, Math.cos((deg * DEG) / 2)];
};
function mayaQ(rot, order) {
  const q = { X: axis(rot[0], 1, 0, 0), Y: axis(rot[1], 0, 1, 0), Z: axis(rot[2], 0, 0, 1) };
  return prod(q[order[0]], q[order[1]], q[order[2]]);
}
function nlerp(t, a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  return normalize(a.map((v, i) => v * (1 - t) + s * b[i] * t));
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const u16 = (v, lo, hi) => Math.floor(((Math.max(lo, Math.min(hi, v)) - lo) * 65535) / (hi - lo));
function fromU16(n, lo, hi) {
  const v = lo + (n * (hi - lo)) / 65535;
  return Math.abs(v) < (hi - lo) / 65535 ? 0 : v;
}
function packedToQuat(x, y, z) {
  const t = 1 - (x * x + y * y + z * z);
  return normalize([x, y, z, t > 0 ? Math.sqrt(t) : 0]);
}

/** frameRot for the rows (0,1,0),(0,0,1),(1,0,0): BVH (x,y,z) -> SL (z,x,y). */
const FRAME = [0.5, 0.5, 0.5, 0.5];

function parseBvh(text) {
  const lines = text.split(/[\r\n]+/);
  if (!lines[0].includes("HIERARCHY")) throw new Error("no HIERARCHY");
  const joints = [];
  const stack = [];
  let i = 1;
  for (; i < lines.length && !lines[i].includes("MOTION"); i++) {
    const line = lines[i];
    if (line.includes("}")) { stack.pop(); continue; }
    if (line.includes("End Site")) {
      i += 3;
      stack.forEach((j, k) => { joints[j].depth = Math.max(joints[j].depth, stack.length - 1 - k); });
      continue;
    }
    const m = line.match(/(?:ROOT|JOINT)\s+(\S+)/);
    if (!m) throw new Error("bad line: " + line);
    stack.forEach((j, k) => { joints[j].depth = Math.max(joints[j].depth, stack.length - k); });
    const channels = lines[i + 3].trim().split(/\s+/);
    joints.push({
      name: m[1],
      depth: 0,
      count: +channels[1],
      order: channels.filter((c) => c.endsWith("rotation")).map((c) => c[0]),
      keys: [],
    });
    stack.push(joints.length - 1);
    i += 3;
  }
  if (joints[0].name !== "mPelvis" && joints[0].name !== "hip") throw new Error("root must be hip");
  const frames = +lines[++i].split(":")[1];
  const frameTime = +lines[++i].split(":")[1];
  for (let f = 0; f < frames; f++) {
    const v = lines[++i].trim().split(/\s+/).map(Number);
    let p = 0;
    for (const j of joints) {
      const key = { pos: [0, 0, 0], rot: [0, 0, 0] };
      if (j.count === 6) key.pos = [v[p++], v[p++], v[p++]];
      for (const a of j.order) key.rot["XYZ".indexOf(a)] = v[p++];
      j.keys.push(key);
    }
    if (p !== v.length) throw new Error(`frame ${f}: ${v.length} values, expected ${p}`);
  }
  return { joints, frames, frameTime };
}

/** BVH text -> {duration, joints:{name:{rot:[[t,q]], pos:[[t,p]]}}} as uploaded. */
function importBvh(text) {
  const { joints, frames, frameTime } = parseBvh(text);
  const duration = Math.max(frames - 1, 1) * frameTime;
  const out = { duration, joints: {} };
  for (const joint of joints) {
    // bvhStringToOrder reverses the channel letters.
    const order = [...joint.order].reverse();
    const pelvis = joint.name === "mPelvis";
    const keys = joint.keys.map((k) => ({ ...k, skipRot: false, skipPos: false }));
    const first = mayaQ(keys[0].rot, order);
    let posChanged = false;
    let rotChanged = false;
    let start = 0;
    if (keys.length === 1) rotChanged = true;
    else { keys[0].skipRot = keys[0].skipPos = true; start = 1; }

    let prev = start, goodPos = start, goodRot = start;
    let posRun = 2, rotRun = 2, diffMax = 0, keyMax = start;
    const threshold = 0.01 / Math.max(joint.depth * 0.33, 1);
    const moved = (q) => dist(vrot([1, 0, 0], first), vrot([1, 0, 0], q)) + dist(vrot([0, 1, 0], first), vrot([0, 1, 0], q));
    for (let k = start; k < keys.length; k++) {
      if (prev === goodPos) {
        if (dist(keys[prev].pos, keys[0].pos) > 0.001) posChanged = true;
      } else {
        const interp = keys[k].pos.map((v, i) => v + (keys[goodPos].pos[i] - v) / posRun);
        if (dist(keys[k].pos, keys[0].pos) > 0.001) posChanged = true;
        if (dist(interp, keys[prev].pos) < 0.03) { keys[prev].skipPos = true; posRun++; }
        else { posRun = 2; goodPos = prev; }
      }
      const test = mayaQ(keys[prev].rot, order);
      if (prev === goodRot) {
        if (moved(test) > 0.001) rotChanged = true;
      } else {
        const interp = nlerp(1 / rotRun, mayaQ(keys[k].rot, order), mayaQ(keys[goodRot].rot, order));
        if (moved(test) > 0.001) rotChanged = true;
        const off = dist(vrot([1, 0, 0], interp), vrot([1, 0, 0], test)) + dist(vrot([0, 1, 0], interp), vrot([0, 1, 0], test));
        if (off >= threshold || (k + 1 === keys.length && rotRun > 2)) {
          rotRun = 2;
          goodRot = prev;
          if (diffMax > 0) { keys[keyMax].skipRot = false; diffMax = 0; }
        } else {
          keys[prev].skipRot = true;
          rotRun++;
          if (off > diffMax) { diffMax = off; keyMax = k; }
        }
      }
      prev = k;
    }
    if (!(posChanged || rotChanged)) continue;

    const entry = { rot: [], pos: [] };
    keys.forEach((key, f) => {
      const time = Math.max(f - 1, 0) * frameTime;
      const stamp = fromU16(u16(time, 0, duration), 0, duration);
      if (!key.skipRot) {
        const inRot = mayaQ(key.rot, order);
        let q = prod(conj(FRAME), inRot, pelvis ? conj(first) : [0, 0, 0, 1], FRAME);
        if (q[3] < 0) q = q.map((v) => -v);
        const p = [0, 1, 2].map((c) => fromU16(u16(q[c], -1, 1), -1, 1));
        entry.rot.push([stamp, packedToQuat(...p)]);
      }
      if (pelvis && joint.count === 6 && !key.skipPos) {
        const rel = key.pos.map((v, i) => v - keys[0].pos[i]);
        const p = vrot(vrot(rel, conj(first)), FRAME).map((v) => fromU16(u16(v * INCH, -5, 5), -5, 5));
        entry.pos.push([stamp, p]);
      }
    });
    out.joints[joint.name] = entry;
  }
  return out;
}

/** .anim bytes -> the same shape, with the checks the viewer makes on upload. */
function readAnim(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 0;
  const get = (size, fn) => {
    const v = view[fn](at, true);
    at += size;
    return v;
  };
  const U16 = () => get(2, "getUint16");
  const S32 = () => get(4, "getInt32");
  const F32 = () => get(4, "getFloat32");
  const str = () => {
    let s = "";
    for (let c = view.getUint8(at++); c; c = view.getUint8(at++)) s += String.fromCharCode(c);
    return s;
  };
  const check = (ok, what) => { if (!ok) throw new Error("viewer would reject: " + what); };
  check(U16() === 1 && U16() === 0, "version");
  const priority = S32();
  check(priority >= -1 && priority <= 6, "priority " + priority);
  const duration = F32();
  check(duration > 0 && duration <= 60, "duration " + duration);
  str();
  const loopIn = F32(), loopOut = F32(), loop = S32(), easeIn = F32(), easeOut = F32();
  check(loopIn >= 0 && loopOut <= duration + 1e-4 && loopIn <= loopOut, "loop points");
  check(S32() <= 13, "hand pose");
  const count = S32();
  check(count > 0 && count <= 216, "joint count " + count);
  const out = { duration, priority, loop, loopIn, loopOut, easeIn, easeOut, joints: {} };
  for (let j = 0; j < count; j++) {
    const name = str();
    S32();
    const entry = { rot: [], pos: [] };
    const read = (list, make) => {
      const n = S32();
      check(n >= 0, "key count");
      let last = -1;
      for (let k = 0; k < n; k++) {
        const t = fromU16(U16(), 0, duration);
        check(t > last || k === 0, "key times must increase (" + name + ")");
        last = t;
        list.push([t, make(U16(), U16(), U16())]);
      }
    };
    read(entry.rot, (x, y, z) => packedToQuat(fromU16(x, -1, 1), fromU16(y, -1, 1), fromU16(z, -1, 1)));
    read(entry.pos, (x, y, z) => [fromU16(x, -5, 5), fromU16(y, -5, 5), fromU16(z, -5, 5)]);
    check(!out.joints[name], "duplicate joint " + name);
    out.joints[name] = entry;
  }
  check(S32() === 0, "constraints");
  check(at === bytes.byteLength, "trailing bytes");
  return out;
}

function sample(keys, t, mix) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const span = keys[i][0] - keys[i - 1][0];
      return mix(span ? (t - keys[i - 1][0]) / span : 1, keys[i - 1][1], keys[i][1]);
    }
  }
  return keys[keys.length - 1][1];
}

/**
 * Forward kinematics on the SL skeleton.
 * @returns {world:{joint:quat}, pos:{joint:[x,y,z]}, local:{joint:quat}} at time t
 */
function pose(motion, bones, t) {
  const world = {}, pos = {}, local = {};
  for (const bone of bones) {
    const j = motion.joints[bone.name];
    local[bone.name] = j && j.rot.length ? sample(j.rot, t, nlerp) : [0, 0, 0, 1];
    if (!bone.parent) {
      const delta = j && j.pos.length ? sample(j.pos, t, (u, a, b) => a.map((v, i) => v + (b[i] - v) * u)) : [0, 0, 0];
      world[bone.name] = local[bone.name];
      pos[bone.name] = bone.offset.map((v, i) => v + delta[i]);
    } else {
      world[bone.name] = llmul(local[bone.name], world[bone.parent]);
      const o = vrot(bone.offset, world[bone.parent]);
      pos[bone.name] = pos[bone.parent].map((v, i) => v + o[i]);
    }
  }
  return { world, pos, local };
}

module.exports = { importBvh, readAnim, pose, parseBvh, vrot };
