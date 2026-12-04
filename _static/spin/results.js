// Spin or Stay (adaptive) — results page for the oTree admin "Report" tab.
// Data: one object per finished player {switchCut, stairCuts, trials[...]} (see __init__.py).
const byId = (id) => document.getElementById(id);
const REAL = JSON.parse(byId("sos-data").textContent || "[]");
const DEMO_DATA = JSON.parse(byId("sos-demo").textContent || "[]");
let DEMO = false;

const ALPHAS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const MIXES = ["nothing", "middle", "top"];
const CUTS = [5, 15, 25, 35, 45, 55, 65, 75, 85, 95];
const MIX_COL = { nothing: "#257de0", middle: "#f47230", top: "#00a07a" };
const PRIZE_COL = { top: "#257de0", mid: "#f47230", none: "#d9d9e0" };
let N = { top: "TV", mid: "AirPods", mix: {} };
const MOVE = 10; // a move of more than one grid step (10 points) counts as "moved"
const VERS = ["plain", ...MIXES];
const VCOL = { plain: "#191919", ...MIX_COL };

// ---------- small helpers ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const median = (a) => { if (!a.length) return NaN; const b = [...a].sort((x, y) => x - y); const h = b.length >> 1; return b.length % 2 ? b[h] : (b[h - 1] + b[h]) / 2; };
const pct = (x, d = 0) => (x == null || isNaN(x) ? "–" : (100 * x).toFixed(d) + "%");
const sgn = (x, d = 0) => (isNaN(x) ? "–" : (x > 0 ? "+" : "") + x.toFixed(d));
const pfmt = (p) => (p < 0.001 ? "< 0.001" : "= " + p.toFixed(3));
function signTest(a, b) {
  const n = a + b; if (!n) return 1;
  const m = Math.min(a, b);
  const logC = (n, k) => { let s = 0; for (let i = 1; i <= k; i++) s += Math.log((n - k + i) / i); return s; };
  let p = 0; for (let i = 0; i <= m; i++) p += Math.exp(logC(n, i) - n * Math.LN2);
  return Math.min(1, 2 * p);
}
function modeOf(arr) { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); let best = null, n = 0; for (const [k, v] of m) if (v > n) { best = k; n = v; } return best; }
const svg = (W, H, body, maxw) => `<svg viewBox="0 0 ${W} ${H}" style="width:100%;${maxw ? "max-width:" + maxw + "px;" : ""}height:auto">${body}</svg>`;
const txt = (x, y, s, o = {}) => `<text x="${x}" y="${y}" font-size="${o.size || 12}" text-anchor="${o.anchor || "start"}" fill="${o.fill || "var(--text-secondary)"}"${o.bold ? ' font-weight="700"' : ""}${o.rot ? ` transform="rotate(${o.rot} ${x} ${y})"` : ""}>${s}</text>`;

// tooltip
const tip = byId("tip");
function bindTips(root) {
  root.querySelectorAll("[data-tip]").forEach((el) => {
    el.addEventListener("mouseenter", (e) => { tip.innerHTML = el.dataset.tip; tip.style.display = "block"; move(e); });
    el.addEventListener("mousemove", move);
    el.addEventListener("mouseleave", () => (tip.style.display = "none"));
  });
  function move(e) { tip.style.left = Math.min(e.clientX + 14, innerWidth - 300) + "px"; tip.style.top = e.clientY + 14 + "px"; }
}

// ---------- per-player analysis ----------
function analyse(s) {
  const c = s.switchCut;
  const censored = c === 5 || c === 95;
  const main = s.trials.filter((t) => t.type === "main");
  const orig = main.filter((t) => !t.isRepeat);
  const edges = orig.filter((t) => t.stage === "edge");
  const pred = (t) => t.k > c; // linear utility: gamble iff the chance is above own switch point
  // switch point in each mixed version (edge + zoom answers); ties broken toward the plain switch point (conservative)
  const shift = {};
  for (const x of MIXES) {
    shift[x] = {};
    if (censored) continue;
    for (const a of ALPHAS) {
      const pts = orig.filter((t) => t.mix === x && t.alpha === a);
      if (!pts.length) continue;
      let best = Infinity, cands = [];
      for (const cut of CUTS) {
        const err = pts.filter((t) => (t.k > cut) !== t.choseRisky).length;
        if (err < best) { best = err; cands = [cut]; } else if (err === best) cands.push(cut);
      }
      shift[x][a] = cands.sort((p, q) => Math.abs(p - c) - Math.abs(q - c) || p - q)[0] - c;
    }
  }
  const avgShift = {}, sw = { plain: censored ? NaN : c };
  for (const x of MIXES) { avgShift[x] = mean(Object.values(shift[x])); sw[x] = c + avgShift[x]; }
  // prediction from the plain switch point
  const predAcc = {};
  for (const x of MIXES) {
    const q = orig.filter((t) => t.mix === x && (t.stage === "edge" || t.stage === "zoom"));
    predAcc[x] = q.length ? q.filter((t) => t.choseRisky === pred(t)).length / q.length : NaN;
  }
  const reps = main.filter((t) => t.isRepeat).map((t) => ({ t, same: t.choseRisky === s.trials[t.repeatOf].choseRisky }));
  return {
    c, censored, edges, pred, shift, avgShift, sw, predAcc, reps,
    checks: s.trials.filter((t) => t.type === "check"),
    stairA: s.stairCuts ? s.stairCuts.A : null, stairB: s.stairCuts ? s.stairCuts.B : null,
  };
}

function classify(a) {
  if (a.censored) return null;
  const n = a.avgShift.nothing, m = a.avgShift.middle, t = a.avgShift.top;
  if ([n, m, t].every((v) => Math.abs(v) <= MOVE)) return "fits";
  // certainty effect: gambles more once the sure prize is mixed away (+ nothing),
  // stays safe more when the sure prize stays sure (+ middle prize)
  if ((n < -MOVE || m > MOVE) && n <= MOVE && m >= -MOVE) return "certainty";
  return "other";
}
const TYPE = {
  fits: ["Fits linear utility (no version moved > 10 pts)", "#0aac23"],
  certainty: ["Certainty effect", "#6a4ce2"],
  other: ["Other pattern", "#8a8a8a"],
};

