const $ = (id) => document.getElementById(id);
let DEMO = false;
let RAW = [];

const COLORS = { plain: "var(--ref)", nothing: "var(--series-1)", middle: "var(--series-2)", top: "var(--series-3)" };
let NAMES = { plain: "Plain", nothing: "+ nothing", middle: "+ middle prize", top: "+ top prize" };

// ---------- tooltip ----------
const tip = $("tip");
function showTip(html, ev) { tip.innerHTML = html; tip.style.display = "block"; moveTip(ev); }
function moveTip(ev) { tip.style.left = Math.min(ev.clientX + 14, innerWidth - 300) + "px"; tip.style.top = ev.clientY + 14 + "px"; }
function hideTip() { tip.style.display = "none"; }
function bindTips(root) {
  root.querySelectorAll("[data-tip]").forEach((el) => {
    el.addEventListener("mouseenter", (e) => showTip(el.dataset.tip, e));
    el.addEventListener("mousemove", moveTip);
    el.addEventListener("mouseleave", hideTip);
  });
}

// ---------- loading (data comes from oTree) ----------
const REAL = JSON.parse(document.getElementById("sos-data").textContent || "[]");
function load() {
  RAW = DEMO ? SOS.simulate(26) : REAL;
  $("demoBanner").style.display = DEMO ? "block" : "none";
  render();
}
$("btnDemo").onclick = (e) => { e.preventDefault(); DEMO = !DEMO; $("btnDemo").textContent = DEMO ? "Show real data" : "Show demo data"; load(); };

