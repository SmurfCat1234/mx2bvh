#!/usr/bin/env node
/* Old converter vs new, as the SL viewer would play them.
 * Usage: node tools/score.js [file.dae ...]   (default: the samples) */
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { convert } = require("../lib/convert.js");
const legacy = require("../test/legacy/mix2bvh.original.js");
const { importBvh, readAnim } = require("../test/viewer_sim.js");
const { sourcePositions, score } = require("../test/metrics.js");

function outputs(file) {
  const text = fs.readFileSync(file, "utf8");
  const list = {};
  const tmp = path.join(os.tmpdir(), `mx2bvh-old-${process.pid}.bvh`);
  try {
    legacy.convert(file, tmp);
    list["old bvh"] = importBvh(fs.readFileSync(tmp, "utf8"));
  } catch (error) {
    list["old bvh"] = { error: error.message };
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  list["new bvh"] = importBvh(convert(text).data);
  list["new anim"] = readAnim(convert(text, { format: "anim" }).data);
  return { text, list };
}

function main(files) {
  for (const file of files) {
    const { text, list } = outputs(file);
    const source = sourcePositions(text);
    const scores = {};
    console.log(`\n## ${path.basename(file)} (${source.length} frames)`);
    for (const [name, motion] of Object.entries(list)) {
      if (motion.error) console.log(`${name}: FAILED: ${motion.error}`);
      else scores[name] = score(source, motion);
    }
    const names = Object.keys(scores);
    console.log(`| mean / worst | ${names.join(" | ")} |\n|---|${names.map(() => "---").join("|")}|`);
    for (const metric of Object.keys(scores[names[0]])) {
      const cell = (n) => `${scores[n][metric].mean.toFixed(1)} / ${scores[n][metric].max.toFixed(1)}`;
      console.log(`| ${metric} | ${names.map(cell).join(" | ")} |`);
    }
  }
}

const args = process.argv.slice(2);
const root = path.join(__dirname, "..");
main(args.length ? args : fs.readdirSync(root).filter((n) => n.endsWith(".dae") && n !== "demo.dae").map((n) => path.join(root, n)));