function ci(v) {
  const m = mean(v);
  if (v.length < 2) return { m, lo: NaN, hi: NaN, n: v.length };
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1));
  const se = sd / Math.sqrt(v.length);
  return { m, lo: m - 1.96 * se, hi: m + 1.96 * se, n: v.length };
}

// ---------- render ----------
function render() {
  const subs = DEMO ? DEMO_DATA : REAL;
  byId("demoBanner").style.display = DEMO ? "block" : "none";
  const majTop = modeOf(subs.map((s) => s.topPrize)) || "TV";
  const majMid = modeOf(subs.map((s) => s.middlePrize)) || "AirPods";
  const swapped = subs.filter((s) => s.topPrize !== majTop).length;
  N.top = swapped ? "top prize" : majTop;
  N.mid = swapped ? "middle prize" : majMid;
  N.mix = { plain: "Plain", nothing: "+ nothing", middle: "+ " + N.mid, top: "+ " + N.top };
  document.querySelectorAll(".midname").forEach((e) => (e.textContent = N.mid));
  document.querySelectorAll(".topname").forEach((e) => (e.textContent = N.top));
  byId("swapNote").style.display = swapped ? "block" : "none";
  if (swapped) byId("swapNote").innerHTML = `ℹ️ ${swapped} of ${subs.length} players preferred the ${esc(majMid)}. Results are combined by role (top prize / middle prize).`;

  const ids = ["chartUtil", "chartMain", "statsTable", "chartStrip", "heatSw", "heatDiff", "chartPanels", "heatL", "heatH", "chartCert", "certTable", "chartQuad", "patternTable", "chartPredict", "chartStair", "chartRepsV", "chartRepsA", "chartChecks"];
  if (!subs.length) {
    byId("tiles").innerHTML = "";
    ids.forEach((id) => (byId(id).innerHTML = `<p class="muted">No finished players yet.</p>`));
    return;
  }
  const all = subs.map(analyse);
  const meas = all.filter((a) => !a.censored);
  const allEdges = all.flatMap((a) => a.edges.map((t) => t.choseRisky === a.pred(t)));
  const cls = meas.map(classify);
  byId("tiles").innerHTML = [
    [subs.length, subs.length === 1 ? "player" : "players"],
    [Math.round(median(all.map((a) => a.c))) + "%", `median value of the ${N.mid} (as a chance of the ${N.top})`],
    [pct(mean(allEdges.map(Number))), "of mixed-question answers as linear utility predicts"],
    [pct(mean(all.flatMap((a) => a.reps.map((r) => +r.same)))), "same answer when a question was repeated"],
    [`${cls.filter((c) => c === "fits").length} / ${meas.length}`, "players fit linear utility"],
    [`${cls.filter((c) => c === "certainty").length} / ${meas.length}`, "players show a certainty effect"],
    [pct(mean(all.flatMap((a) => a.checks.map((t) => +t.correct)))), "sanity checks passed"],
  ].map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${esc(l)}</div></div>`).join("");

  chartUtil(all);
  chartMain(meas);
  statsTable(meas);
  chartStrip(meas);
  heatSwitch(meas);
  chartPanels(meas);
  heatmaps(all);
  chartCertainty(meas);
  chartQuad(meas, all.length - meas.length);
  chartPredict(all);
  chartStair(all);
  chartReps(all);
  chartChecks(all);
}

// ---------- shared drawing ----------
function miniPie(w, cx, cy, r) {
  const only = ["top", "mid", "none"].find((g) => w[g] === 100);
  if (only) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PRIZE_COL[only]}" stroke="#191919" stroke-width="1.2"/>`;
  let out = "", start = 0;
  for (const g of ["top", "mid", "none"]) {
    const cnt = w[g]; if (!cnt) continue;
    const a0 = -Math.PI / 2 + (start / 100) * 2 * Math.PI, a1 = a0 + (cnt / 100) * 2 * Math.PI;
    out += `<path d="M${cx},${cy} L${(cx + r * Math.cos(a0)).toFixed(1)},${(cy + r * Math.sin(a0)).toFixed(1)} A${r},${r} 0 ${cnt > 50 ? 1 : 0} 1 ${(cx + r * Math.cos(a1)).toFixed(1)},${(cy + r * Math.sin(a1)).toFixed(1)} Z" fill="${PRIZE_COL[g]}" stroke="#fff" stroke-width="1"/>`;
    start += cnt;
  }
  return out + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#191919" stroke-width="1.2"/>`;
}
function wheels(x, alpha, k) {
  const safe = { top: 0, mid: 100, none: 0 }, risky = { top: k, mid: 0, none: 100 - k };
  if (x === "plain") return [safe, risky];
  const key = { nothing: "none", middle: "mid", top: "top" }[x];
  const m = (w) => { const o = { top: (w.top * alpha) / 100, mid: (w.mid * alpha) / 100, none: (w.none * alpha) / 100 }; o[key] += 100 - alpha; return o; };
  return [m(safe), m(risky)];
}
function wheelText(w) {
  if (w.mid === 100) return `sure ${N.mid}`;
  if (w.top === 100) return `sure ${N.top}`;
  const p = [];
  if (w.top) p.push(`${w.top}% ${N.top}`);
  if (w.mid) p.push(`${w.mid}% ${N.mid}`);
  if (w.none) p.push(`${w.none}% nothing`);
  return p.join(", ");
}