const fmtPct = (x, d = 0) => (x == null || isNaN(x) ? "–" : (100 * x).toFixed(d) + "%");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---------- render ----------
function render() {

  let subs = RAW;
  let all = subs.map(SOS.analyseParticipant);
  // prize names (most common assignment)
  const majTop = mode(subs.map((s) => s.topPrize)) || "top prize";
  const majMid = mode(subs.map((s) => s.middlePrize)) || "middle prize";
  const nSwapped = subs.filter((s) => s.topPrize !== majTop).length;
  // If anyone preferred the other prize, label by role (top / middle) so every player's data is described correctly.
  const topName = nSwapped ? "top prize" : majTop;
  const midName = nSwapped ? "middle prize" : majMid;
  NAMES = { plain: "Plain", nothing: "+ nothing", middle: "+ " + midName.toLowerCase(), top: "+ " + topName.toLowerCase(), topShort: shortName(topName), midShort: shortName(midName) };
  const usable = all.filter((a) => a.usable);

  // tiles
  const swapped = nSwapped;
  $("swapNote").style.display = swapped ? "block" : "none";
  if (swapped) $("swapNote").innerHTML = `ℹ️ <b>${swapped} of ${subs.length} players preferred the ${esc(majMid.toLowerCase())}</b> to the ${esc(majTop.toLowerCase())}. For them the ${esc(majMid.toLowerCase())} is the <b>top prize</b> and the ${esc(majTop.toLowerCase())} the <b>middle prize</b>. Results are combined by role (top prize / middle prize / nothing), which is what the theory is about, so the charts use those labels.`;
  $("tiles").innerHTML = [
    [subs.length, (subs.length === 1 ? "player" : "players") + (swapped ? ` (${swapped} preferred the ${majMid.toLowerCase()})` : "")],
    [isNaN(SOS.median(usable.map((a) => a.utilityMiddle))) ? "–" : Math.round(100 * SOS.median(usable.map((a) => a.utilityMiddle))) + "%", `median value of the ${midName.toLowerCase()}, as a chance of the ${topName.toLowerCase()}`],
    [fmtPct(SOS.mean(all.map((a) => a.oneNumberFit))), "of choices explained by one number per player"],
    [fmtPct(SOS.mean(all.map((a) => a.consistency))), "self-agreement on repeated rounds"],
    [fmtPct(SOS.mean(all.map((a) => a.checksPassed / (a.checksTotal || 1)))), "sanity checks passed"],
  ].map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${esc(l)}</div></div>`).join("");

  if (!subs.length) {
    for (const id of ["chartUtil", "chartMain", "chartDetail", "chartChecks", "statsTable", "chartStrip", "heatAbs", "heatDiff", "chartQuad", "patternTable", "chartPredict", "chartStable", "chartConsVersion", "chartConsDist"]) $(id).innerHTML = `<p class="muted">No responses yet.</p>`;
    for (const id of ["find1", "find2", "find3", "find4", "find4h", "find6", "find7p", "find7", "find8"]) $(id).innerHTML = "";
    return;
  }
  document.querySelectorAll(".midname").forEach((e) => (e.textContent = midName.toLowerCase()));
  document.querySelectorAll(".topname").forEach((e) => (e.textContent = topName.toLowerCase()));
  chartUtil(usable, all.length - usable.length);
  chartMain(usable);
  chartDetail(SOS.choiceCurves(subs));
  chartChecks(all);
  chartQuad(usable, all.length - usable.length);
  chartPredict(subs, all);
  statsTable(usable);
  chartStrip(usable);
  heatmaps(SOS.choiceCurves(subs));
  chartStable(subs);
  chartCons(subs, all);
  findings(subs, all, usable);
}

// ---------- automatic written report ----------
function report(subs, all, usable, topName, midName, majTop, majMid, swapped) {
  const top = topName.toLowerCase(), mid = midName.toLowerCase();
  const pct = (x) => Math.round(100 * x) + "%";
  const pv = (p) => (p < 0.001 ? "p < 0.001" : "p = " + p.toFixed(3));
  const us = usable.map((a) => 100 * a.utilityMiddle).sort((a, b) => a - b);
  const q = (f) => us[Math.min(us.length - 1, Math.max(0, Math.round(f * (us.length - 1))))];
  const censoredSafe = all.filter((a) => a.byCtx.plain.censored === "always-safe").length;
  const censoredRisky = all.filter((a) => a.byCtx.plain.censored === "always-risky").length;

  const st = {};
  for (const c of ["nothing", "middle", "top"]) {
    const v = usable.map((a) => a.shift[c]);
    const m = SOS.mean(v), se = SOS.sd(v) / Math.sqrt(v.length);
    const down = v.filter((x) => x < 0).length, up = v.filter((x) => x > 0).length;
    st[c] = { m, lo: m - 1.96 * se, hi: m + 1.96 * se, down, up, same: v.length - down - up, p: SOS.signTest(down, up), n: v.length };
  }
  const ctxName = { nothing: "nothing", middle: "the " + mid, top: "the " + top };
  const sentence = (c) => {
    const s = st[c];
    if (!s.n) return "";
    const dir = s.m < 0 ? "lower" : "higher";
    const base = `When ${ctxName[c]} was mixed 50–50 into both wheels, the average switch point moved by ${s.m > 0 ? "+" : ""}${s.m.toFixed(1)} percentage points ${isFinite(s.lo) ? `(95% interval ${s.lo.toFixed(1)} to ${s.hi.toFixed(1)})` : "(too few players for an interval)"}. ${s.down} player${s.down === 1 ? "" : "s"} switched at a lower chance, ${s.up} at a higher chance and ${s.same} did not move (sign test, ${pv(s.p)}).`;
    if (s.p < 0.05) {
      let why = "";
      if (c === "nothing" && s.m < 0) why = ` This is the pattern known as the <b>certainty effect</b> (or common-ratio effect): once the sure ${mid} became a 50% chance of the ${mid}, players became more willing to gamble.`;
      if (c === "middle" && s.m > 0) why = ` Here the safe wheel stayed a sure ${mid} while the risky wheel was diluted, so a preference for certainty would push players toward the safe wheel — again consistent with a certainty effect.`;
      return base + ` This shift is unlikely to be due to chance and is <b>inconsistent with Axiom 3 and with linear utility</b>: the same prize was added to both options, yet choices moved toward ${dir} switch points.` + why;
    }
    return base + ` This shift could plausibly be due to chance, so these rounds give <b>no clear evidence against</b> Axiom 3.`;
  };

  const f1 = SOS.mean(all.map((a) => a.oneNumberFit)), fP = SOS.mean(all.map((a) => a.plainPredictsOthers));
  const f4 = SOS.mean(all.map((a) => a.perContextFit)), fC = SOS.mean(all.map((a) => a.consistency));
  const checkRate = SOS.mean(all.map((a) => a.checksPassed / (a.checksTotal || 1)));
  const anySig = ["nothing", "middle", "top"].some((c) => st[c].p < 0.05);

  $("report").innerHTML = `
${DEMO ? `<p><b>[DEMO — these numbers come from simulated players, not real participants.]</b></p>` : ""}
<h3>1. Aim</h3>
<p>This experiment tests the main result of Herstein and Milnor (1953): if preferences over mixtures (lotteries) satisfy three axioms — a complete and transitive ordering (Axiom 1), continuity in probabilities (Axiom 2), and the 50–50 mixture axiom (Axiom 3: if a ~ a′, then ½a + ½b ~ ½a′ + ½b) — then they can be represented by a linear ("measurable") utility function. We focus on Axiom 3 and on the prediction that a single utility number explains all of a person's choices.</p>

<h3>2. Design</h3>
<p>${subs.length} player${subs.length === 1 ? "" : "s"} chose between pairs of prize wheels over 94 rounds. The prizes were a ${esc(majTop.toLowerCase())}, a ${esc(majMid.toLowerCase())} and nothing. Each player first stated which of the two prizes they preferred; that prize became their <b>top prize</b> and the other their <b>middle prize</b>${swapped ? ` (${swapped} of ${subs.length} players preferred the ${esc(majMid.toLowerCase())}, so results are reported by role: top prize, middle prize, nothing)` : ""}. In the <b>plain</b> rounds, players chose between the ${mid} for sure and a wheel giving the ${top} with probability 10%, 20%, …, 90% (otherwise nothing). Each plain round also appeared in three <b>mixed</b> versions, in which both wheels were combined 50–50 with the same extra prize (nothing, the ${mid}, or the ${top}). Each of the 36 rounds was shown twice with sides swapped, the plain and “+ nothing” rounds a third time, plus four rounds with a clearly better option as sanity checks. Players were not told which rounds were related.</p>

<h3>3. What linear utility predicts</h3>
<p>Set u(nothing) = 0 and u(${top}) = 1. By Theorem 1 of the paper (and its uniqueness in Theorem 6), each player has a probability μ at which they are indifferent between the sure ${mid} and a μ chance of the ${top}; following the paper's construction, u(${mid}) = μ. Because each mixed round is ½·(plain option) + ½·(the same extra prize), linear utility predicts that <b>the switch point is the same in all four types of round</b>. At the switch point the player is indifferent, so Axiom 3 directly predicts that this indifference point does not move.</p>

<h3>4. Results</h3>
<p><b>Utility of the ${mid} (chart 1).</b> ${us.length ? `Among the ${us.length} player${us.length === 1 ? "" : "s"} with a measurable switch point, the median utility of the ${mid} was ${Math.round(SOS.median(us))}% — the ${mid} was worth about a ${Math.round(SOS.median(us))}% chance of the ${top}. Values ranged from ${Math.round(us[0])}% to ${Math.round(us[us.length - 1])}% (middle half between ${Math.round(q(0.25))}% and ${Math.round(q(0.75))}%), showing that utility is personal rather than a fixed price.` : "No player had a measurable switch point."}${censoredSafe || censoredRisky ? ` ${censoredSafe ? censoredSafe + " player(s) always kept the sure " + mid : ""}${censoredSafe && censoredRisky ? " and " : ""}${censoredRisky ? censoredRisky + " player(s) almost always spun" : ""}, so their switch point lies outside the 10–90% range tested.` : ""}</p>
<p><b>Main test: Axiom 3 (chart 2).</b> ${sentence("nothing")}</p>
<p>${sentence("middle")}</p>
<p>${sentence("top")}</p>
${(() => {
  if (!FLIPS.length) return "";
  const base = FLIPS[0], bc = base.toRisky + base.toSafe;
  const parts = FLIPS.slice(1).map((f) => { const ch = f.toRisky + f.toSafe; return `${f.name.replace("Plain vs ", "")}: ${ch ? Math.round(100 * ch / f.n) : 0}% of answers changed, ${f.toRisky} toward the gamble and ${f.toSafe} toward the safe wheel`; });
  return `<p><b>Which way answers changed (chart 3).</b> Comparing every plain question with its mixed twin: ${parts.join("; ")}. As a noise baseline, players changed ${bc ? Math.round(100 * bc / base.n) : 0}% of their answers when the identical plain question was repeated. Changes that go mostly one way, rather than both ways like noise, indicate a systematic effect of the added prize.</p>`;
})()}
${TYPES && TYPES.n ? `<p><b>How many players fit (chart 6).</b> Of the ${TYPES.n} players with a measurable switch point, ${TYPES.fits} fit linear utility (no switch point moved by more than 10 points, one full step of the grid), ${TYPES.certainty} showed a certainty-effect pattern, and ${TYPES.other} moved in mixed directions. Averages can hide this variety: linear utility describes some players well and others poorly.</p>` : ""}
<p><b>How well one number fits (chart 9).</b> On average, a single switch point per player explained ${pct(f1)} of their 90 main choices. Players gave the same answer to an identical repeated round ${pct(fC)} of the time. When the two answers differ, any model can match at most one of them, so the most any model could explain is ${pct((1 + fC) / 2)}. ${f1 >= (1 + fC) / 2 - 0.05 ? "One number per player comes close to this maximum, so a single linear utility describes most choices well." : "One number per player falls clearly short of this maximum, which suggests the extra prize genuinely changed some choices."}</p>
<p><b>Sanity checks (chart 10).</b> Players chose the clearly better wheel in ${pct(checkRate)} of the check rounds (Theorem 4: a higher chance of the better prize is better; Theorem 3: a mixture lies strictly between its components).</p>

<h3>5. Interpretation</h3>
<p>${anySig ? "The results show that, for at least some types of round, adding the same prize to both options changed choices. Because each axiom of Herstein and Milnor is a necessary condition for a linear utility, a systematic violation of Axiom 3 means these choices cannot all be described by one linear utility. The most common pattern is consistent with the certainty effect: sure outcomes receive extra weight that linear utility does not allow." : "We found no clear evidence that adding the same prize to both options changed choices. The data are therefore consistent with Axiom 3 and with a linear utility for most players — although this does not prove the axioms hold, since finite data can only ever reject them."} Continuity (Axiom 2) was illustrated — players had switch points — but cannot be tested directly, because no finite set of choices can rule out a jump. Completeness was assumed, since every round forced a choice.</p>

<h3>6. Limitations</h3>
<ul>
<li>Prizes were hypothetical, so choices may be noisier than with real stakes.</li>
<li>The sample is small; results should be read as descriptive, not as firm statistical conclusions.</li>
<li>Switch points are measured on a 10-point grid (5 points near the top), so shifts of about ±5 points are within measurement precision.</li>
<li>Choices were presented as single combined wheels, so we test the axiom on reduced lotteries; people may treat a coin flip followed by a wheel differently.</li>
<li>The experiment does not test incomplete preferences, multi-utility representations or other topics from earlier weeks.</li>
<li>Departures from the model show that a linear utility does not describe these choices; they do not by themselves show that players are irrational.</li>
</ul>`;
}


function shortName(n) { const x = (n || "").toLowerCase(); return x.includes("trip") ? "trip" : x.includes("dinner") ? "dinner" : x; }
function mode(arr) { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); let best = null, n = 0; for (const [k, v] of m) if (v > n) { best = k; n = v; } return best; }

// ---------- chart helpers ----------
function axisY(x0, x1, yScale, ticks, fmt) {
  return ticks.map((t) => `<line x1="${x0}" x2="${x1}" y1="${yScale(t)}" y2="${yScale(t)}" stroke="var(--grid)"/><text x="${x0 - 8}" y="${yScale(t) + 4}" text-anchor="end" font-size="12" fill="var(--text-secondary)">${fmt(t)}</text>`).join("");
}

// ---------- shared helpers ----------
const PRIZE_COL = { top: "#257de0", mid: "#f47230", none: "#d9d9e0" };
const MIXED_COL = "#6a4ce2";
function miniPie(w, cx, cy, r) {
  let out = "", start = 0;
  const only = ["top", "mid", "none"].find((g) => w[g] === 100);
  if (only) return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${PRIZE_COL[only]}" stroke="#191919" stroke-width="1.2"/>`;
  for (const g of ["top", "mid", "none"]) {
    const cnt = w[g]; if (!cnt) continue;
    const a0 = -Math.PI / 2 + (start / 100) * 2 * Math.PI, a1 = a0 + (cnt / 100) * 2 * Math.PI;
    out += `<path d="M${cx},${cy} L${(cx + r * Math.cos(a0)).toFixed(1)},${(cy + r * Math.sin(a0)).toFixed(1)} A${r},${r} 0 ${cnt > 50 ? 1 : 0} 1 ${(cx + r * Math.cos(a1)).toFixed(1)},${(cy + r * Math.sin(a1)).toFixed(1)} Z" fill="${PRIZE_COL[g]}" stroke="#fff" stroke-width="1"/>`;
    start += cnt;
  }
  return out + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#191919" stroke-width="1.2"/>`;
}
function wheelText(w) {
  const parts = [];
  if (w.top) parts.push(`${w.top}% ${NAMES.topShort}`);
  if (w.mid) parts.push(`${w.mid}% ${NAMES.midShort}`);
  if (w.none) parts.push(`${w.none}% nothing`);
  return w.top === 100 || w.mid === 100 ? `sure ${w.top ? NAMES.topShort : NAMES.midShort}` : parts.join(", ");
}
function ciStats(v) {
  const m = SOS.mean(v), se = SOS.sd(v) / Math.sqrt(v.length);
  return { m, lo: m - 1.96 * se, hi: m + 1.96 * se, n: v.length };
}

