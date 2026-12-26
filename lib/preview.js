/* Stick-figure player for the web page and the comparison report (browser only).
 * A clip is {dt, frames: [{jointName: [x, y, z]}]} in SL axes, metres. */
(function (root) {
  "use strict";

  const EDGES = [];
  const chain = (...names) => { for (let i = 1; i < names.length; i++) EDGES.push([names[i - 1], names[i]]); };
  chain("mPelvis", "mTorso", "mChest", "mNeck", "mHead", "headTop");
  for (const s of ["Left", "Right"]) {
    chain("mChest", "mCollar" + s, "mShoulder" + s, "mElbow" + s, "mWrist" + s);
    chain("mPelvis", "mHip" + s, "mKnee" + s, "mAnkle" + s, "mFoot" + s, "mToe" + s);
    for (const f of ["Thumb", "Index", "Middle", "Ring", "Pinky"]) {
      chain("mWrist" + s, `mHand${f}1${s}`, `mHand${f}2${s}`, `mHand${f}3${s}`);
    }
  }
  EDGES.push(["headTop", "nose"]);

  const colorOf = (a) => (a.includes("Left") || a.includes("headTop") ? "#e8833a" : a.includes("Right") ? "#3a8fe8" : "#8a8a8a");

  /**
   * @param host element to fill
   * @param panels [{title, clip, reference?}] reference = clip drawn faintly behind
   */
  function player(host, panels) {
    host.innerHTML =
      '<div class="pv-bar"><button type="button" data-k="play">Pause</button>' +
      '<input type="range" data-k="seek" min="0" value="0" step="1" aria-label="Frame">' +
      '<span data-k="label"></span>' +
      '<label>speed <select data-k="speed"><option value="0.1">0.1x</option><option value="0.25">0.25x</option><option value="1" selected>1x</option></select></label>' +
      '<label><input type="checkbox" data-k="ref" checked> overlay source</label>' +
      '<button type="button" data-view="front">Front</button><button type="button" data-view="side">Side</button><button type="button" data-view="top">Top</button>' +
      '<label><input type="checkbox" data-k="hands"> zoom on hands</label></div>' +
      '<div class="pv-grid"></div>' +
      '<p class="pv-hint">Drag to orbit, wheel to zoom. Orange = avatar left, blue = right, dashed grey = source.</p>';
    const el = (k) => host.querySelector(`[data-k="${k}"]`);
    const grid = host.querySelector(".pv-grid");
    const canvases = panels.map((p) => {
      const box = document.createElement("figure");
      const caption = document.createElement("figcaption");
      caption.textContent = p.title;
      const canvas = document.createElement("canvas");
      box.append(caption, canvas);
      grid.append(box);
      return canvas;
    });

    const count = Math.max(...panels.map((p) => p.clip.frames.length));
    const dt = panels[0].clip.dt;
    el("seek").max = count - 1;
    let yaw = 0.6, pitch = 0.15, zoom = 1, time = 0, playing = true, last = null;

    const views = { front: [0, 0], side: [Math.PI / 2, 0], top: [0, Math.PI / 2] };
    host.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => ([yaw, pitch] = views[b.dataset.view])));
    el("play").addEventListener("click", () => { playing = !playing; el("play").textContent = playing ? "Pause" : "Play"; });
    el("seek").addEventListener("input", () => { time = el("seek").value * dt; playing = false; el("play").textContent = "Play"; });
    let drag = null;
    grid.addEventListener("pointerdown", (e) => { drag = [e.clientX, e.clientY]; grid.setPointerCapture(e.pointerId); });
    grid.addEventListener("pointerup", () => (drag = null));
    grid.addEventListener("pointermove", (e) => {
      if (!drag) return;
      yaw -= (e.clientX - drag[0]) * 0.01;
      pitch = Math.max(-1.57, Math.min(1.57, pitch + (e.clientY - drag[1]) * 0.01));
      drag = [e.clientX, e.clientY];
    });
    grid.addEventListener("wheel", (e) => { e.preventDefault(); zoom *= Math.exp(-e.deltaY * 0.001); }, { passive: false });

    function draw(canvas, panel, frame) {
      const ratio = window.devicePixelRatio || 1;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
      const g = canvas.getContext("2d");
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, w, h);
      const pose = panel.clip.frames[Math.min(frame, panel.clip.frames.length - 1)];
      const hands = el("hands").checked;
      // Follow the hips horizontally so travelling animations stay in view.
      const centre = hands ? pose.mWristRight : [pose.mPelvis[0], pose.mPelvis[1], 0.95];
      const size = h * (hands ? 2.6 : 0.43) * zoom;
      const project = (p) => {
        const x = p[0] - centre[0], y = p[1] - centre[1], z = p[2] - centre[2];
        // yaw 0 looks at the avatar's face: its left is on our right.
        const right = y * Math.cos(yaw) - x * Math.sin(yaw);
        const depth = x * Math.cos(yaw) + y * Math.sin(yaw);
        const up = z * Math.cos(pitch) - depth * Math.sin(pitch);
        return [w / 2 + right * size, h / 2 - up * size];
      };
      g.lineWidth = 1;
      g.strokeStyle = "rgba(128,128,128,.25)";
      for (let i = -4; i <= 4; i++) {
        for (const [a, b] of [[[i * 0.25, -1, 0], [i * 0.25, 1, 0]], [[-1, i * 0.25, 0], [1, i * 0.25, 0]]]) {
          g.beginPath();
          g.moveTo(...project([a[0] + centre[0], a[1] + centre[1], 0]));
          g.lineTo(...project([b[0] + centre[0], b[1] + centre[1], 0]));
          g.stroke();
        }
      }
      const figure = (f, faint) => {
        g.setLineDash(faint ? [4, 3] : []);
        for (const [a, b] of EDGES) {
          if (!f[a] || !f[b]) continue;
          g.strokeStyle = faint ? "rgba(128,128,128,.9)" : colorOf(b);
          g.lineWidth = faint ? 1.5 : /Hand/.test(b) ? 1.6 : 3;
          g.beginPath();
          g.moveTo(...project(f[a]));
          g.lineTo(...project(f[b]));
          g.stroke();
        }
        g.setLineDash([]);
      };
      if (panel.reference && el("ref").checked) figure(panel.reference.frames[Math.min(frame, panel.reference.frames.length - 1)], true);
      figure(pose, false);
    }

    function tick(now) {
      if (!host.isConnected || host.dataset.run !== run) return;
      if (playing && last !== null) time = (time + ((now - last) / 1000) * Number(el("speed").value)) % (count * dt);
      last = now;
      const frame = Math.min(count - 1, Math.floor(time / dt + 1e-6));
      el("seek").value = frame;
      el("label").textContent = `frame ${frame + 1}/${count} · ${(frame * dt).toFixed(2)} s`;
      panels.forEach((p, i) => draw(canvases[i], p, frame));
      requestAnimationFrame(tick);
    }
    const run = String(Math.random());
    host.dataset.run = run;
    requestAnimationFrame(tick);
  }

  const CSS =
    ".pv-bar{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin:8px 0}" +
    ".pv-bar input[type=range]{flex:1;min-width:180px}" +
    ".pv-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px;touch-action:none;cursor:grab}" +
    ".pv-grid figure{margin:0;border:1px solid #8885;border-radius:8px;padding:6px}" +
    ".pv-grid figcaption{font-weight:600;text-align:center}" +
    ".pv-grid canvas{width:100%;height:520px;display:block}" +
    ".pv-hint{opacity:.7;font-size:13px}";

  const style = document.createElement("style");
  style.textContent = CSS;
  document.head.append(style);
  (root.M2S = root.M2S || {}).preview = { player };
})(this);