// 2 · main test: average switch point per version
function chartMain(meas) {
  const st = {};
  for (const v of VERS) st[v] = ci(meas.map((a) => a.sw[v]).filter((x) => !isNaN(x)));
  const W = 1000, rowH = 92, T = 34, B = 48, L = 380, R = 190, H = T + rowH * 4 + B;
  const xs = (v) => L + ((W - L - R) * v) / 100;
  let s = "";
  for (const t of [10, 20, 30, 40, 50, 60, 70, 80, 90]) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--grid)"/>` + txt(xs(t), H - B + 18, t + "%", { anchor: "middle" });
  s += txt((L + W - R) / 2, H - 10, `switch point: chance of the ${esc(N.top)} at which players start to spin`, { anchor: "middle", size: 13 });
  const ref = st.plain.m;
  if (isFinite(ref)) {
    s += `<line x1="${xs(ref)}" x2="${xs(ref)}" y1="${T - 8}" y2="${H - B}" stroke="#191919" stroke-width="1.5" stroke-dasharray="6 5"/>`;
    s += txt(xs(ref), T - 14, `plain = ${Math.round(ref)}%`, { anchor: "middle", fill: "var(--text-primary)" });
  }
  VERS.forEach((v, i) => {
    const y = T + i * rowH + rowH / 2;
    if (i) s += `<line x1="0" x2="${W}" y1="${T + i * rowH}" y2="${T + i * rowH}" stroke="var(--grid)"/>`;
    const [safe, risky] = wheels(v, 50, 60);
    s += txt(8, y - 20, esc(v === "plain" ? "Plain" : N.mix[v] + " in both wheels"), { size: 15, bold: true, fill: "var(--text-primary)" });
    s += miniPie(safe, 30, y + 14, 20) + txt(62, y + 19, "vs") + miniPie(risky, 104, y + 14, 20);
    s += txt(134, y + 10, esc(wheelText(safe)), { size: 11 }) + txt(134, y + 26, "vs " + esc(wheelText(risky)), { size: 11 });
    if (v !== "plain") s += txt(134, y + 41, "(example: α = 50%, chance 60%)", { size: 10 });
    const d = st[v], col = VCOL[v];
    if (isFinite(d.lo)) s += `<line x1="${xs(Math.max(0, d.lo))}" x2="${xs(Math.min(100, d.hi))}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="2.5" stroke-linecap="round"/>`;
    if (isFinite(d.m)) {
      s += `<circle cx="${xs(d.m)}" cy="${y}" r="9" fill="${col}" stroke="#fff" stroke-width="2" data-tip="${esc(`<b>${N.mix[v]}</b><br>average switch point ${d.m.toFixed(1)}%${isFinite(d.lo) ? `<br>95% interval ${d.lo.toFixed(1)}–${d.hi.toFixed(1)}%` : ""}<br>${d.n} players`)}"/>`;
      s += txt(xs(d.m), y - 15, Math.round(d.m) + "%", { anchor: "middle", fill: "var(--text-primary)", bold: true });
    }
    if (v !== "plain") {
      const sh = meas.map((a) => a.avgShift[v]).filter((x) => !isNaN(x));
      const p = signTest(sh.filter((x) => x > 0).length, sh.filter((x) => x < 0).length);
      s += txt(W - R + 16, y - 4, `${sgn(mean(sh), 1)} pts`, { size: 16, bold: true, fill: "var(--text-primary)" });
      s += txt(W - R + 16, y + 16, `p ${pfmt(p)}`, { size: 12 });
    } else s += txt(W - R + 16, y + 4, "reference", { size: 13 });
  });
  byId("chartMain").innerHTML = svg(W, H, s);
  bindTips(byId("chartMain"));
}

function statsTable(meas) {
  const rows = VERS.map((v) => {
    const vals = meas.map((a) => a.sw[v]).filter((x) => !isNaN(x));
    const d = ci(vals);
    let shift = "–", p = "–", res = `<span class="muted">reference</span>`;
    if (v !== "plain") {
      const sh = meas.map((a) => a.avgShift[v]).filter((x) => !isNaN(x));
      const up = sh.filter((x) => x > 0).length, down = sh.filter((x) => x < 0).length;
      const pv = signTest(up, down);
      shift = sgn(mean(sh), 1); p = pfmt(pv);
      res = sh.length < 5 ? `<span class="muted">too few players</span>` : pv < 0.05 ? `<b style="color:#d43b3b">✗ Moved (${mean(sh) < 0 ? "earlier" : "later"})</b>` : `<b style="color:#0aac23">✓ No clear shift</b>`;
    }
    return `<tr><td><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${VCOL[v]};margin-right:6px"></span>${esc(N.mix[v])}</td><td>${isNaN(d.m) ? "–" : d.m.toFixed(1) + "%"}</td><td>${isNaN(median(vals)) ? "–" : median(vals).toFixed(0) + "%"}</td><td>${isFinite(d.lo) ? d.lo.toFixed(1) + "–" + d.hi.toFixed(1) + "%" : "–"}</td><td>${shift}</td><td>${p}</td><td style="white-space:normal">${res}</td></tr>`;
  });
  byId("statsTable").innerHTML = `<table class="num"><thead><tr><th>Version</th><th>Mean switch point</th><th>Median</th><th>95% interval</th><th>Mean shift (pts)</th><th>Sign test p</th><th>Result</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

// 3 · each player's shift per version (strip plot)
function chartStrip(meas) {
  const W = 1000, rowH = 80, T = 22, B = 46, L = 200, R = 30, H = T + rowH * 3 + B;
  const ext = 50;
  const xs = (v) => L + ((W - L - R) * (v + ext)) / (2 * ext);
  let s = `<rect x="${xs(-MOVE)}" y="${T}" width="${xs(MOVE) - xs(-MOVE)}" height="${H - T - B}" fill="#0aac23" opacity=".09"/>`;
  for (let t = -ext; t <= ext; t += 10) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="${t ? "var(--grid)" : "#191919"}" ${t ? "" : 'stroke-dasharray="6 5" stroke-width="1.5"'}/>` + txt(xs(t), H - B + 18, sgn(t), { anchor: "middle" });
  s += txt(xs(-ext), H - 8, "← switches earlier (gambles more)", { size: 12 }) + txt(xs(ext), H - 8, "switches later (stays safe more) →", { size: 12, anchor: "end" });
  MIXES.forEach((x, i) => {
    const y = T + i * rowH + rowH / 2;
    s += txt(10, y + 5, esc(N.mix[x]), { size: 14, bold: true, fill: "var(--text-primary)" });
    const vals = meas.map((a) => a.avgShift[x]).filter((v) => !isNaN(v));
    const seen = new Map();
    for (const v of vals) {
      const key = Math.round(v); const k = seen.get(key) || 0; seen.set(key, k + 1);
      const cx = xs(Math.max(-ext, Math.min(ext, v)));
      s += `<circle cx="${cx}" cy="${y + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 9}" r="6" fill="${MIX_COL[x]}" opacity=".85" stroke="#fff" stroke-width="1.5" data-tip="${esc(`<b>${N.mix[x]}</b><br>switch point moved ${sgn(v, 1)} points (average over all α)`)}"/>`;
    }
    const m = mean(vals);
    if (!isNaN(m)) s += `<line x1="${xs(m)}" x2="${xs(m)}" y1="${y - 30}" y2="${y + 30}" stroke="#191919" stroke-width="3"/>` + txt(xs(m), y - 33, "avg " + sgn(m, 1), { anchor: "middle", size: 11, fill: "var(--text-primary)", bold: true });
  });
  byId("chartStrip").innerHTML = svg(W, H, s);
  bindTips(byId("chartStrip"));
}