// 1. utility histogram
function chartUtil(usable, excluded) {
  const bins = Array.from({ length: 9 }, (_, i) => ({ lo: 10 + i * 10, n: 0 }));
  for (const a of usable) bins[Math.max(0, Math.min(8, Math.floor((a.utilityMiddle * 100 - 10) / 10)))].n++;
  const W = 1000, H = 300, L = 50, R = 20, T = 16, B = 50;
  const maxN = Math.max(1, ...bins.map((b) => b.n));
  const bw = (W - L - R) / 9;
  const ys = (n) => T + (H - T - B) * (1 - n / maxN);
  const tickStep = maxN <= 5 ? 1 : Math.ceil(maxN / 5);
  const ticks = []; for (let t = 0; t <= maxN; t += tickStep) ticks.push(t);
  let s = axisY(L, W - R, ys, ticks, (t) => t);
  bins.forEach((b, i) => {
    const x = L + i * bw + 2, y = ys(b.n);
    if (b.n) s += `<path d="M${x},${H - B} V${y + 4} Q${x},${y} ${x + 4},${y} H${x + bw - 8} Q${x + bw - 4},${y} ${x + bw - 4},${y + 4} V${H - B} Z" fill="${PRIZE_COL.mid}" data-tip="${esc(`<b>${b.lo}–${b.lo + 10}%</b><br>${b.n} player${b.n === 1 ? "" : "s"}`)}"/>`;
    if (b.n) s += `<text x="${x + bw / 2 - 2}" y="${y - 6}" text-anchor="middle" font-size="13" font-weight="600" fill="var(--text-primary)">${b.n}</text>`;
    s += `<text x="${L + i * bw}" y="${H - B + 18}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">${b.lo}%</text>`;
  });
  s += `<text x="${W - R}" y="${H - B + 18}" text-anchor="end" font-size="12" fill="var(--text-secondary)">100%</text>`;
  s += `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--axis)"/>`;
  s += `<text x="${(L + W) / 2}" y="${H - 8}" text-anchor="middle" font-size="13" fill="var(--text-secondary)">value of the ${esc(NAMES.midShort)} = chance of the ${esc(NAMES.topShort)} at which the player switched to spinning</text>`;
  s += `<text x="${L - 8}" y="${H - B - 4}" text-anchor="end" font-size="11" fill="var(--text-secondary)"></text><text transform="translate(12,${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="var(--text-secondary)">players</text>`;
  $("chartUtil").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${s}</svg>` +
    (excluded ? `<p class="muted" style="font-size:13px;margin:4px 0 0">${excluded} player(s) never switched in the plain rounds (value below 10% or above 90%) and are not shown.</p>` : "");
  bindTips($("chartUtil"));
}

// 2. main test: switch point per round type
function chartMain(usable) {
  const ctxs = ["plain", "nothing", "middle", "top"];
  const titles = { plain: "Plain rounds", nothing: "+ nothing in both", middle: `+ ${NAMES.midShort} in both`, top: `+ ${NAMES.topShort} in both` };
  const st = {};
  for (const c of ctxs) {
    st[c] = ciStats(usable.map((a) => a.byCtx[c].switchPct));
    if (c !== "plain") {
      const v = usable.map((a) => a.shift[c]);
      st[c].shift = SOS.mean(v);
      st[c].down = v.filter((x) => x < 0).length; st[c].up = v.filter((x) => x > 0).length; st[c].same = v.length - st[c].down - st[c].up;
      st[c].p = SOS.signTest(st[c].down, st[c].up);
    }
  }
  const W = 1000, rowH = 92, T = 34, B = 48, L = 330, R = 210, H = T + rowH * 4 + B;
  const xs = (v) => L + ((W - L - R) * (v - 0)) / (100 - 0);
  let s = "";
  for (const t of [10, 20, 30, 40, 50, 60, 70, 80, 90]) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--grid)"/><text x="${xs(t)}" y="${H - B + 18}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">${t}%</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 10}" text-anchor="middle" font-size="13" fill="var(--text-secondary)">switch point: chance of the ${esc(NAMES.topShort)} at which players start to spin</text>`;
  const ref = st.plain.m;
  if (isFinite(ref)) {
    s += `<line x1="${xs(ref)}" x2="${xs(ref)}" y1="${T - 8}" y2="${H - B}" stroke="#191919" stroke-width="1.5" stroke-dasharray="6 5"/>`;
    s += `<text x="${xs(ref)}" y="${T - 14}" text-anchor="middle" font-size="12" fill="var(--text-primary)">plain = ${Math.round(ref)}% (linear utility: every dot here)</text>`;
  }
  ctxs.forEach((c, i) => {
    const y = T + i * rowH + rowH / 2;
    if (i) s += `<line x1="0" x2="${W}" y1="${T + i * rowH}" y2="${T + i * rowH}" stroke="var(--grid)"/>`;
    const { safe, risky } = SOS.pair(c, 60);
    s += `<text x="8" y="${y - 18}" font-size="15" font-weight="700" fill="var(--text-primary)">${esc(titles[c])}</text>`;
    s += miniPie(safe, 30, y + 14, 20) + `<text x="62" y="${y + 19}" font-size="12" fill="var(--text-secondary)">vs</text>` + miniPie(risky, 104, y + 14, 20);
    s += `<text x="134" y="${y + 10}" font-size="11" fill="var(--text-secondary)">${esc(wheelText(safe))}</text><text x="134" y="${y + 26}" font-size="11" fill="var(--text-secondary)">vs ${esc(wheelText(risky))}</text>`;
    const col = c === "plain" ? "#191919" : MIXED_COL;
    const d = st[c];
    if (isFinite(d.lo)) s += `<line x1="${xs(Math.max(0, d.lo))}" x2="${xs(Math.min(100, d.hi))}" y1="${y}" y2="${y}" stroke="${col}" stroke-width="2.5" stroke-linecap="round"/>`;
    if (isFinite(d.m)) {
      s += `<circle cx="${xs(d.m)}" cy="${y}" r="9" fill="${col}" stroke="#fff" stroke-width="2" data-tip="${esc(`<b>${titles[c]}</b><br>average switch point ${d.m.toFixed(1)}%${isFinite(d.lo) ? `<br>95% interval ${d.lo.toFixed(1)}–${d.hi.toFixed(1)}%` : ""}<br>${d.n} player${d.n === 1 ? "" : "s"}`)}"/>`;
      s += `<text x="${xs(d.m)}" y="${y - 15}" text-anchor="middle" font-size="12" font-weight="600" fill="var(--text-primary)">${Math.round(d.m)}%</text>`;
    }
    if (c !== "plain" && isFinite(d.shift)) {
      const sh = d.shift, sig = d.p < 0.05;
      s += `<text x="${W - R + 16}" y="${y - 6}" font-size="16" font-weight="700" fill="var(--text-primary)">${sh > 0 ? "+" : ""}${sh.toFixed(1)} pts</text>`;
      
      s += `<text x="${W - R + 16}" y="${y + 14}" font-size="12" fill="var(--text-secondary)">${sig ? "unlikely to be chance" : "could be chance"} (p ${d.p < 0.001 ? "< 0.001" : "= " + d.p.toFixed(2)})</text>`;
    } else if (c === "plain") {
      s += `<text x="${W - R + 16}" y="${y + 4}" font-size="13" fill="var(--text-secondary)">reference</text>`;
    }
  });
  $("chartMain").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${s}</svg>
    <p class="muted" style="font-size:13px;margin:6px 0 0">Shift = average move of each player's own switch point vs their plain rounds · ${usable.length} player${usable.length === 1 ? "" : "s"}</p>`;
  bindTips($("chartMain"));
}

// 3. detail: three small panels, plain vs one mixed version
function chartDetail(curves) {
  const panels = [["nothing", "+ nothing in both"], ["middle", `+ ${NAMES.midShort} in both`], ["top", `+ ${NAMES.topShort} in both`]];
  const PW = 320, W = PW * 3, H = 280, L = 40, R = 14, T = 34, B = 44;
  let s = "";
  panels.forEach(([c, title], pi) => {
    const ox = pi * PW;
    const xs = (k) => ox + L + ((PW - L - R) * (k - 10)) / 80;
    const ys = (p) => T + ((H - T - B) * (100 - p)) / 100;
    s += `<text x="${ox + L}" y="18" font-size="14" font-weight="700" fill="var(--text-primary)">${esc(title)}</text>`;
    for (const t of [0, 50, 100]) s += `<line x1="${ox + L}" x2="${ox + PW - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="${t === 50 ? "var(--axis)" : "var(--grid)"}" ${t === 50 ? 'stroke-dasharray="4 4"' : ""}/><text x="${ox + L - 6}" y="${ys(t) + 4}" text-anchor="end" font-size="11" fill="var(--text-secondary)">${t}%</text>`;
    if (pi === 0) s += `<text x="${ox + PW - R}" y="${ys(50) - 5}" text-anchor="end" font-size="10" fill="var(--text-secondary)">torn</text>`;
    for (const k of [10, 30, 50, 70, 90]) s += `<text x="${xs(k)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${k}%</text>`;
    for (const [key, col, dash, w] of [["plain", "#8a8a8a", 'stroke-dasharray="6 4"', 2], [c, MIXED_COL, "", 2.5]]) {
      const pts = curves[key].filter((p) => p.pct != null);
      s += `<path d="${pts.map((p, i) => (i ? "L" : "M") + xs(p.k).toFixed(1) + "," + ys(p.pct).toFixed(1)).join(" ")}" fill="none" stroke="${col}" stroke-width="${w}" ${dash} stroke-linejoin="round"/>`;
      for (const p of pts) s += `<circle cx="${xs(p.k)}" cy="${ys(p.pct)}" r="${key === "plain" ? 3 : 4}" fill="${col}" stroke="#fff" stroke-width="1.5" data-tip="${esc(`<b>${key === "plain" ? "Plain" : title}</b><br>plain trip chance ${p.k}%<br>${Math.round(p.pct)}% chose the risky wheel (n=${p.n})`)}"/>`;
    }
    s += `<line x1="${ox + L}" x2="${ox + PW - R}" y1="${H - B}" y2="${H - B}" stroke="var(--axis)"/>`;
  });
  s += `<text x="${W / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">chance of the ${esc(NAMES.topShort)} in the plain risky wheel</text>`;
  $("chartDetail").innerHTML = `<div class="legend"><span><span class="sw" style="background:repeating-linear-gradient(90deg,#8a8a8a 0 6px,transparent 6px 10px)"></span>Plain rounds</span><span><span class="sw" style="background:${MIXED_COL}"></span>Mixed version (named above each panel)</span></div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${s}</svg>`;
  bindTips($("chartDetail"));
}

