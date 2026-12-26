/* Reads the skeleton and animation out of a Mixamo Collada (.dae) file.
 * No dependencies, so it runs the same in Node and in a browser.
 * Matrices are row-major 4x4 arrays, as written in Collada. */
(function (root) {
  "use strict";
  const inNode = typeof module !== "undefined" && module.exports;
  const Q = inNode ? require("./qmath.js") : root.M2S.qmath;

  /** Blend two joint matrices: rotation by slerp, position linearly. */
  function mixMatrix(a, b, t) {
    const quat = (m) => {
      const x = Q.norm([m[0], m[4], m[8]]);
      const y = Q.norm([m[1], m[5], m[9]]);
      return Q.fromColumns(x, y, Q.cross(x, y));
    };
    const q = Q.slerp(quat(a), quat(b), t);
    // A scaled wrapper node is part of the root's matrices: keep that scale.
    const size = (m, c) => Math.hypot(m[c], m[c + 4], m[c + 8]);
    const [x, y, z] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((v, c) =>
      Q.scale(Q.rotate(q, v), size(a, c) + (size(b, c) - size(a, c)) * t));
    const p = [3, 7, 11].map((i) => a[i] + (b[i] - a[i]) * t);
    return [x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2], 0, 0, 0, 1];
  }

  /**
   * Mixamo's "keyframe reduction" gives every bone its own key times. Put all
   * tracks on one evenly spaced time line so that frame n means the same
   * instant everywhere.
   */
  function resample(tracks) {
    const list = Object.values(tracks);
    let start = Infinity, end = -Infinity, step = Infinity;
    for (const { times } of list) {
      start = Math.min(start, times[0]);
      end = Math.max(end, times[times.length - 1]);
      for (let i = 1; i < times.length; i++) {
        const d = times[i] - times[i - 1];
        if (d > 1e-4) step = Math.min(step, d);
      }
    }
    if (!Number.isFinite(step)) return [start];
    step = Math.max(step, 1 / 60);
    const count = Math.round((end - start) / step) + 1;
    if (count > 36000) throw new Error("Animation is far too long");
    const line = Array.from({ length: count }, (_, i) => (count > 1 ? start + ((end - start) * i) / (count - 1) : start));
    const same = (t) => t.length === count && t.every((v, i) => Math.abs(v - line[i]) < 1e-3);
    for (const track of list) {
      if (same(track.times)) continue;
      const { times, mats } = track;
      let k = 0;
      track.mats = line.map((t) => {
        while (k < times.length - 2 && times[k + 1] <= t) k++;
        if (t <= times[0] || times.length === 1) return mats[0];
        if (t >= times[times.length - 1]) return mats[mats.length - 1];
        return mixMatrix(mats[k], mats[k + 1], (t - times[k]) / (times[k + 1] - times[k]));
      });
      track.times = line;
    }
    return line;
  }

  /** Minimal XML parser: elements, attributes and text. Enough for Collada. */
  function parseXml(text) {
    const top = { tag: "#root", attrs: {}, children: [], text: "" };
    const stack = [top];
    const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<\/\s*([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
    let m;
    while ((m = re.exec(text))) {
      const current = stack[stack.length - 1];
      if (m[1]) {
        if (stack.length < 2 || current.tag !== m[1]) throw new Error("Broken XML: unexpected </" + m[1] + ">");
        stack.pop();
      } else if (m[2]) {
        const node = { tag: m[2], attrs: {}, children: [], text: "" };
        const attrRe = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let a;
        while ((a = attrRe.exec(m[3]))) node.attrs[a[1]] = a[2] !== undefined ? a[2] : a[3];
        current.children.push(node);
        if (!m[4]) stack.push(node);
      } else if (m[5]) {
        current.text += m[5];
      }
    }
    if (stack.length !== 1) throw new Error("Broken XML: file ends inside <" + stack[stack.length - 1].tag + ">");
    return top;
  }

  const child = (node, tag) => node.children.find((c) => c.tag === tag);
  const childrenOf = (node, tag) => node.children.filter((c) => c.tag === tag);
  function findAll(node, tag, out = []) {
    for (const c of node.children) {
      if (c.tag === tag) out.push(c);
      findAll(c, tag, out);
    }
    return out;
  }
  function numbers(node) {
    const values = node.text.trim().split(/\s+/).map(Number);
    if (values.some((v) => !Number.isFinite(v))) throw new Error("Non-numeric data in <" + node.tag + ">");
    return values;
  }

  /** "mixamorig_Hips", "mixamorig:Hips", "mixamorig1_Hips" -> "Hips". */
  const boneName = (id) => String(id || "").replace(/^.*?mixamorig\d*[_:]/i, "");

  const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  function mul4(a, b) {
    const o = new Array(16);
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + a[r * 4 + 3] * b[12 + c];
      }
    }
    return o;
  }

  function localMatrix(node) {
    let m = IDENTITY;
    for (const c of node.children) {
      let step = null;
      if (c.tag === "matrix") step = numbers(c);
      else if (c.tag === "translate") {
        const [x, y, z] = numbers(c);
        step = [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
      } else if (c.tag === "rotate") {
        const [x, y, z, deg] = numbers(c);
        const l = Math.hypot(x, y, z) || 1;
        const [u, v, w] = [x / l, y / l, z / l];
        const r = (deg * Math.PI) / 180;
        const C = Math.cos(r), S = Math.sin(r), T = 1 - C;
        step = [
          T * u * u + C, T * u * v - S * w, T * u * w + S * v, 0,
          T * u * v + S * w, T * v * v + C, T * v * w - S * u, 0,
          T * u * w - S * v, T * v * w + S * u, T * w * w + C, 0,
          0, 0, 0, 1,
        ];
      } else if (c.tag === "scale") {
        const [x, y, z] = numbers(c);
        step = [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
      }
      if (step) m = mul4(m, step);
    }
    return m;
  }

  /**
   * @returns {{unit:number, up:string, joints:Object<string,{parent:?string, rest:number[]}>,
   *            order:string[], times:number[], tracks:Object<string,{times:number[], mats:number[][]}>}}
   */
  function parseDae(text) {
    const doc = parseXml(text);
    const collada = child(doc, "COLLADA");
    if (!collada) throw new Error("Not a Collada (.dae) file");
    const asset = child(collada, "asset");
    const unitNode = asset && child(asset, "unit");
    const upNode = asset && child(asset, "up_axis");
    const unit = unitNode ? Number(unitNode.attrs.meter || 1) : 1;
    const up = upNode ? upNode.text.trim() : "Y_UP";

    const scenes = child(collada, "library_visual_scenes");
    if (!scenes) throw new Error("No <library_visual_scenes> in this file");

    const joints = {};
    const order = [];
    const idToName = {};
    // `pre` carries transforms of non-joint wrapper nodes (e.g. an armature).
    (function walk(node, parent, pre) {
      for (const c of childrenOf(node, "node")) {
        const id = c.attrs.id || c.attrs.name || "";
        const isJoint = c.attrs.type === "JOINT" || /mixamorig/i.test(id);
        if (!isJoint) {
          walk(c, parent, mul4(pre, localMatrix(c)));
          continue;
        }
        const name = boneName(c.attrs.name || id);
        idToName[id] = name;
        if (c.attrs.sid) idToName[c.attrs.sid] = name;
        joints[name] = { parent, rest: parent ? localMatrix(c) : mul4(pre, localMatrix(c)), pre: parent ? null : pre };
        order.push(name);
        walk(c, name, IDENTITY);
      }
    })({ children: findAll(scenes, "visual_scene").flatMap((s) => s.children) }, null, IDENTITY);
    if (!joints.Hips) throw new Error("No mixamorig Hips joint found. Is this a Mixamo character?");

    const tracks = {};
    for (const lib of childrenOf(collada, "library_animations")) {
      for (const anim of findAll(lib, "animation")) {
        const sources = {};
        for (const s of childrenOf(anim, "source")) sources["#" + s.attrs.id] = s;
        const samplers = {};
        for (const s of childrenOf(anim, "sampler")) samplers["#" + s.attrs.id] = s;
        for (const channel of childrenOf(anim, "channel")) {
          const [targetId, targetPath = ""] = (channel.attrs.target || "").split("/");
          const name = idToName[targetId] || boneName(targetId);
          if (!joints[name]) continue;
          const sampler = samplers[channel.attrs.source] || child(anim, "sampler");
          const input = {};
          for (const i of childrenOf(sampler, "input")) input[i.attrs.semantic] = sources[i.attrs.source];
          const times = numbers(child(input.INPUT, "float_array"));
          const values = numbers(child(input.OUTPUT, "float_array"));
          if (values.length !== times.length * 16) {
            throw new Error(`Animation of ${name} ("${targetPath}") is not one matrix per key. Export Collada with baked matrices.`);
          }
          const mats = times.map((_, i) => {
            const m = values.slice(i * 16, i * 16 + 16);
            return joints[name].parent ? m : mul4(joints[name].pre, m);
          });
          tracks[name] = { times, mats };
        }
      }
    }
    if (!Object.keys(tracks).length) throw new Error("This file has no animation");

    const times = resample(tracks);
    return { unit, up, joints, order, times, tracks };
  }

  const api = { parseDae, parseXml, mul4, boneName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else (root.M2S = root.M2S || {}).collada = api;
})(this);
