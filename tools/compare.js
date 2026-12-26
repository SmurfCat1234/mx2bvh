#!/usr/bin/env node
/* Writes compare.html: source animation, old converter and new converter side
 * by side, each played back the way the SL viewer would.
 * Usage: node tools/compare.js [-o compare.html] [file.dae ...] */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { load, convert } = require("../lib/convert.js");
const { sourceClip } = require("../lib/joints.js");
const skeleton = require("../lib/sl_skeleton.js");
const legacy = require("../test/legacy/mix2bvh.original.js");
const { importBvh, readAnim, pose, vrot } = require("../test/viewer_sim.js");
const { sourcePositions, score } = require("../test/metrics.js");

const root = path.join(__dirname, "..");
const round = (frame) => Object.fromEntries(Object.entries(frame).map(([k, v]) => [k, v.map((n) => +n.toFixed(4))]));

function played(motion, times, dt) {
  return {
    dt,
    frames: times.map((t) => {
      const p = pose(motion, skeleton.bones, t);
      const pos = p.pos;
      const tip = (from, v) => vrot(v, p.world.mHead).map((n, i) => from[i] + n);
      pos.headTop = tip(pos.mHead, [0, 0, 0.14]);
      pos.nose = tip(pos.headTop, [0.1, 0, -0.05]);
      return round(pos);
    }),
  };
}

function oldMotion(file) {
  const tmp = path.join(os.tmpdir(), `mx2bvh-old-${process.pid}.bvh`);
  try {
    legacy.convert(file, tmp);
    return importBvh(fs.readFileSync(tmp, "utf8"));
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function clipFor(file) {
  const text = fs.readFileSync(file, "utf8");
  const { dae, motion } = load(text);
  const raw = sourceClip(dae, motion);
  const source = { dt: raw.dt, frames: raw.frames.map(round) };
  const times = motion.times;
  const truth = sourcePositions(text);
  const panels = [{ title: "Mixamo source", clip: source }];
  const rows = {};
  const add = (title, make) => {
    try {
      const result = make();
      panels.push({ title, clip: played(result, times, motion.dt), reference: source });
      rows[title] = score(truth, result);
    } catch (error) {
      panels.push({ title: `${title}: FAILED (${error.message})`, clip: source });
    }
  };
  add("Old converter (BVH upload)", () => oldMotion(file));
  add("New converter (.anim upload)", () => readAnim(convert(text, { format: "anim" }).data));
  return { name: path.basename(file, ".dae"), panels, rows };
}

function main(argv) {
  let out = path.join(root, "compare.html");
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "-o") out = argv[++i];
    else files.push(argv[i]);
  }
  if (!files.length) files.push(...fs.readdirSync(root).filter((n) => n.endsWith(".dae")).map((n) => path.join(root, n)));
  const clips = files.map(clipFor);
  const script = (n) => fs.readFileSync(path.join(root, "lib", n), "utf8").replace(/<\/script/gi, "<\\/script");
  // In the report, the source is referenced by index to keep the file small.
  const data = JSON.stringify(
    clips.map((c) => ({ ...c, panels: c.panels.map((p) => ({ title: p.title, clip: p.clip, ref: !!p.reference })) }))
  ).replace(/</g, "\\u003c");
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>mx2bvh comparison</title>
<style>:root{color-scheme:light dark}body{font:14px system-ui,sans-serif;margin:16px}table{border-collapse:collapse;margin-top:12px}td,th{border:1px solid #8886;padding:4px 10px;text-align:right}td:first-child{text-align:left}</style>
</head><body>
<h1>Mixamo to Second Life: old vs new</h1>
<p><label>Animation <select id="pick"></select></label></p>
<div id="player"></div>
<table id="scores"></table>
<p>Numbers are mean / worst over all frames, measured on joint positions as the viewer would play each file. "Palm facing" and "chest facing" include a constant difference between the SL and Mixamo rest skeletons.</p>
<script>${script("preview.js")}</script>
<script>
const clips = ${data};
const pick = document.getElementById("pick");
clips.forEach((c, i) => pick.add(new Option(c.name, i)));
function show() {
  const c = clips[pick.value];
  const source = c.panels[0].clip;
  M2S.preview.player(document.getElementById("player"), c.panels.map((p) => ({ title: p.title, clip: p.clip, reference: p.ref ? source : null })));
  const table = document.getElementById("scores");
  table.textContent = "";
  const names = Object.keys(c.rows);
  const row = (cells, tag) => { const tr = table.insertRow(); cells.forEach((v) => { const td = document.createElement(tag); td.textContent = v; tr.append(td); }); };
  row(["measure", ...names], "th");
  for (const m of Object.keys(c.rows[names[0]])) row([m, ...names.map((n) => c.rows[n][m].mean.toFixed(1) + " / " + c.rows[n][m].max.toFixed(1))], "td");
}
pick.addEventListener("change", show);
show();
</script>
</body></html>
`;
  fs.writeFileSync(out, html);
  console.log(`${out} (${(html.length / 1e6).toFixed(1)} MB)`);
}

main(process.argv.slice(2));