// 4. one number vs self-agreement
function hbars(id, rows, color) {
  const W = 520, rowH = 54, L = 10, R = 56, T = 4, H = T + rowH * rows.length;
  const xs = (v) => L + (W - L - R) * v;
  let s = "";
  rows.forEach(([name, v, desc, col], i) => {
    const y = T + i * rowH;
    s += `<text x="${L}" y="${y + 15}" font-size="14" fill="var(--text-primary)">${esc(name)}</text>`;
    s += `<rect x="${L}" y="${y + 24}" width="${W - L - R}" height="16" rx="4" fill="var(--surface-2)"/>`;
    if (!isNaN(v)) s += `<rect x="${L}" y="${y + 24}" width="${Math.max(0, xs(v) - L)}" height="16" rx="4" fill="${col || color}" data-tip="${esc(`<b>${name}</b><br>${(100 * v).toFixed(1)}%<br>${desc}`)}"/>`;
    s += `<text x="${W - R + 8}" y="${y + 37}" font-size="14" font-weight="700" fill="var(--text-primary)">${fmtPct(v)}</text>`;
  });
  $(id).innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:640px;height:auto">${s}</svg>`;
  bindTips($(id));
}
function chartFit(all) {
  hbars("chartFit", [
    ["Explained by one number per player", SOS.mean(all.map((a) => a.oneNumberFit)), "Best single switch point across all 90 main choices", MIXED_COL],
    ["Most any model could explain", SOS.mean(all.map((a) => (1 + a.consistency) / 2)), "Players gave the same answer to a repeated round " + fmtPct(SOS.mean(all.map((a) => a.consistency))) + " of the time. When the two answers differ, any model can match only one of them, so this is the maximum.", "#8a8a8a"],
  ]);
}

// 5. checks
function chartChecks(all) {
  const labels = {
    "more-top-chance": "60% top prize beats 40% (Th. 4)",
    "mix-beats-middle": "½ top + ½ middle beats sure middle (Th. 3)",
    "middle-beats-mix": "sure middle beats ½ middle + ½ nothing (Th. 3)",
    "top-beats-mix": "sure top beats 70% top + 30% middle (Th. 3)",
  };
  const rows = Object.keys(labels).map((id) => {
    const ts = RAW.flatMap((s) => (s.trials || []).filter((t) => t.checkId === id));
    return [labels[id], ts.length ? ts.filter((t) => t.correct).length / ts.length : NaN, `chose the better wheel (n=${ts.length})`];
  });
  hbars("chartChecks", rows, "#257de0");
}

let FLIPS = [], TYPES = null;
// ---------- shared: Axiom 3 shift statistics ----------
function shiftStats(usable, c) {
  const v = usable.map((a) => a.shift[c]);
  const down = v.filter((x) => x < 0).length, up = v.filter((x) => x > 0).length;
  return { m: SOS.mean(v), down, up, same: v.length - down - up, p: SOS.signTest(down, up), n: v.length };
}
const MOVE = 10; // a full step of the grid; smaller moves can come from a single inconsistent click
function classify(a) {
  if (!a.usable) return "unmeasured";
  const moved = ["nothing", "middle", "top"].filter((c) => Math.abs(a.shift[c]) > MOVE);
  if (!moved.length) return "fits";
  return moved.every((c) => (c === "middle" ? a.shift[c] > 0 : a.shift[c] < 0)) ? "certainty" : "other";
}
function verdict(kind, text) {
  const map = { good: ["✓", "#0aac23"], bad: ["✗", "#d43b3b"], neutral: ["○", "#8a8a8a"], info: ["●", "#257de0"] };
  const [icon, col] = map[kind];
  return `<span style="white-space:nowrap"><b style="color:${col}">${icon}</b> <b>${text}</b></span>`;
}

// At a glance: scorecard
function scorecard(subs, all, usable) {
  const enough = usable.length >= 5;
  const f1 = SOS.mean(all.map((a) => a.oneNumberFit)), fMax = SOS.mean(all.map((a) => (1 + a.consistency) / 2));
  const checks = SOS.mean(all.map((a) => a.checksPassed / (a.checksTotal || 1)));
  const us = usable.map((a) => 100 * a.utilityMiddle);
  const ctxLabel = { nothing: "nothing", middle: "the " + NAMES.midShort, top: "the " + NAMES.topShort };
  const rows = [
    ["Mixture set", "Every wheel is a mixture of prizes; each mixed round is ½·(plain wheel) + ½·(extra prize)", "—", verdict("info", "Built into the design")],
    ["Axiom 1: complete, transitive ranking", "Every round forced a choice", "—", verdict("neutral", "Assumed, not tested")],
    ["Axiom 2: continuity (switch point exists)", "Looked for each player's switch point as the chance of the top prize rose", `${usable.length} of ${all.length} players switched within 10–90%`, verdict("info", "Illustrated (finite data can't test it)")],
    ["Theorems 1, 6, 7: switch point = utility", "Switch point in plain rounds = utility of the middle prize (nothing = 0, top = 1)", us.length ? `median ${Math.round(SOS.median(us))}%, range ${Math.round(Math.min(...us))}–${Math.round(Math.max(...us))}%` : "—", verdict("info", "Measured for each player")],
  ];
  for (const c of ["nothing", "middle", "top"]) {
    const st = shiftStats(usable, c);
    const res = st.n ? `switch point moved ${st.m > 0 ? "+" : ""}${st.m.toFixed(1)} pts (${st.down} earlier, ${st.up} later; p ${st.p < 0.001 ? "< 0.001" : "= " + st.p.toFixed(2)})` : "—";
    const v = !enough ? verdict("neutral", "Not enough players yet") : st.p < 0.05 ? verdict("bad", "Violated") : verdict("good", "No clear violation");
    rows.push([`Axiom 3: + ${ctxLabel[c].replace("the ", "")} in both`, `Same 50–50 mix added to both wheels; does the switch point move?`, res, v]);
  }
  rows.push(["Theorems 3 & 4 (sanity checks)", "4 rounds with one clearly better wheel", `${fmtPct(checks)} chose the better wheel`, checks >= 0.9 ? verdict("good", "Supported") : verdict("bad", "Often missed")]);
  rows.push(["Theorem 8: one linear utility per person", "Best single switch point used to explain all 90 main choices", `${fmtPct(f1)} explained (most possible ${fmtPct(fMax)})`, !all.length ? "—" : f1 >= fMax - 0.05 ? verdict("good", "Close to the maximum") : verdict("bad", "Falls short")]);
  $("scorecard").innerHTML = `<table class="score"><thead><tr><th>Part of the theory</th><th>Result</th><th>Verdict</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[2])}</td><td>${r[3]}</td></tr>`).join("")}</tbody></table>`;
}

// 6. flip table
function flipTable(subs) {
  const idx = (s) => { const m = new Map(); for (const t of s.trials || []) if (t.type === "main") m.set(`${t.context}:${t.k}:${t.block}`, t.choseRisky); return m; };
  const maps = subs.map(idx);
  const count = (fa, fb) => {
    let same = 0, toRisky = 0, toSafe = 0;
    for (const m of maps) for (const k of SOS.LEVELS) for (const [a, b] of fa(k)) {
      const x = m.get(a), y = m.get(b);
      if (x === undefined || y === undefined) continue;
      if (x === y) same++; else if (y) toRisky++; else toSafe++;
    }
    return { same, toRisky, toSafe, n: same + toRisky + toSafe };
  };
  const rows = [
    ["Plain question answered twice (noise baseline)", count((k) => [[`plain:${k}:1`, `plain:${k}:2`]]), true],
    ["Plain vs + nothing in both", count((k) => [1, 2].map((b) => [`plain:${k}:${b}`, `nothing:${k}:${b}`]))],
    [`Plain vs + ${NAMES.midShort} in both`, count((k) => [1, 2].map((b) => [`plain:${k}:${b}`, `middle:${k}:${b}`]))],
    [`Plain vs + ${NAMES.topShort} in both`, count((k) => [1, 2].map((b) => [`plain:${k}:${b}`, `top:${k}:${b}`]))],
  ];
  const pc = (x, n) => (n ? Math.round((100 * x) / n) + "%" : "–");
  FLIPS = rows.map(([name, c]) => ({ name, ...c }));
  const body = rows.map(([name, c, base]) => {
    const changed = c.toRisky + c.toSafe;
    const p = SOS.signTest(c.toRisky, c.toSafe);
    let v;
    if (base) v = `<span class="muted">changes here are pure noise</span>`;
    else if (changed < 8) v = verdict("neutral", "Too few changes to judge");
    else if (p < 0.05) v = verdict("bad", c.toRisky > c.toSafe ? "Systematically toward the gamble" : "Systematically toward the safe wheel");
    else v = verdict("good", "Changes go both ways (like noise)");
    const barW = 160, r = changed ? (barW * c.toRisky) / changed : 0;
    const bar = changed ? `<svg width="${barW}" height="12" style="vertical-align:middle"><rect width="${r}" height="12" rx="3" fill="${MIXED_COL}"/><rect x="${r}" width="${barW - r}" height="12" rx="3" fill="#8a8a8a"/></svg>` : "";
    return `<tr><td>${esc(name)}</td><td>${pc(c.same, c.n)}</td><td>${pc(changed, c.n)}</td><td>${c.toRisky} → gamble · ${c.toSafe} → safe ${bar}</td><td>${v}${!base && changed ? `<br><span class="muted" style="font-size:12px">p ${p < 0.001 ? "< 0.001" : "= " + p.toFixed(3)}</span>` : ""}</td></tr>`;
  }).join("");
  $("flipTable").innerHTML = `<table class="score"><thead><tr><th>Comparison</th><th>Same answer</th><th>Changed</th><th>Direction of changes <span class="muted" style="font-weight:400">(purple = to gamble, grey = to safe)</span></th><th>Verdict</th></tr></thead><tbody>${body}</tbody></table>`;
}

// 7. player types: one square per player + per-version movement
function chartTypes(usable, unmeasured) {
  const n = usable.length;
  const cnt = { fits: 0, certainty: 0, other: 0 };
  for (const a of usable) cnt[classify(a)]++;
  TYPES = { ...cnt, n };
  const COL = { fits: "#0aac23", certainty: MIXED_COL, other: "#8a8a8a" };
  const LAB = { fits: "Fits linear utility", certainty: "Certainty-effect pattern", other: "Mixed moves" };
  // A: one square per player
  const order = ["fits", "certainty", "other"];
  const sq = 30, gap = 6, perRow = Math.max(10, Math.min(20, Math.ceil(n / 2)));
  const rows = Math.ceil(n / perRow) || 1;
  const W1 = 1000, H1 = 40 + rows * (sq + gap) + 10;
  let s = "", i = 0;
  for (const t of order) for (let k = 0; k < cnt[t]; k++, i++) {
    const x = (i % perRow) * (sq + gap), y = 40 + Math.floor(i / perRow) * (sq + gap);
    s += `<rect x="${x}" y="${y}" width="${sq}" height="${sq}" rx="6" fill="${COL[t]}"/>`;
  }
  let lx = 0;
  for (const t of order) {
    s += `<rect x="${lx}" y="6" width="16" height="16" rx="4" fill="${COL[t]}"/><text x="${lx + 22}" y="19" font-size="14" fill="var(--text-primary)"><tspan font-weight="700">${LAB[t]}</tspan>: ${cnt[t]} (${n ? Math.round((100 * cnt[t]) / n) : 0}%)</text>`;
    lx += 300;
  }
  const partA = `<div style="font-weight:700;font-size:14px;margin:4px 0 6px">Each square = one player</div><svg viewBox="0 0 ${W1} ${H1}" style="width:100%;max-width:900px;height:auto">${s}</svg>`;

  // B: per version, moved earlier / within ±10 / later
  const V = VNAME(), ctxs = ["nothing", "middle", "top"];
  const W = 1000, rowH = 52, L = 130, R = 20, T = 34, H = T + rowH * 3 + 8;
  const BC = { earlier: "#257de0", same: "#d9d9e0", later: "#ec4647" };
  let t2 = "";
  const legend = [["earlier", "Gambled more (moved >10 pts earlier)"], ["same", "Barely moved (within ±10)"], ["later", "More cautious (moved >10 pts later)"]];
  let lx2 = L;
  for (const [k, lab] of legend) { t2 += `<rect x="${lx2}" y="6" width="14" height="14" rx="3" fill="${BC[k]}"/><text x="${lx2 + 20}" y="18" font-size="12.5" fill="var(--text-primary)">${lab}</text>`; lx2 += 290; }
  ctxs.forEach((c, r) => {
    const y = T + r * rowH;
    const e = usable.filter((a) => a.shift[c] < -MOVE).length, l = usable.filter((a) => a.shift[c] > MOVE).length, m = n - e - l;
    t2 += `<text x="${L - 12}" y="${y + 24}" text-anchor="end" font-size="14" font-weight="700" fill="var(--text-primary)">${esc(V[c])}</text>`;
    let x = L;
    for (const [k, v] of [["earlier", e], ["same", m], ["later", l]]) {
      const w = n ? ((W - L - R) * v) / n : 0;
      if (w > 0) {
        t2 += `<rect x="${x}" y="${y + 4}" width="${Math.max(0, w - 2)}" height="34" rx="5" fill="${BC[k]}"/>`;
        if (w > 14) t2 += `<text x="${x + w / 2 - 1}" y="${y + 26}" text-anchor="middle" font-size="${w > 34 ? 13 : 11}" font-weight="700" fill="${k === "same" ? "#191919" : "#fff"}">${v}</text>`;
      }
      x += w;
    }
  });
  const partB = `<div style="font-weight:700;font-size:14px;margin:18px 0 6px">How players' switch points moved in each version</div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${t2}</svg>`;
  $("chartTypes").innerHTML = partA + partB + (unmeasured ? `<p class="muted" style="font-size:13px;margin:4px 0 0">${unmeasured} player(s) had no switch point in the plain rounds and are not included.</p>` : "");
}