// 4 · switch point at every α (absolute) and difference from plain
function heatSwitch(meas) {
  const plain = mean(meas.map((a) => a.c));
  const cell = (a, x) => meas.map((p) => p.shift[x][a]).filter((d) => d !== undefined);
  for (const [id, diff] of [["heatSw", false], ["heatDiff", true]]) {
    const W = 470, rowH = 30, T = 58, L = 92, R = 8, B = 10, cw = (W - L - R) / 3;
    const H = T + rowH * ALPHAS.length + B;
    let s = "";
    MIXES.forEach((x, j) => {
      s += txt(L + j * cw + cw / 2, T - 26, esc(N.mix[x]), { anchor: "middle", fill: "var(--text-primary)", bold: true, size: 12.5 });
      s += `<rect x="${L + j * cw + cw / 2 - 18}" y="${T - 15}" width="36" height="4" rx="2" fill="${MIX_COL[x]}"/>`;
    });
    s += txt(10, T - 26, "plain wheel", { size: 11.5 }) + txt(10, T - 12, "kept (α)", { size: 11.5 });
    [...ALPHAS].reverse().forEach((a, i) => {
      const y = T + i * rowH;
      s += txt(L - 12, y + rowH / 2 + 4, a + "%", { anchor: "end", size: 12.5, fill: "var(--text-primary)" });
      MIXES.forEach((x, j) => {
        const v = cell(a, x), m = mean(v);
        let fill = "var(--surface-2)", label = "", dark = false;
        if (!isNaN(m)) {
          if (diff) {
            const k = Math.min(1, Math.abs(m) / 20);
            fill = m < 0 ? `rgba(37,125,224,${(0.06 + 0.8 * k).toFixed(2)})` : `rgba(212,59,59,${(0.06 + 0.8 * k).toFixed(2)})`;
            dark = k > 0.55; label = sgn(m, 1);
          } else {
            const val = plain + m, k = Math.max(0, Math.min(1, val / 100));
            fill = `rgba(244,114,48,${(0.1 + 0.8 * k).toFixed(2)})`; dark = k > 0.55; label = Math.round(val) + "%";
          }
        }
        s += `<rect x="${L + j * cw + 2}" y="${y + 2}" width="${cw - 4}" height="${rowH - 4}" rx="4" fill="${fill}" data-tip="${esc(`<b>${N.mix[x]}, α = ${a}%</b><br>${isNaN(m) ? "no data" : `average switch point ${(plain + m).toFixed(1)}%<br>shift from plain ${sgn(m, 1)} pts<br>${v.length} players`}`)}"/>`;
        if (label) s += txt(L + j * cw + cw / 2, y + rowH / 2 + 4.5, label, { anchor: "middle", size: 12.5, fill: dark ? "#fff" : "var(--text-primary)", bold: true });
      });
    });
    const title = diff ? "Difference from plain (points)" : "Average switch point";
    const sub = diff ? `Blue = switches earlier (gambles more) · red = later · linear utility: <b>0</b> everywhere` : `Plain = ${isNaN(plain) ? "–" : Math.round(plain) + "%"} · linear utility: <b>${isNaN(plain) ? "–" : Math.round(plain) + "%"}</b> everywhere`;
    byId(id).innerHTML = `<div style="font-weight:700;margin-bottom:2px">${title}</div><div class="muted" style="font-size:13px">${sub}</div>` + svg(W, H, s, 520);
    bindTips(byId(id));
  }
}

