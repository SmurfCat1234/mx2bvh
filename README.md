# mx2bvh

Convert [Mixamo](https://www.mixamo.com) animations to Second Life, with Bento
fingers. No Blender, no paid add-on, no dependencies.

**[Try it in your browser](https://smurfcat1234.github.io/mx2bvh/)**

Original tool by Pluto ([p1u3o](https://github.com/p1u3o/mx2bvh)); this fork
reworks it. The changes are MIT licensed; see [NOTICE.md](NOTICE.md) for what
the licence does not cover.

## Use it

**In the browser:** open `index.html`, drop a `.dae` file, check the preview,
download. Nothing is uploaded anywhere.

**On the command line** (Node 18 or newer):

```sh
node mix2bvh.js walk.dae --anim        # -> walk.anim (recommended)
node mix2bvh.js walk.dae walk.bvh      # -> BVH
node mix2bvh.js my-folder --anim --out converted
node mix2bvh.js --help
```

In Mixamo, download as **Collada (.dae)**; "without skin" is fine. In the
viewer use *Build > Upload > Animation* and pick the file. The upload window
previews it on your avatar before you pay.

## Only some body parts

Switch parts off on the web page, or use `--upper-body` or
`--skip head,arm-left,legs`. A part that is left out is not in the file, so in
world it keeps following your AO or whatever else is playing. Without the hips
the animation does not move or lower the avatar. Fingers have their own switch
(`--no-fingers`); a left-out arm takes its fingers with it. Without the hips the
upper body keeps the source's lean but not its turning. One exception: any
Second Life animation file also sets the old, non-Bento hand shape to "relaxed".

## .anim or .bvh?

Prefer `.anim`. The viewer's BVH importer drops keyframes and joints that do
not move from rest, which costs a few degrees of precision. With `.anim` the
file says exactly what plays, including priority, loop and ease.

## How accurate is it?

Measured on the three sample animations, as the viewer would play them
(`npm run score`):

| | old BVH | new .anim |
|---|---|---|
| arm, leg and finger direction, worst | 3.4 deg | 0.6 deg |
| planted foot height in the crouched attack, mean | 14.9 cm | 0.5 cm |
| palm facing, mean | about 21 deg | about 12.5 deg |

Two measures are worse than before: the chest faces about 2 degrees further off
(constant), and a foot can point up to about 8 degrees off, because feet copy the
source rotation so that they stay flat on the floor. The remaining palm and chest
difference is constant: the two rest skeletons are not the same shape. These numbers come from an emulation of the viewer's
importer (`test/viewer_sim.js`), not from a session in world.

## How it works

Each Second Life joint takes the rotation its Mixamo bone has relative to the
T-pose, which keeps twist. Arm, leg and finger bones are then lined up exactly
with the source bone. Files without skin contain no T-pose, so it is rebuilt
from Mixamo's bone axis convention. Hip movement is scaled to the length of the
Second Life legs and measured from standing height, so crouching and lying
animations stay on the ground.

Limits Second Life sets: 60 seconds, 250,000 bytes, hips within 5 m.

Not supported: FBX files, face bones, and characters that are not Mixamo rigs.

## Development

```sh
npm test            # samples, synthetic poses, file formats, command line
npm run score       # old converter against new
npm run compare     # writes compare.html: source, old and new side by side
```

`sh tools/publish-site.sh` updates the web page (the `gh-pages` branch) from the
last commit.

`lib/` is the converter (shared by the browser and Node). `test/viewer_sim.js`
ports the viewer's importer and shares no code with `lib/`.
`test/legacy/` keeps the first version for comparison.

The skeleton values come from `avatar_skeleton.xml` and the import behaviour
from `llbvhloader.cpp` and `llkeyframemotion.cpp` in
[secondlife/viewer](https://github.com/secondlife/viewer) (LGPL-2.1,
Copyright Linden Research, Inc.).