// ---------- detailed analyses ----------
const VNAME = () => ({ plain: "Plain", nothing: "+ nothing", middle: `+ ${NAMES.midShort}`, top: `+ ${NAMES.topShort}` });

function statsTable(usable) {
  const V = VNAME();
  const rows = ["plain", "nothing", "middle", "top"].map((c) => {
    const sw = usable.map((a) => a.byCtx[c].switchPct);
    const ci = ciStats(sw);
    if (c === "plain") return [V[c], ci.m, SOS.median(sw), ci, null];
    return [V[c], ci.m, SOS.median(sw), ci, shiftStats(usable, c), SOS.median(usable.map((a) => a.shift[c]))];
  });
  const f = (x, d = 1) => (x == null || !isFinite(x) ? "–" : x.toFixed(d));
  const body = rows.map(([name, m, med, ci, st, medShift]) => `<tr>
    <td>${esc(name)}</td><td>${f(m)}%</td><td>${f(med, 0)}%</td><td>${isFinite(ci.lo) ? `${f(ci.lo)}–${f(ci.hi)}%` : "–"}</td>
    <td>${st ? `<b>${st.m > 0 ? "+" : ""}${f(st.m)}</b>` : "reference"}</td>
    <td>${st ? (st.p < 0.001 ? "< 0.001" : st.p.toFixed(3)) : "–"}</td>
    <td>${st ? (usable.length < 5 ? verdict("neutral", "too few players") : st.p < 0.05 ? verdict("bad", "Axiom 3 broken") : verdict("good", "no clear violation")) : ""}</td></tr>`).join("");
  $("statsTable").innerHTML = `<table class="score num"><thead><tr><th>Version</th><th>Mean switch point</th><th>Median</th><th>95% interval</th><th>Mean shift (pts)</th><th>p (sign test)</th><th>Result</th></tr></thead><tbody>${body}</tbody></table>`;
}