// 5 · shift vs α, one panel per mixed-in prize (with 95% interval)
function chartPanels(meas) {
  const PW = 330, W = PW * 3, H = 300, L = 44, R = 12, T = 34, B = 48, ext = 30;
  let s = "";
  MIXES.forEach((x, pi) => {
    const ox = pi * PW;
    const xs = (a) => ox + L + ((PW - L - R) * (a - 10)) / 80;
    const ys = (v) => T + ((H - T - B) * (ext - Math.max(-ext, Math.min(ext, v)))) / (2 * ext);
    s += txt(ox + L, 18, esc(N.mix[x]) + " in both wheels", { size: 14, bold: true, fill: "var(--text-primary)" });
    s += `<rect x="${ox + L}" y="${ys(MOVE)}" width="${PW - L - R}" height="${ys(-MOVE) - ys(MOVE)}" fill="#191919" opacity=".05"/>`;
    for (const t of [-30, -20, -10, 0, 10, 20, 30]) s += `<line x1="${ox + L}" x2="${ox + PW - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="${t ? "var(--grid)" : "#191919"}" ${t ? "" : 'stroke-dasharray="5 4"'}/>` + txt(ox + L - 6, ys(t) + 4, sgn(t), { anchor: "end", size: 11 });
    for (const a of [10, 30, 50, 70, 90]) s += txt(xs(a), H - B + 16, a + "%", { anchor: "middle", size: 11 });
    const pts = ALPHAS.map((a) => ({ a, ...ci(meas.map((p) => p.shift[x][a]).filter((d) => d !== undefined)) })).filter((d) => !isNaN(d.m));
    const band = pts.filter((d) => isFinite(d.lo));
    if (band.length > 1) s += `<path d="${band.map((d, i) => (i ? "L" : "M") + xs(d.a).toFixed(1) + "," + ys(d.hi).toFixed(1)).join(" ")} ${[...band].reverse().map((d) => "L" + xs(d.a).toFixed(1) + "," + ys(d.lo).toFixed(1)).join(" ")} Z" fill="${MIX_COL[x]}" opacity=".15"/>`;
    s += `<path d="${pts.map((d, i) => (i ? "L" : "M") + xs(d.a).toFixed(1) + "," + ys(d.m).toFixed(1)).join(" ")}" fill="none" stroke="${MIX_COL[x]}" stroke-width="2.5" stroke-linejoin="round"/>`;
    for (const d of pts) s += `<circle cx="${xs(d.a)}" cy="${ys(d.m)}" r="4.5" fill="${MIX_COL[x]}" stroke="#fff" stroke-width="1.5" data-tip="${esc(`<b>${N.mix[x]}, α = ${d.a}%</b><br>average shift ${sgn(d.m, 1)} pts${isFinite(d.lo) ? `<br>95% interval ${sgn(d.lo, 1)} to ${sgn(d.hi, 1)}` : ""}<br>${d.n} players`)}"/>`;
    s += `<line x1="${ox + L}" x2="${ox + PW - R}" y1="${H - B}" y2="${H - B}" stroke="var(--axis)"/>`;
  });
  s += txt(W / 2, H - 8, "α = share of the plain wheel kept", { anchor: "middle", size: 12.5 });
  byId("chartPanels").innerHTML = svg(W, H, s);
  bindTips(byId("chartPanels"));
}

// certainty effect: + nothing (sure prize mixed away) vs + middle (sure prize stays sure), paired per player
function chartCertainty(meas) {
  const W = 620, H = 400, L = 60, R = 20, T = 30, B = 70, ext = 30;
  const cols = [["nothing", "+ nothing", "sure " + N.mid + " becomes a gamble"], ["middle", N.mix.middle, "sure " + N.mid + " stays sure"]];
  const xs = (i) => L + 110 + i * (W - L - R - 220);
  const ys = (v) => T + ((H - T - B) * (ext - Math.max(-ext, Math.min(ext, v)))) / (2 * ext);
  let s = `<rect x="${L}" y="${ys(MOVE)}" width="${W - L - R}" height="${ys(-MOVE) - ys(MOVE)}" fill="#191919" opacity=".05"/>`;
  for (let t = -ext; t <= ext; t += 10) s += `<line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="${t ? "var(--grid)" : "#191919"}" ${t ? "" : 'stroke-dasharray="6 5" stroke-width="1.5"'}/>` + txt(L - 8, ys(t) + 4, sgn(t), { anchor: "end", size: 11 });
  s += txt(16, (T + H - B) / 2, "switch point shift (pts)", { anchor: "middle", rot: -90, size: 12 });
  s += txt(W - R, ys(ext) + 12, "later (stays safe more)", { anchor: "end", size: 11 }) + txt(W - R, ys(-ext) - 4, "earlier (gambles more)", { anchor: "end", size: 11 });
  cols.forEach(([x, name, sub], i) => {
    s += txt(xs(i), H - B + 24, esc(name), { anchor: "middle", size: 14, bold: true, fill: "var(--text-primary)" });
    s += txt(xs(i), H - B + 42, esc(sub), { anchor: "middle", size: 12 });
  });
  for (const a of meas) {
    const y0 = a.avgShift.nothing, y1 = a.avgShift.middle;
    if (isNaN(y0) || isNaN(y1)) continue;
    const ce = y0 < y1;
    s += `<line x1="${xs(0)}" y1="${ys(y0)}" x2="${xs(1)}" y2="${ys(y1)}" stroke="${ce ? "#6a4ce2" : "#9aa0a6"}" stroke-width="1.5" opacity=".55"/>`;
    for (const [i, v] of [[0, y0], [1, y1]]) s += `<circle cx="${xs(i)}" cy="${ys(v)}" r="5" fill="${MIX_COL[cols[i][0]]}" stroke="#fff" stroke-width="1.5" data-tip="${esc(`+ nothing ${sgn(y0, 1)} pts · ${N.mix.middle} ${sgn(y1, 1)} pts`)}"/>`;
  }
  const m0 = mean(meas.map((a) => a.avgShift.nothing).filter((v) => !isNaN(v))), m1 = mean(meas.map((a) => a.avgShift.middle).filter((v) => !isNaN(v)));
  if (!isNaN(m0) && !isNaN(m1)) {
    s += `<line x1="${xs(0)}" y1="${ys(m0)}" x2="${xs(1)}" y2="${ys(m1)}" stroke="#191919" stroke-width="4"/>`;
    s += txt(xs(0) - 14, ys(m0) + 4, "avg " + sgn(m0, 1), { anchor: "end", size: 12, bold: true, fill: "var(--text-primary)" }) + txt(xs(1) + 14, ys(m1) + 4, "avg " + sgn(m1, 1), { size: 12, bold: true, fill: "var(--text-primary)" });
  }
  byId("chartCert").innerHTML = svg(W, H, s, 640);
  bindTips(byId("chartCert"));
  // table
  const diffs = meas.map((a) => a.avgShift.middle - a.avgShift.nothing).filter((v) => !isNaN(v));
  const up = diffs.filter((d) => d > 0).length, down = diffs.filter((d) => d < 0).length;
  const p = signTest(up, down);
  const byA = ALPHAS.map((al) => {
    const d = meas.map((a) => (a.shift.middle[al] ?? NaN) - (a.shift.nothing[al] ?? NaN)).filter((v) => !isNaN(v));
    return `<tr><td>α = ${al}%</td><td>${sgn(mean(d), 1)}</td></tr>`;
  }).join("");
  const res = diffs.length < 5 ? `<span class="muted">too few players</span>` : p < 0.05 && up > down ? `<b style="color:#d43b3b">✗ Certainty effect</b>` : `<b style="color:#0aac23">✓ No clear certainty effect</b>`;
  byId("certTable").innerHTML = `<table class="num"><tbody>
    <tr><td>Gap (${esc(N.mix.middle)} − + nothing)</td><td><b>${sgn(mean(diffs), 1)} pts</b></td></tr>
    <tr><td>Players with gap > 0 / < 0</td><td>${up} / ${down}</td></tr>
    <tr><td>Sign test p</td><td>${pfmt(p)}</td></tr>
    <tr><td>Result</td><td>${res}</td></tr></tbody></table>
    <table class="num" style="margin-top:14px"><thead><tr><th>Gap by α</th><th>pts</th></tr></thead><tbody>${byA}</tbody></table>`;
}

