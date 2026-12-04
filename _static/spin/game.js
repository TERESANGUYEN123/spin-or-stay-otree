// Spin or Stay — game page (oTree). Each choice is sent to the server as it happens,
// so a page refresh continues where the player left off.
const byId = (id) => document.getElementById(id);
const NOTHING = { name: "Nothing", icon: "✖️" };
const topP = () => js_vars.top;
const midP = () => js_vars.mid;

// ---------- wheel drawing (20 slices, grouped by prize) ----------
function wheelSVG(w, opts = {}) {
  const cx = 100, cy = 100, r = 92;
  const colors = { top: "var(--top)", mid: "var(--mid)", none: "var(--none)" };
  const step = (2 * Math.PI) / 100; // wheels are in percent
  let paths = "";
  const only = ["top", "mid", "none"].find((g) => w[g] === 100);
  const single = !!only;
  if (single) {
    paths = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${colors[only]}"/>`;
  } else {
    // one solid section per prize (no thin slice lines), white borders between sections
    let start = 0;
    for (const [g, cnt] of [["top", w.top], ["mid", w.mid], ["none", w.none]]) {
      if (!cnt) continue;
      const a0 = -Math.PI / 2 + start * step, a1 = a0 + cnt * step;
      const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0);
      const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
      const large = cnt > 50 ? 1 : 0;
      paths += `<path d="M${cx},${cy} L${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" fill="${colors[g]}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>`;
      start += cnt;
    }
  }
  // icons on each prize group
  let icons = "";
  const groups = [["top", w.top], ["mid", w.mid], ["none", w.none]];
  let start = 0;
  for (const [g, cnt] of groups) {
    if (cnt >= 4) {
      const mid = -Math.PI / 2 + (start + cnt / 2) * step;
      const rr = cnt === 100 ? 0 : r * 0.6;
      const size = cnt >= 15 ? 26 : cnt >= 8 ? 18 : 13;
      const icon = g === "top" ? topP().icon : g === "mid" ? midP().icon : NOTHING.icon;
      icons += `<text x="${(cx + rr * Math.cos(mid)).toFixed(1)}" y="${(cy + rr * Math.sin(mid)).toFixed(1)}" font-size="${single ? 48 : size}" text-anchor="middle" dominant-baseline="central">${icon}</text>`;
    }
    start += cnt;
  }
  const inner = `<g>${paths}${icons}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1a1a2e" stroke-width="3"/>` +
    `<circle cx="${cx}" cy="${cy}" r="6" fill="#1a1a2e"/>`;
  return `<svg viewBox="0 0 200 200" role="img" aria-label="${describe(w).replace(/"/g, "&quot;")}">${inner}</svg>`;
}
function describe(w) {
  const parts = [];
  if (w.top) parts.push(`${w.top}% ${topP().name}`);
  if (w.mid) parts.push(`${w.mid}% ${midP().name}`);
  if (w.none) parts.push(`${w.none}% nothing`);
  return parts.join(", ");
}
function legendHTML(w) {
  const row = (color, icon, name, cnt) => cnt ? `<div class="item"><span class="sw" style="background:${color}"></span><span class="pct">${cnt}%</span><span class="nm">${icon}<span class="nmtext"> ${name}</span></span>${cnt === 100 ? '<span class="sure">guaranteed</span>' : ""}</div>` : "";
  return `<div class="legend">${row("var(--top)", topP().icon, topP().name, w.top)}${row("var(--mid)", midP().icon, midP().name, w.mid)}${row("var(--none)", NOTHING.icon, NOTHING.name, w.none)}</div>`;
}


// ---------- game (the server picks each next question: adaptive design) ----------
const game = { trial: js_vars.trial, done: js_vars.done || 0, total: js_vars.total, shownAt: 0, locked: false, pickedAt: 0, retry: null };

function renderTrial() {
  const t = game.trial;
  byId("roundLabel").textContent = `Round ${game.done + 1} / ${game.total}`;
  byId("bar").style.width = `${(100 * game.done) / game.total}%`;
  for (const side of ["left", "right"]) {
    const el = side === "left" ? byId("cLeft") : byId("cRight");
    el.classList.remove("picked");
    el.innerHTML = wheelSVG(t[side]) + legendHTML(t[side]);
    el.onclick = () => choose(side);
  }
  byId("duel").classList.remove("sos-fade"); void byId("duel").offsetWidth; byId("duel").classList.add("sos-fade");
  game.shownAt = performance.now();
  game.locked = false;
}

function choose(side) {
  if (game.locked || !game.trial) return;
  game.locked = true;
  const msg = { i: game.done, side: side, rt: Math.round(performance.now() - game.shownAt) };
  game.pickedAt = performance.now();
  (side === "left" ? byId("cLeft") : byId("cRight")).classList.add("picked");
  liveSend(msg);
  clearTimeout(game.retry);
  game.retry = setTimeout(function again() { if (game.locked) { liveSend(msg); game.retry = setTimeout(again, 3000); } }, 3000);
}

function liveRecv(data) {
  if (data.n <= game.done && game.trial) return; // nothing new
  clearTimeout(game.retry);
  game.done = data.n;
  game.trial = data.trial;
  const wait = Math.max(0, 220 - (performance.now() - game.pickedAt));
  setTimeout(() => (game.trial ? renderTrial() : finish()), wait);
}

function finish() {
  byId("s-game").classList.add("hidden");
  byId("s-saving").classList.remove("hidden");
  document.getElementById("form").submit();
}

document.addEventListener("keydown", (e) => {
  if (byId("s-game").classList.contains("hidden")) return;
  if (e.key === "ArrowLeft") { e.preventDefault(); choose("left"); }
  if (e.key === "ArrowRight") { e.preventDefault(); choose("right"); }
});

if (!game.trial) finish(); else renderTrial();