function chartStrip(usable) {
  const V = VNAME(), ctxs = ["nothing", "middle", "top"];
  const all = usable.flatMap((a) => ctxs.map((c) => a.shift[c]));
  const lim = Math.max(30, Math.ceil(Math.max(0, ...all.map(Math.abs)) / 10) * 10);
  const W = 1000, rowH = 110, L = 150, R = 30, T = 24, B = 40, H = T + rowH * 3 + B;
  const xs = (v) => L + ((W - L - R) * (v + lim)) / (2 * lim);
  let s = `<rect x="${xs(-10)}" y="${T}" width="${xs(10) - xs(-10)}" height="${rowH * 3}" fill="#f1f1f4"/>`;
  for (let t = -lim; t <= lim; t += 10) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--grid)"/><text x="${xs(t)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${t > 0 ? "+" : ""}${t}</text>`;
  s += `<line x1="${xs(0)}" x2="${xs(0)}" y1="${T}" y2="${H - B}" stroke="#191919" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  s += `<text x="${xs(-lim) + 2}" y="${T - 8}" font-size="11" fill="var(--text-secondary)">← spun at a lower chance (gambled more)</text><text x="${xs(lim) - 2}" y="${T - 8}" text-anchor="end" font-size="11" fill="var(--text-secondary)">spun at a higher chance (more cautious) →</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">shift in switch point vs plain rounds (percentage points)</text>`;
  ctxs.forEach((c, i) => {
    const y0 = T + i * rowH, yc = y0 + rowH / 2;
    if (i) s += `<line x1="0" x2="${W}" y1="${y0}" y2="${y0}" stroke="var(--grid)"/>`;
    s += `<text x="${L - 14}" y="${yc + 5}" text-anchor="end" font-size="14" font-weight="700" fill="var(--text-primary)">${esc(V[c])}</text>`;
    const counts = new Map();
    for (const a of usable) {
      const v = Math.round(a.shift[c] / 2.5) * 2.5, k = counts.get(v) || 0; counts.set(v, k + 1);
      const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 9;
      s += `<circle cx="${xs(a.shift[c])}" cy="${yc + Math.max(-rowH / 2 + 8, Math.min(rowH / 2 - 8, off))}" r="5" fill="${MIXED_COL}" fill-opacity=".7" stroke="#fff" stroke-width="1"/>`;
    }
    const m = SOS.mean(usable.map((a) => a.shift[c]));
    if (isFinite(m)) s += `<line x1="${xs(m)}" x2="${xs(m)}" y1="${y0 + 10}" y2="${y0 + rowH - 10}" stroke="#191919" stroke-width="3"/><text x="${xs(m)}" y="${y0 + 8}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--text-primary)">avg ${m > 0 ? "+" : ""}${m.toFixed(1)}</text>`;
  });
  $("chartStrip").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${s}</svg>`;
}

function lerpCol(a, b, t) {
  const h = (x) => [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16));
  const A = h(a), Bc = h(b);
  return "#" + A.map((v, i) => Math.round(v + (Bc[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
function heatmaps(curves) {
  const V = VNAME(), rows = ["plain", "nothing", "middle", "top"];
  const cell = 46, L = 92, T = 26, W = L + cell * 9 + 6;
  const grid = (valueOf, colorOf, textOf, rowsUsed) => {
    const H = T + cell * rowsUsed.length + 30;
    let s = "";
    SOS.LEVELS.forEach((k, j) => (s += `<text x="${L + j * cell + cell / 2}" y="${T - 8}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${k}%</text>`));
    rowsUsed.forEach((c, i) => {
      s += `<text x="${L - 8}" y="${T + i * cell + cell / 2 + 4}" text-anchor="end" font-size="12" font-weight="600" fill="var(--text-primary)">${esc(V[c])}</text>`;
      SOS.LEVELS.forEach((k, j) => {
        const v = valueOf(c, j);
        const col = v == null ? "#f6f6f8" : colorOf(v);
        s += `<rect x="${L + j * cell + 1}" y="${T + i * cell + 1}" width="${cell - 2}" height="${cell - 2}" rx="4" fill="${col}"><title>${V[c]} · ${k}%: ${v == null ? "no data" : textOf(v)}</title></rect>`;
        if (v != null) { const dark = textDark(col); s += `<text x="${L + j * cell + cell / 2}" y="${T + i * cell + cell / 2 + 4}" text-anchor="middle" font-size="11" font-weight="600" fill="${dark ? "#191919" : "#fff"}">${textOf(v)}</text>`; }
      });
    });
    s += `<text x="${L + (cell * 9) / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">chance of the ${esc(NAMES.topShort)} in the plain risky wheel</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${s}</svg>`;
  };
  const textDark = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return 0.299 * r + 0.587 * g + 0.114 * b > 150; };
  $("heatAbs").innerHTML = `<div style="font-weight:700;font-size:14px;margin-bottom:2px">% choosing the risky wheel</div>` + grid((c, j) => curves[c][j].pct, (v) => lerpCol("#eef4fc", "#1b4f99", v / 100), (v) => Math.round(v) + "%", rows);
  const diff = (c, j) => (curves[c][j].pct == null || curves.plain[j].pct == null ? null : curves[c][j].pct - curves.plain[j].pct);
  const dcol = (v) => { const t = Math.min(1, Math.abs(v) / 30); return v >= 0 ? lerpCol("#efefef", "#257de0", t) : lerpCol("#efefef", "#ec4647", t); };
  $("heatDiff").innerHTML = `<div style="font-weight:700;font-size:14px;margin-bottom:2px">Difference from plain (points)</div>` + grid(diff, dcol, (v) => (v > 0 ? "+" : "") + Math.round(v), ["nothing", "middle", "top"]);
}

function chartStable(subs) {
  const pts = [];
  for (const s of subs) {
    const fit = (b) => SOS.fitSwitch((s.trials || []).filter((t) => t.type === "main" && t.context === "plain" && t.block === b).map((t) => ({ k: t.k, choseRisky: t.choseRisky })));
    const a = fit(1), b = fit(2);
    if (!a.censored && !b.censored) pts.push([a.switchPct, b.switchPct]);
  }
  const W = 460, H = 400, L = 50, R = 16, T = 14, B = 44;
  const xs = (v) => L + ((W - L - R) * (v - 10)) / 90, ys = (v) => H - B - ((H - T - B) * (v - 10)) / 90;
  let s = "";
  for (const t of [20, 40, 60, 80, 100]) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--grid)"/><line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="var(--grid)"/><text x="${xs(t)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${t}%</text><text x="${L - 6}" y="${ys(t) + 4}" text-anchor="end" font-size="11" fill="var(--text-secondary)">${t}%</text>`;
  s += `<line x1="${xs(10)}" y1="${ys(10)}" x2="${xs(100)}" y2="${ys(100)}" stroke="#191919" stroke-dasharray="5 4"/>`;
  const seen = new Map();
  for (const [a, b] of pts) { const key = a + ":" + b, k = seen.get(key) || 0; seen.set(key, k + 1); s += `<circle cx="${xs(a) + (k % 3) * 5 - 5}" cy="${ys(b) - Math.floor(k / 3) * 5}" r="5.5" fill="${MIXED_COL}" fill-opacity=".7" stroke="#fff" stroke-width="1"/>`; }
  s += `<text x="${(L + W) / 2}" y="${H - 6}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">switch point, first half</text>`;
  s += `<text transform="translate(12,${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="var(--text-secondary)">switch point, second half</text>`;
  $("chartStable").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:480px;height:auto">${s}</svg>`;
  STABLE = pts;
}

function chartCons(subs, all) {
  const V = VNAME();
  const agree = { plain: [0, 0], nothing: [0, 0], middle: [0, 0], top: [0, 0] };
  const byDist = [[0, 10, "0–10"], [10, 20, "10–20"], [20, 30, "20–30"], [30, 101, "30+"]].map((b) => ({ lo: b[0], hi: b[1], lab: b[2], a: 0, n: 0 }));
  subs.forEach((s, i) => {
    const an = all[i];
    const m = new Map(); for (const t of s.trials || []) if (t.type === "main") m.set(`${t.context}:${t.k}:${t.block}`, t.choseRisky);
    for (const c of SOS.CONTEXTS) for (const k of SOS.LEVELS) {
      const x = m.get(`${c}:${k}:1`), y = m.get(`${c}:${k}:2`); if (x === undefined || y === undefined) continue;
      agree[c][1]++; if (x === y) agree[c][0]++;
      const d = Math.abs(k - an.byCtx[c].switchPct), bin = byDist.find((b) => d >= b.lo && d < b.hi);
      if (bin) { bin.n++; if (x === y) bin.a++; }
    }
  });
  hbars("chartConsVersion", SOS.CONTEXTS.map((c) => [V[c], agree[c][1] ? agree[c][0] / agree[c][1] : NaN, `${agree[c][0]} of ${agree[c][1]} repeated rounds`, c === "plain" ? "#191919" : MIXED_COL]));
  const W = 520, H = 220, L = 44, R = 16, T = 26, B = 40;
  const vals = byDist.filter((b) => b.n).map((b) => (100 * b.a) / b.n);
  const lo = Math.min(50, Math.floor((Math.min(...vals, 100) - 5) / 10) * 10);
  const xs = (i) => L + ((W - L - R) * (i + 0.5)) / byDist.length, ys = (v) => T + (H - T - B) * (1 - (v - lo) / (100 - lo));
  let s = `<text x="${L}" y="14" font-size="13" font-weight="700" fill="var(--text-primary)">By distance from the player's own switch point</text>`;
  for (const t of [lo, (lo + 100) / 2, 100]) s += `<line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="var(--grid)"/><text x="${L - 6}" y="${ys(t) + 4}" text-anchor="end" font-size="11" fill="var(--text-secondary)">${t}%</text>`;
  const good = byDist.map((b, i) => ({ ...b, i, v: b.n ? (100 * b.a) / b.n : null })).filter((b) => b.v != null);
  s += `<path d="${good.map((b, j) => (j ? "L" : "M") + xs(b.i) + "," + ys(b.v)).join(" ")}" fill="none" stroke="${MIXED_COL}" stroke-width="2.5"/>`;
  for (const b of good) s += `<circle cx="${xs(b.i)}" cy="${ys(b.v)}" r="5" fill="${MIXED_COL}" stroke="#fff" stroke-width="2"/><text x="${xs(b.i)}" y="${ys(b.v) - 10}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--text-primary)">${Math.round(b.v)}%</text>`;
  byDist.forEach((b, i) => (s += `<text x="${xs(i)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${b.lab}</text>`));
  s += `<text x="${(L + W) / 2}" y="${H - 4}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">points from own switch point</text>`;
  $("chartConsDist").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:640px;height:auto">${s}</svg>`;
  CONS = { agree, byDist };
}
let STABLE = [], CONS = null;