// 7 · each player: shift with nothing vs shift with the top prize
function chartQuad(meas, excl) {
  const W = 560, H = 470, L = 62, R = 16, T = 16, B = 58, ext = 30;
  const xs = (v) => L + ((W - L - R) * (Math.max(-ext, Math.min(ext, v)) + ext)) / (2 * ext);
  const ys = (v) => T + ((H - T - B) * (ext - Math.max(-ext, Math.min(ext, v)))) / (2 * ext);
  let s = `<rect x="${xs(-ext)}" y="${ys(ext)}" width="${xs(MOVE) - xs(-ext)}" height="${ys(-MOVE) - ys(ext)}" fill="#6a4ce2" opacity=".07"/>`;
  s += `<rect x="${xs(-MOVE)}" y="${ys(MOVE)}" width="${xs(MOVE) - xs(-MOVE)}" height="${ys(-MOVE) - ys(MOVE)}" fill="#0aac23" opacity=".14" rx="4"/>`;
  s += txt(xs(-ext) + 8, ys(ext) + 16, "certainty effect", { size: 12, bold: true, fill: "#6a4ce2" });
  for (let t = -ext; t <= ext; t += 10) {
    s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="${t ? "var(--grid)" : "var(--axis)"}"/>` + txt(xs(t), H - B + 16, sgn(t), { anchor: "middle", size: 11 });
    s += `<line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="${t ? "var(--grid)" : "var(--axis)"}"/>` + txt(L - 6, ys(t) + 4, sgn(t), { anchor: "end", size: 11 });
  }
  s += txt((L + W - R) / 2, H - 22, "shift with nothing mixed in (pts)", { anchor: "middle", size: 12.5, fill: "var(--text-primary)" });
  s += txt((L + W - R) / 2, H - 6, "← earlier · later →", { anchor: "middle", size: 11 });
  s += txt(16, (T + H - B) / 2, `shift with ${esc(N.mid)} mixed in (pts)`, { anchor: "middle", size: 12.5, rot: -90, fill: "var(--text-primary)" });
  s += txt(32, (T + H - B) / 2, "← earlier · later →", { anchor: "middle", size: 11, rot: -90 });
  const seen = new Map();
  for (const a of meas) {
    const x = a.avgShift.nothing, y = a.avgShift.middle;
    if (isNaN(x) || isNaN(y)) continue;
    const key = Math.round(x / 3) + "," + Math.round(y / 3); const n = seen.get(key) || 0; seen.set(key, n + 1);
    const jx = n ? 7 * Math.cos(n * 2.1) : 0, jy = n ? 7 * Math.sin(n * 2.1) : 0;
    const ty = classify(a);
    s += `<circle cx="${xs(x) + jx}" cy="${ys(y) + jy}" r="7.5" fill="${TYPE[ty][1]}" stroke="#fff" stroke-width="2" data-tip="${esc(`<b>${TYPE[ty][0]}</b><br>+ nothing ${sgn(x, 1)} · ${N.mix.middle} ${sgn(a.avgShift.middle, 1)} · ${N.mix.top} ${sgn(y, 1)} pts`)}"/>`;
  }
  byId("chartQuad").innerHTML = svg(W, H, s, 560);
  bindTips(byId("chartQuad"));
  const cnt = { fits: 0, certainty: 0, other: 0 };
  for (const a of meas) cnt[classify(a)]++;
  const n = meas.length;
  const perV = MIXES.map((x) => {
    const v = meas.map((a) => a.avgShift[x]).filter((d) => !isNaN(d));
    return `<tr><td>${esc(N.mix[x])}</td><td>${v.filter((d) => Math.abs(d) <= MOVE).length}</td><td>${v.filter((d) => d < -MOVE).length}</td><td>${v.filter((d) => d > MOVE).length}</td></tr>`;
  }).join("");
  byId("patternTable").innerHTML = `<table class="num"><thead><tr><th>Pattern</th><th>Players</th><th>%</th></tr></thead><tbody>${Object.entries(TYPE).map(([k, [name, col]]) => `<tr><td><span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:${col};margin-right:6px;vertical-align:-1px"></span>${name}</td><td>${cnt[k]}</td><td>${pct(n ? cnt[k] / n : NaN)}</td></tr>`).join("")}</tbody></table>
  <table class="num" style="margin-top:16px"><thead><tr><th>Mixed in</th><th>Within ±10</th><th>Earlier by >10</th><th>Later by >10</th></tr></thead><tbody>${perV}</tbody></table>
  ${excl ? `<p class="muted" style="font-size:12.5px;margin-top:10px">${excl} player${excl === 1 ? "" : "s"} with a switch point below 10% or above 90% not included.</p>` : ""}`;
}

// 8 · does one utility number predict the mixed choices?
function chartPredict(all) {
  const agree = mean(all.flatMap((a) => a.reps.map((r) => +r.same)));
  const ceiling = (1 + agree) / 2;
  const rows = [["Most any rule could predict (from repeats)", ceiling, all.flatMap((a) => a.reps).length, "#8a8a8a"]];
  for (const x of MIXES) {
    const q = all.filter((a) => !a.censored).map((a) => a.predAcc[x]).filter((v) => !isNaN(v));
    rows.push([`${N.mix[x]} questions, predicted from the plain switch point`, mean(q), q.length + " players", MIX_COL[x]]);
  }
  hbars("chartPredict", rows);
}

// 10 · repeated questions: by version and by α
function chartReps(all) {
  const reps = all.flatMap((a) => a.reps);
  const grp = (f) => { const r = reps.filter((x) => f(x.t)); return [r.length ? r.filter((x) => x.same).length / r.length : NaN, r.length]; };
  hbars("chartRepsV", VERS.map((v) => [N.mix[v], ...grp((t) => t.mix === v), VCOL[v]]));
  hbars("chartRepsA", [
    ["Plain (α = 100%)", ...grp((t) => t.mix === "plain"), "#191919"],
    ["α = 70–90%", ...grp((t) => t.mix !== "plain" && t.alpha >= 70), "#6a4ce2"],
    ["α = 40–60%", ...grp((t) => t.mix !== "plain" && t.alpha >= 40 && t.alpha <= 60), "#9c86e8"],
    ["α = 10–30%", ...grp((t) => t.mix !== "plain" && t.alpha <= 30), "#c9bdf2"],
  ]);
}

function chartUtil(all) {
  const bins = CUTS.map((c) => ({ c, n: 0 }));
  for (const a of all) bins[CUTS.indexOf(a.c)].n++;
  const lab = (c) => (c === 5 ? "below 10%" : c === 95 ? "above 90%" : `${c - 5}–${c + 5}%`);
  const W = 1000, H = 280, L = 46, R = 10, T = 18, B = 52;
  const maxN = Math.max(1, ...bins.map((b) => b.n));
  const bw = (W - L - R) / bins.length;
  const ys = (n) => T + (H - T - B) * (1 - n / maxN);
  let s = "";
  const step = maxN <= 6 ? 1 : Math.ceil(maxN / 5);
  for (let t = 0; t <= maxN; t += step) s += `<line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="var(--grid)"/>` + txt(L - 8, ys(t) + 4, t, { anchor: "end" });
  bins.forEach((b, i) => {
    const x = L + i * bw + 4, w = bw - 8, y = ys(b.n);
    if (b.n) s += `<path d="M${x},${H - B} V${y + 4} Q${x},${y} ${x + 4},${y} H${x + w - 4} Q${x + w},${y} ${x + w},${y + 4} V${H - B} Z" fill="${PRIZE_COL.mid}" data-tip="${esc(`<b>Switch point ${lab(b.c)}</b><br>${b.n} player${b.n === 1 ? "" : "s"}`)}"/>` + txt(x + w / 2, y - 6, b.n, { anchor: "middle", fill: "var(--text-primary)", bold: true, size: 13 });
    s += txt(x + w / 2, H - B + 18, lab(b.c), { anchor: "middle", size: 11.5 });
  });
  s += `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--axis)"/>`;
  s += txt((L + W) / 2, H - 10, `chance of the ${esc(N.top)} at which the player switches from the sure ${esc(N.mid)} to the wheel  =  utility of the ${esc(N.mid)}`, { anchor: "middle", size: 13 });
  s += txt(14, (T + H - B) / 2, "players", { anchor: "middle", rot: -90 });
  byId("chartUtil").innerHTML = svg(W, H, s);
  bindTips(byId("chartUtil"));
}


