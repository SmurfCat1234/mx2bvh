#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { convert } = require("./lib/convert.js");

const HELP = `Convert Mixamo Collada (.dae) animations to Second Life.

Usage: node mix2bvh.js <file.dae | folder> ... [options]
       node mix2bvh.js <file.dae> <out.bvh | out.anim>

Options:
  --anim              write .anim (recommended) instead of .bvh
  --out <dir>         write the results into this folder
  --in-place          drop horizontal hip movement
  --no-fingers        leave the hands alone
  --upper-body        leave out hips and legs (same as --skip hips,legs)
  --skip <parts>      do not import these: hips, spine, head, arms, arm-left,
                      arm-right, legs, leg-left, leg-right (comma separated)
  --finger-spread     keep SL's splayed hand shape; fingers only copy curl
  --no-scale          do not scale hip movement to SL leg length
  --start <s> --end <s>   cut the animation (seconds)
  --fps <n>           reduce the frame rate
  --priority <0-6>    .anim only (default 3)
  --loop              .anim only; with --loop-in / --loop-out (0..1)
  --ease-in <s> --ease-out <s>   .anim only (default 0.3)
  --tolerance <deg>   .anim only, key reduction (default 0.25)`;

const FLAGS = {
  "--anim": ["format", "anim"],
  "--in-place": ["inPlace", true],
  "--no-fingers": ["fingers", false],
  "--finger-spread": ["fingerSpread", true],
  "--no-scale": ["scale", false],
  "--loop": ["loop", true],
};
const NUMBERS = {
  "--start": "start", "--end": "end", "--fps": "fps", "--priority": "priority",
  "--loop-in": "loopIn", "--loop-out": "loopOut", "--ease-in": "easeIn",
  "--ease-out": "easeOut", "--tolerance": "tolerance",
};

function parseArgs(argv) {
  const options = {};
  const files = [];
  let out;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") return { help: true };
    else if (a === "--skip" || a === "--upper-body") {
      const list = a === "--skip" ? argv[++i] : "hips,legs";
      if (!list || list.startsWith("--")) throw new Error("--skip needs a list of body parts");
      const both = (p) => (p === "arms" || p === "legs" ? [p.slice(0, -1) + "-left", p.slice(0, -1) + "-right"] : [p]);
      options.skip = (options.skip || []).concat(list.split(",").flatMap((p) => both(p.trim())));
    } else if (FLAGS[a]) options[FLAGS[a][0]] = FLAGS[a][1];
    else if (NUMBERS[a]) {
      const v = Number(argv[++i]);
      if (argv[i] === undefined || !Number.isFinite(v)) throw new Error(`${a} needs a number`);
      options[NUMBERS[a]] = v;
    } else if (a === "--out") {
      out = argv[++i];
      if (!out) throw new Error("--out needs a folder");
    } else if (a.startsWith("--")) throw new Error(`Unknown option ${a}`);
    else files.push(a);
  }
  return { options, files, out };
}

function jobs({ options, files, out }) {
  // Old form: input.dae output.bvh
  if (files.length === 2 && /\.(bvh|anim)$/i.test(files[1])) {
    const format = files[1].toLowerCase().endsWith(".anim") ? "anim" : "bvh";
    return [{ input: files[0], output: files[1], options: { ...options, format } }];
  }
  const inputs = files.flatMap((f) =>
    fs.statSync(f).isDirectory()
      ? fs.readdirSync(f).filter((n) => /\.dae$/i.test(n)).map((n) => path.join(f, n))
      : [f]
  );
  const ext = options.format === "anim" ? ".anim" : ".bvh";
  return inputs.map((input) => {
    const name = path.basename(input).replace(/\.dae$/i, "") + ext;
    return { input, output: path.join(out || path.dirname(input), name), options };
  });
}

function main(argv) {
  let list;
  try {
    const args = parseArgs(argv);
    if (args.help || !args.files.length) {
      console.log(HELP);
      return args.help ? 0 : 1;
    }
    list = jobs(args);
    if (args.out) fs.mkdirSync(args.out, { recursive: true });
    if (!list.length) throw new Error("No .dae files found");
  } catch (error) {
    console.error("Error: " + error.message);
    return 1;
  }
  let failed = 0;
  for (const job of list) {
    try {
      if (path.resolve(job.input) === path.resolve(job.output)) throw new Error("output would overwrite the input");
      const result = convert(fs.readFileSync(job.input, "utf8"), job.options);
      fs.writeFileSync(job.output, result.data);
      console.log(
        `${path.basename(job.output)}: ${result.motion.info.joints} joints, ${result.motion.info.frames} frames, ` +
          `${result.duration.toFixed(2)} s, ${result.bytes} bytes`
      );
      for (const w of result.warnings) console.log("  warning: " + w);
    } catch (error) {
      failed++;
      console.error(`${path.basename(job.input)}: ${error.message}`);
    }
  }
  return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { convert, main };