// 6. individual patterns: quadrant scatter + table
function chartQuad(usable, unmeasured) {
  const n = usable.length;
  const cnt = { fits: 0, certainty: 0, other: 0 };
  for (const a of usable) cnt[classify(a)]++;
  TYPES = { ...cnt, n };
  const COL = { fits: "#0aac23", certainty: MIXED_COL, other: "#8a8a8a" };
  const vals = usable.flatMap((a) => [a.shift.nothing, a.shift.middle]);
  const lim = Math.max(30, Math.ceil(Math.max(0, ...vals.map(Math.abs)) / 10) * 10 + 5);
  const W = 560, H = 520, L = 56, R = 16, T = 16, B = 50;
  const xs = (v) => L + ((W - L - R) * (v + lim)) / (2 * lim), ys = (v) => T + ((H - T - B) * (lim - v)) / (2 * lim);
  let s = "";
  // quadrant shading
  s += `<rect x="${xs(-lim)}" y="${ys(lim)}" width="${xs(0) - xs(-lim)}" height="${ys(0) - ys(lim)}" fill="#f4f1fe"/>`;
  s += `<rect x="${xs(-10)}" y="${ys(10)}" width="${xs(10) - xs(-10)}" height="${ys(-10) - ys(10)}" fill="#e7f6ea" stroke="#0aac23" stroke-dasharray="4 3"/>`;
  for (let t = -Math.floor(lim / 10) * 10; t <= lim; t += 10) {
    s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - B}" stroke="var(--grid)" stroke-opacity=".7"/><line x1="${L}" x2="${W - R}" y1="${ys(t)}" y2="${ys(t)}" stroke="var(--grid)" stroke-opacity=".7"/>`;
    if (t % 20 === 0) s += `<text x="${xs(t)}" y="${H - B + 16}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${t > 0 ? "+" : ""}${t}</text><text x="${L - 6}" y="${ys(t) + 4}" text-anchor="end" font-size="11" fill="var(--text-secondary)">${t > 0 ? "+" : ""}${t}</text>`;
  }
  s += `<line x1="${xs(0)}" x2="${xs(0)}" y1="${T}" y2="${H - B}" stroke="#191919"/><line x1="${L}" x2="${W - R}" y1="${ys(0)}" y2="${ys(0)}" stroke="#191919"/>`;
  s += `<text x="${xs(-lim) + 6}" y="${ys(lim) + 16}" font-size="11.5" font-weight="700" fill="${MIXED_COL}">Certainty-effect corner</text><text x="${xs(-lim) + 6}" y="${ys(lim) + 30}" font-size="10.5" fill="var(--text-secondary)">gambles more without a sure prize,</text><text x="${xs(-lim) + 6}" y="${ys(lim) + 43}" font-size="10.5" fill="var(--text-secondary)">holds on to a sure prize</text>`;
  s += `<text x="${xs(0)}" y="${ys(10) - 6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0a8a1d">linear utility (±10)</text>`;
  s += `<text x="${(L + W - R) / 2}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--text-secondary)">shift with nothing mixed in (← gambled more · more cautious →)</text>`;
  s += `<text transform="translate(14,${(T + H - B) / 2}) rotate(-90)" text-anchor="middle" font-size="12" fill="var(--text-secondary)">shift with ${esc(NAMES.midShort)} mixed in (↑ more cautious)</text>`;
  const seen = new Map();
  for (const a of usable) {
    const key = Math.round(a.shift.nothing / 2.5) + ":" + Math.round(a.shift.middle / 2.5), k = seen.get(key) || 0; seen.set(key, k + 1);
    const dx = [0, 7, -7, 0, 0, 7, -7][k % 7], dy = [0, 0, 0, 7, -7, 7, -7][k % 7];
    s += `<circle cx="${xs(a.shift.nothing) + dx}" cy="${ys(a.shift.middle) + dy}" r="6.5" fill="${COL[classify(a)]}" fill-opacity=".85" stroke="#fff" stroke-width="1.5"/>`;
  }
  $("chartQuad").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:600px;height:auto">${s}</svg>` + (unmeasured ? `<p class="muted" style="font-size:12px;margin:0">${unmeasured} player(s) without a plain switch point are not shown.</p>` : "");

  const pc = (x) => (n ? Math.round((100 * x) / n) : 0) + "%";
  const rows = [
    ["fits", "Fits linear utility", "switch point within ±10 pts in all three mixed versions"],
    ["certainty", "Certainty-effect pattern", "gambled more when nothing / the top prize was mixed in, or more cautious when the middle prize was — never the opposite"],
    ["other", "Mixed moves", "moved in different directions across versions"],
  ];
  const quad = { ce: 0, opp: 0, both: 0, neither: 0 };
  for (const a of usable) {
    const x = a.shift.nothing, y = a.shift.middle;
    if (x < -MOVE && y > MOVE) quad.ce++; else if (x > MOVE && y < -MOVE) quad.opp++;
  }
  $("patternTable").innerHTML = `<table class="score"><thead><tr><th>Pattern</th><th>Players</th><th>Share</th></tr></thead><tbody>${rows.map(([k, name, desc]) => `<tr><td><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${COL[k]};margin-right:6px;vertical-align:middle"></span>${name}<div class="muted" style="font-weight:400;font-size:12px;margin-top:2px">${desc}</div></td><td style="font-size:18px;font-weight:700">${cnt[k]}</td><td style="font-size:18px;font-weight:700">${pc(cnt[k])}</td></tr>`).join("")}
    <tr><td>Total</td><td><b>${n}</b></td><td>100%</td></tr></tbody></table>
    <table class="score" style="margin-top:14px"><thead><tr><th>Position in the chart</th><th>Players</th></tr></thead><tbody>
    <tr><td>Certainty-effect corner (top-left, beyond ±10 on both)</td><td><b>${quad.ce}</b></td></tr>
    <tr><td>Opposite corner (bottom-right, beyond ±10 on both)</td><td><b>${quad.opp}</b></td></tr></tbody></table>`;
  QUAD = quad;
}
let QUAD = null, PRED = null;

// 7. prediction accuracy from plain utility
function chartPredict(subs, all) {
  const V = VNAME();
  const acc = { base: [], nothing: [], middle: [], top: [] };
  subs.forEach((s, i) => {
    const a = all[i]; if (!a.usable) return;
    const main = (s.trials || []).filter((t) => t.type === "main");
    const sw = a.byCtx.plain.switchPct;
    for (const c of ["nothing", "middle", "top"]) {
      const ts = main.filter((t) => t.context === c);
      if (ts.length) acc[c].push(ts.filter((t) => (t.k > sw) === t.choseRisky).length / ts.length);
    }
    const b1 = SOS.fitSwitch(main.filter((t) => t.context === "plain" && t.block === 1).map((t) => ({ k: t.k, choseRisky: t.choseRisky })));
    const b2 = main.filter((t) => t.context === "plain" && t.block !== 1);
    if (b2.length) acc.base.push(b2.filter((t) => (t.k > b1.switchPct) === t.choseRisky).length / b2.length);
  });
  const m = (x) => SOS.mean(x);
  PRED = { base: m(acc.base), nothing: m(acc.nothing), middle: m(acc.middle), top: m(acc.top) };
  const W = 1000, rowH = 50, L = 300, R = 70, T = 10, H = T + rowH * 4 + 30;
  const xs = (v) => L + (W - L - R) * ((v - 0.5) / 0.5);
  let s = "";
  for (const t of [0.5, 0.6, 0.7, 0.8, 0.9, 1]) s += `<line x1="${xs(t)}" x2="${xs(t)}" y1="${T}" y2="${H - 30}" stroke="var(--grid)"/><text x="${xs(t)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${Math.round(t * 100)}%</text>`;
  const rows = [["base", "Plain → repeat of plain (benchmark)", "#191919"], ["nothing", `Plain → ${V.nothing}`, MIXED_COL], ["middle", `Plain → ${V.middle}`, MIXED_COL], ["top", `Plain → ${V.top}`, MIXED_COL]];
  rows.forEach(([k, name, col], i) => {
    const y = T + i * rowH, v = PRED[k];
    s += `<text x="${L - 12}" y="${y + 26}" text-anchor="end" font-size="14" font-weight="${k === "base" ? 700 : 600}" fill="var(--text-primary)">${esc(name)}</text>`;
    s += `<rect x="${xs(0.5)}" y="${y + 10}" width="${xs(1) - xs(0.5)}" height="24" rx="5" fill="var(--surface-2)"/>`;
    if (isFinite(v)) {
      s += `<rect x="${xs(0.5)}" y="${y + 10}" width="${Math.max(0, xs(Math.max(0.5, v)) - xs(0.5))}" height="24" rx="5" fill="${col}"/>`;
      s += `<text x="${xs(1) + 8}" y="${y + 27}" font-size="14" font-weight="700" fill="var(--text-primary)">${(100 * v).toFixed(0)}%</text>`;
      if (k !== "base" && isFinite(PRED.base)) { const d = 100 * (v - PRED.base); s += `<text x="${xs(Math.max(0.5, v)) - 8}" y="${y + 27}" text-anchor="end" font-size="12" font-weight="700" fill="#fff">${d >= 0 ? "+" : ""}${d.toFixed(0)} pts</text>`; }
    }
  });
  if (isFinite(PRED.base)) s += `<line x1="${xs(PRED.base)}" x2="${xs(PRED.base)}" y1="${T + 4}" y2="${H - 30}" stroke="#191919" stroke-dasharray="5 4"/>`;
  $("chartPredict").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">${s}</svg><p class="muted" style="font-size:12px;margin:0">% of choices predicted correctly (scale starts at 50% = guessing). Dashed line = benchmark.</p>`;
}

// ---------- intro diagrams + findings ----------