function heatmaps(all) {
  for (const [id, edge, predicted] of [["heatL", "L", 0], ["heatH", "H", 100]]) {
    const cell = {};
    for (const a of all) for (const t of a.edges) if (t.edge === edge) {
      const k = t.alpha + "|" + t.mix;
      cell[k] = cell[k] || { n: 0, r: 0 };
      cell[k].n++; if (t.choseRisky) cell[k].r++;
    }
    const W = 470, rowH = 30, T = 58, L = 92, R = 8, B = 10, cw = (W - L - R) / 3;
    const H = T + rowH * ALPHAS.length + B;
    let s = "";
    MIXES.forEach((x, j) => {
      s += txt(L + j * cw + cw / 2, T - 26, esc(N.mix[x]), { anchor: "middle", fill: "var(--text-primary)", bold: true, size: 12.5 });
      s += `<rect x="${L + j * cw + cw / 2 - 18}" y="${T - 15}" width="36" height="4" rx="2" fill="${MIX_COL[x]}"/>`;
    });
    s += txt(10, T - 26, "plain wheel", { size: 11.5 }) + txt(10, T - 12, "kept (α)", { size: 11.5 });
    [...ALPHAS].reverse().forEach((a, i) => {
      const y = T + i * rowH;
      s += txt(L - 12, y + rowH / 2 + 4, a + "%", { anchor: "end", size: 12.5, fill: "var(--text-primary)" });
      MIXES.forEach((x, j) => {
        const c = cell[a + "|" + x];
        const v = c && c.n ? (100 * c.r) / c.n : null;
        const dev = v == null ? 0 : Math.abs(v - predicted) / 100; // 0 = exactly as predicted
        const fill = v == null ? "var(--surface-2)" : `rgba(212,59,59,${(0.08 + 0.85 * dev).toFixed(2)})`;
        const dark = dev > 0.5;
        s += `<rect x="${L + j * cw + 2}" y="${y + 2}" width="${cw - 4}" height="${rowH - 4}" rx="4" fill="${fill}" data-tip="${esc(`<b>${N.mix[x]}, α = ${a}%</b><br>${edge === "L" ? "just below" : "just above"} each player's switch point<br>${v == null ? "no answers" : `${Math.round(v)}% chose the risky wheel (${c.r} of ${c.n})<br>linear utility predicts ${predicted}%`}`)}"/>`;
        if (v != null) s += txt(L + j * cw + cw / 2, y + rowH / 2 + 4.5, Math.round(v) + "%", { anchor: "middle", size: 12.5, fill: dark ? "#fff" : "var(--text-primary)", bold: true });
      });
    });
    byId(id).innerHTML = `<div style="font-weight:700;margin-bottom:2px">${edge === "L" ? "Just below" : "Just above"} each player's switch point</div><div class="muted" style="font-size:13px">Linear utility: <b>${predicted}%</b> in every cell</div>` + svg(W, H, s, 520);
    bindTips(byId(id));
  }
}


function chartStair(all) {
  const W = 460, H = 420, L = 56, R = 14, T = 14, B = 52;
  const xs = (v) => L + ((W - L - R) * v) / 100, ys = (v) => T + ((H - T - B) * (100 - v)) / 100;
  let s = "";
  for (const t of [0, 20, 40, 60, 80, 100]) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--grid)"/><line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="var(--grid)"/>` + txt(xs(t), H - B + 16, t + "%", { anchor: "middle", size: 11 }) + txt(L - 6, ys(t) + 4, t + "%", { anchor: "end", size: 11 });
  s += `<path d="M${xs(10)},${ys(0)} L${xs(100)},${ys(90)} L${xs(100)},${ys(100)} L${xs(90)},${ys(100)} L${xs(0)},${ys(10)} L${xs(0)},${ys(0)} Z" fill="#0aac23" opacity=".09"/>`;
  s += `<line x1="${xs(0)}" y1="${ys(0)}" x2="${xs(100)}" y2="${ys(100)}" stroke="#191919" stroke-dasharray="5 4"/>`;
  s += txt((L + W - R) / 2, H - 14, "staircase 1 switch point", { anchor: "middle", size: 12.5 });
  s += txt(16, (T + H - B) / 2, "staircase 2 switch point", { anchor: "middle", size: 12.5, rot: -90 });
  const seen = new Map();
  let within = 0, n = 0;
  for (const a of all) {
    if (a.stairA == null) continue;
    n++; if (Math.abs(a.stairA - a.stairB) <= 10) within++;
    const key = a.stairA + "," + a.stairB; const k = seen.get(key) || 0; seen.set(key, k + 1);
    const jx = k ? 6 * Math.cos(k * 2.1) : 0, jy = k ? 6 * Math.sin(k * 2.1) : 0;
    s += `<circle cx="${xs(a.stairA) + jx}" cy="${ys(a.stairB) + jy}" r="6.5" fill="#6a4ce2" stroke="#fff" stroke-width="2" data-tip="${esc(`Staircase 1: ${a.stairA}%<br>Staircase 2: ${a.stairB}%<br>Final switch point: ${a.c}%`)}"/>`;
  }
  byId("chartStair").innerHTML = svg(W, H, s, 460) + `<p class="muted" style="font-size:13px;margin:4px 0 0"><b style="color:var(--text-primary)">${within} of ${n}</b> players: the two staircases within one step (shaded)</p>`;
  bindTips(byId("chartStair"));
}


function hbars(id, rows) {
  const W = 560, rowH = 52, L = 6, R = 56, H = rowH * rows.length + 4;
  let s = "";
  rows.forEach(([name, v, n, col], i) => {
    const y = i * rowH + 2;
    s += txt(L, y + 15, esc(name), { size: 13.5, fill: "var(--text-primary)" });
    s += `<rect x="${L}" y="${y + 23}" width="${W - L - R}" height="16" rx="4" fill="var(--surface-2)"/>`;
    if (!isNaN(v)) s += `<rect x="${L}" y="${y + 23}" width="${(W - L - R) * v}" height="16" rx="4" fill="${col}" data-tip="${esc(`<b>${name}</b><br>${pct(v, 1)} (n = ${n})`)}"/>`;
    s += txt(W - R + 8, y + 36, pct(v), { size: 13.5, bold: true, fill: "var(--text-primary)" });
  });
  byId(id).innerHTML = svg(W, H, s, 640);
  bindTips(byId(id));
}

function chartChecks(all) {
  const labels = {
    "more-top-chance": `60% ${N.top} beats 40% ${N.top} (Th. 4)`,
    "mix-beats-middle": `½ ${N.top} + ½ ${N.mid} beats sure ${N.mid} (Th. 3)`,
    "middle-beats-mix": `sure ${N.mid} beats ½ ${N.mid} + ½ nothing (Th. 3)`,
    "top-beats-mix": `sure ${N.top} beats 70% ${N.top} + 30% ${N.mid} (Th. 3)`,
  };
  hbars("chartChecks", Object.keys(labels).map((id) => {
    const ts = all.flatMap((a) => a.checks.filter((t) => t.checkId === id));
    return [labels[id], ts.length ? ts.filter((t) => t.correct).length / ts.length : NaN, ts.length, "#257de0"];
  }));
}


byId("btnDemo").onclick = (e) => { e.preventDefault(); DEMO = !DEMO; byId("btnDemo").textContent = DEMO ? "Show real data" : "Show demo data"; render(); };
render();