function introPics() {
  const M = NAMES.midShort || "middle prize", Tp = NAMES.topShort || "top prize";
  const A = { top: 0, mid: 100, none: 0 }, B = { top: 60, mid: 0, none: 40 };
  const A2 = { top: 0, mid: 50, none: 50 }, B2 = { top: 30, mid: 0, none: 70 };
  const W = 460, H = 300;
  let s = "";
  s += `<text x="${W / 2}" y="18" text-anchor="middle" font-size="13" font-weight="700" fill="var(--text-primary)">If you are torn between these two…</text>`;
  s += miniPie(A, 150, 70, 36) + `<text x="${W / 2}" y="76" text-anchor="middle" font-size="22" font-weight="700" fill="var(--text-primary)">~</text>` + miniPie(B, 310, 70, 36);
  s += `<text x="150" y="124" text-anchor="middle" font-size="11" fill="var(--text-secondary)">sure ${esc(M)}</text><text x="310" y="124" text-anchor="middle" font-size="11" fill="var(--text-secondary)">60% ${esc(Tp)}, 40% nothing</text>`;
  s += `<text x="${W / 2}" y="152" text-anchor="middle" font-size="12" fill="#6a4ce2" font-weight="700">↓ mix the same prize (here: nothing) 50–50 into both ↓</text>`;
  s += miniPie(A2, 150, 206, 36) + `<text x="${W / 2}" y="212" text-anchor="middle" font-size="22" font-weight="700" fill="var(--text-primary)">~</text>` + miniPie(B2, 310, 206, 36);
  s += `<text x="150" y="260" text-anchor="middle" font-size="11" fill="var(--text-secondary)">50% ${esc(M)}, 50% nothing</text><text x="310" y="260" text-anchor="middle" font-size="11" fill="var(--text-secondary)">30% ${esc(Tp)}, 70% nothing</text>`;
  s += `<text x="${W / 2}" y="290" text-anchor="middle" font-size="13" font-weight="700" fill="var(--text-primary)">…Axiom 3 says you should still be torn.</text>`;
  $("introPic").innerHTML = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;max-width:480px;height:auto">${s}</svg>`;

  const vers = [["plain", "Plain"], ["nothing", "+ nothing in both"], ["middle", `+ ${M} in both`], ["top", `+ ${Tp} in both`]];
  const DW = 1000, DH = 190, cw = DW / 4;
  let d = "";
  vers.forEach(([c, title], i) => {
    const { safe, risky } = SOS.pair(c, 60), x0 = i * cw;
    d += `<rect x="${x0 + 6}" y="4" width="${cw - 12}" height="${DH - 8}" rx="12" fill="${c === "plain" ? "#f6f6f8" : "#f4f1fe"}"/>`;
    d += `<text x="${x0 + cw / 2}" y="30" text-anchor="middle" font-size="14" font-weight="700" fill="var(--text-primary)">${esc(title)}</text>`;
    d += miniPie(safe, x0 + cw / 2 - 52, 86, 32) + `<text x="${x0 + cw / 2}" y="91" text-anchor="middle" font-size="12" fill="var(--text-secondary)">vs</text>` + miniPie(risky, x0 + cw / 2 + 52, 86, 32);
    d += `<text x="${x0 + cw / 2}" y="146" text-anchor="middle" font-size="11" fill="var(--text-secondary)">${esc(wheelText(safe))}</text>`;
    d += `<text x="${x0 + cw / 2}" y="164" text-anchor="middle" font-size="11" fill="var(--text-secondary)">vs ${esc(wheelText(risky))}</text>`;
  });
  $("designPic").innerHTML = `<svg viewBox="0 0 ${DW} ${DH}" style="width:100%;height:auto;margin-top:6px">${d}</svg>
    <p class="muted" style="font-size:13px;margin:4px 0 0">Example with a 60% chance of the ${esc(Tp)} in the plain risky wheel. Colours: <b style="color:${PRIZE_COL.top}">■</b> ${esc(Tp)} · <b style="color:${PRIZE_COL.mid}">■</b> ${esc(M)} · <b style="color:#b8b8c0">■</b> nothing.</p>`;
}

function findings(subs, all, usable) {
  const n = usable.length, few = n < 5;
  const L = (x) => (few ? `<i>Only ${n} player${n === 1 ? "" : "s"} so far — illustration only.</i> ` : "") + x;
  const M = NAMES.midShort, Tp = NAMES.topShort;
  const ctx = { nothing: "nothing", middle: M, top: Tp };

  const us = usable.map((a) => 100 * a.utilityMiddle).sort((a, b) => a - b);
  const q = (f) => us[Math.min(us.length - 1, Math.max(0, Math.round(f * (us.length - 1))))];
  $("find1").innerHTML = us.length ? L(`Median <b>${Math.round(SOS.median(us))}%</b> · middle half ${Math.round(q(0.25))}–${Math.round(q(0.75))}% · range ${Math.round(us[0])}–${Math.round(us[us.length - 1])}%`) : "";

  const st = {}; for (const c of ["nothing", "middle", "top"]) st[c] = shiftStats(usable, c);
  const broke = ["nothing", "middle", "top"].filter((c) => !few && st[c].p < 0.05);
  const held = ["nothing", "middle", "top"].filter((c) => !broke.includes(c));
  $("find2").innerHTML = L(few ? "" : broke.length ? `Axiom 3 <b>broken</b> for: + ${broke.map((c) => ctx[c]).join(", + ")}${held.length ? ` · <b>held</b> for: + ${held.map((c) => ctx[c]).join(", + ")}` : ""}` : `Axiom 3 <b>held</b> in all three versions`);

  const curves = SOS.choiceCurves(subs);
  const gaps = ["nothing", "middle", "top"].map((c) => {
    let sum = 0, cnt = 0, best = null;
    curves[c].forEach((pt, i) => { const pl = curves.plain[i]; if (pt.pct == null || pl.pct == null) return; const d = pt.pct - pl.pct; sum += Math.abs(d); cnt++; if (!best || Math.abs(d) > Math.abs(best.d)) best = { k: pt.k, d, mix: pt.pct, pl: pl.pct }; });
    return { c, avg: cnt ? sum / cnt : 0, best };
  }).sort((a, b) => b.avg - a.avg);
  $("find4").innerHTML = gaps[0].best ? L(`Biggest gap: <b>+ ${ctx[gaps[0].c]}</b> at ${gaps[0].best.k}% (${Math.round(gaps[0].best.mix)}% vs ${Math.round(gaps[0].best.pl)}% spin) · closest: + ${ctx[gaps[2].c]}`) : "";

  // 3: strip
  const big = (c) => usable.filter((a) => Math.abs(a.shift[c]) > 10).length;
  $("find3").innerHTML = n ? L(["nothing", "middle", "top"].map((c) => `+ ${ctx[c]}: <b>${big(c)} of ${n}</b> moved more than 10 pts`).join(" · ")) : "";
  // 4h: heatmap
  const cells = ["nothing", "middle", "top"].flatMap((c) => curves[c].map((pt, j) => ({ c, k: pt.k, d: pt.pct == null || curves.plain[j].pct == null ? null : pt.pct - curves.plain[j].pct }))).filter((x) => x.d != null);
  const strong = cells.filter((x) => Math.abs(x.d) >= 15);
  $("find4h").innerHTML = cells.length ? L(`${strong.length} of ${cells.length} cells differ from plain by 15+ points${strong.length ? ` · largest: + ${ctx[strong.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0].c]} at ${strong[0].k}% (${strong[0].d > 0 ? "+" : ""}${Math.round(strong[0].d)})` : ""}`) : "";
  // 6: patterns
  if (TYPES && TYPES.n) {
    const pc = (x) => Math.round((100 * x) / TYPES.n) + "%";
    $("find6").innerHTML = L(`<b>${TYPES.fits} of ${TYPES.n}</b> (${pc(TYPES.fits)}) fit linear utility · <b>${TYPES.certainty}</b> (${pc(TYPES.certainty)}) certainty-effect pattern · <b>${TYPES.other}</b> (${pc(TYPES.other)}) mixed${QUAD ? ` · ${QUAD.ce} in the certainty-effect corner vs ${QUAD.opp} in the opposite corner` : ""}`);
  }
  // 7p: prediction
  if (PRED && isFinite(PRED.base)) {
    const worst = ["nothing", "middle", "top"].sort((a, b) => PRED[a] - PRED[b])[0];
    $("find7p").innerHTML = L(`Benchmark <b>${Math.round(100 * PRED.base)}%</b> · mixed versions: + nothing ${Math.round(100 * PRED.nothing)}%, + ${M} ${Math.round(100 * PRED.middle)}%, + ${Tp} ${Math.round(100 * PRED.top)}% · weakest prediction: <b>+ ${ctx[worst]}</b> (${Math.round(100 * (PRED[worst] - PRED.base))} pts vs benchmark)`);
  }
  // 7: stability
  if (STABLE.length >= 2) {
    const xa = STABLE.map((p) => p[0]), xb = STABLE.map((p) => p[1]), ma = SOS.mean(xa), mb = SOS.mean(xb);
    const r = STABLE.reduce((t, p) => t + (p[0] - ma) * (p[1] - mb), 0) / Math.sqrt(xa.reduce((t, v) => t + (v - ma) ** 2, 0) * xb.reduce((t, v) => t + (v - mb) ** 2, 0) || 1);
    const mad = SOS.mean(STABLE.map((p) => Math.abs(p[0] - p[1])));
    const within = STABLE.filter((p) => Math.abs(p[0] - p[1]) <= 10).length;
    $("find7").innerHTML = L(`Correlation <b>r = ${isFinite(r) ? r.toFixed(2) : "–"}</b> · average difference ${mad.toFixed(1)} pts · ${within} of ${STABLE.length} players within 10 pts`);
  } else $("find7").innerHTML = "";
  // 8: consistency
  if (CONS) {
    const near = CONS.byDist[0], far = CONS.byDist[CONS.byDist.length - 1];
    $("find8").innerHTML = L(`Near the switch point (0–10 pts): <b>${near.n ? Math.round((100 * near.a) / near.n) : "–"}%</b> same answer · far from it (30+ pts): <b>${far.n ? Math.round((100 * far.a) / far.n) : "–"}%</b>`);
  }
  const f1 = SOS.mean(all.map((a) => a.oneNumberFit)), fMax = SOS.mean(all.map((a) => (1 + a.consistency) / 2));
  const ck = SOS.mean(all.map((a) => a.checksPassed / (a.checksTotal || 1)));
}

load();
