// ─── Constants ───────────────────────────────────────────────────────────────

const SLOTS = [
  "9:15","9:30","9:45","10:00","10:15","10:30","10:45",
  "11:00","11:15","11:30","11:45",
  "12:00","12:15","12:30","12:45",
  "13:00","13:15","13:30","13:45",
  "14:00","14:15","14:30","14:45",
  "15:00","15:15","15:30"
];

const REFRESH_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes

// ─── State ────────────────────────────────────────────────────────────────────

let rows = [];
let apiKey = "";
let token = "";
let isLive = false;
let priceChart = null;
let oiChart = null;
let refreshTimer = null;
let countdownSecs = 900;
let countdownTimer = null;

// ─── Proxy base URL — auto-detects local vs Railway/production ───────────────
const PROXY_BASE = window.location.hostname === "localhost"
  ? "http://localhost:3000/kite"
  : window.location.origin + "/kite";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function nowSlot() {
  const now = new Date();
  const totalMins = now.getHours() * 60 + now.getMinutes();
  const marketOpen = 9 * 60 + 15;
  const marketClose = 15 * 60 + 30;
  if (totalMins < marketOpen) return 0;
  if (totalMins >= marketClose) return SLOTS.length - 1;
  return Math.min(Math.floor((totalMins - marketOpen) / 15), SLOTS.length - 1);
}

function fmtOI(n) {
  if (n === null || n === undefined) return "—";
  const a = Math.abs(n);
  if (a >= 1e7) return (n / 1e7).toFixed(2) + " Cr";
  if (a >= 1e5) return (n / 1e5).toFixed(2) + " L";
  return n.toLocaleString("en-IN");
}

function mvCell(v, isPrice) {
  if (v === null || v === undefined) return '<span class="neu">—</span>';
  const cls = v > 0 ? "up" : v < 0 ? "dn" : "neu";
  const arrow = v > 0 ? "▲" : v < 0 ? "▼" : "";
  const sign = v > 0 ? "+" : "";
  const str = isPrice
    ? sign + v.toFixed(2)
    : sign + fmtOI(v);
  return `<span class="${cls}">${arrow} ${str}</span>`;
}

function pcrSentiment(p) {
  const v = parseFloat(p);
  if (isNaN(v)) return "—";
  if (v >= 1.3) return "Bullish";
  if (v <= 0.7) return "Bearish";
  return "Neutral";
}

function pcrClass(p) {
  const v = parseFloat(p);
  if (isNaN(v)) return "pcr-neu";
  if (v >= 1.2) return "pcr-bull";
  if (v <= 0.8) return "pcr-bear";
  return "pcr-neu";
}

// ─── Status ───────────────────────────────────────────────────────────────────

function setStatus(mode) {
  const pill = document.getElementById("status-pill");
  const dot = document.getElementById("status-dot");
  const txt = document.getElementById("status-txt");
  if (mode === "live") {
    pill.className = "pill live";
    dot.className = "dot g";
    txt.textContent = "Live";
  } else if (mode === "demo") {
    pill.className = "pill demo";
    dot.className = "dot y";
    txt.textContent = "Demo";
  } else {
    pill.className = "pill off";
    dot.className = "dot r";
    txt.textContent = "Offline";
  }
}

// ─── Countdown timer ─────────────────────────────────────────────────────────

function startCountdown() {
  clearInterval(countdownTimer);
  countdownSecs = 900;
  countdownTimer = setInterval(() => {
    countdownSecs = Math.max(0, countdownSecs - 1);
    const pct = (countdownSecs / 900) * 100;
    document.getElementById("timer-fill").style.width = pct + "%";
    const m = Math.floor(countdownSecs / 60);
    const s = (countdownSecs % 60).toString().padStart(2, "0");
    document.getElementById("next-lbl").textContent = `Next refresh in ${m}:${s}`;
    if (countdownSecs === 0) countdownSecs = 900;
  }, 1000);
}

// ─── Render: Table ────────────────────────────────────────────────────────────

function renderTable() {
  const cur = nowSlot();
  const body = document.getElementById("chain-body");

  if (!rows.length) {
    body.innerHTML = `<tr><td colspan="8" class="empty-cell">No data yet.</td></tr>`;
    return;
  }

  body.innerHTML = rows.map((r, i) => {
    const isCur = isLive && i === cur;
    return `<tr class="${isCur ? "cur" : ""}">
      <td class="left">${r.time}${isCur ? ' <span style="color:#16a34a;font-size:10px">●</span>' : ""}</td>
      <td>${r.fut ? r.fut.toFixed(2) : "—"}</td>
      <td>${r.oi ? fmtOI(r.oi) : "—"}</td>
      <td>${mvCell(r.pm, true)}</td>
      <td>${mvCell(r.om, false)}</td>
      <td class="${pcrClass(r.pcr)}">${r.pcr || "—"}</td>
      <td>${r.ceIV ? r.ceIV.toFixed(1) + "%" : "—"}</td>
      <td>${r.peIV ? r.peIV.toFixed(1) + "%" : "—"}</td>
    </tr>`;
  }).join("");
}

// ─── Render: Stats ────────────────────────────────────────────────────────────

function updateStats() {
  if (!rows.length) return;

  const last = rows[rows.length - 1];
  const first = rows[0];
  const prices = rows.filter(r => r.fut).map(r => r.fut);

  document.getElementById("sv-fut").textContent = last.fut ? last.fut.toFixed(2) : "—";
  document.getElementById("sv-atm").textContent = last.atm || "—";

  const pcrEl = document.getElementById("sv-pcr");
  pcrEl.textContent = last.pcr || "—";
  pcrEl.className = "sc-v " + (parseFloat(last.pcr) >= 1.2 ? "up" : parseFloat(last.pcr) <= 0.8 ? "dn" : "");
  document.getElementById("sv-pcr-lbl").textContent = pcrSentiment(last.pcr);

  document.getElementById("sv-ce-iv").textContent = last.ceIV ? last.ceIV.toFixed(1) + "%" : "—";
  document.getElementById("sv-pe-iv").textContent = last.peIV ? last.peIV.toFixed(1) + "%" : "—";

  if (prices.length) {
    document.getElementById("sv-high").textContent = Math.max(...prices).toFixed(2);
    document.getElementById("sv-low").textContent = Math.min(...prices).toFixed(2);
  }

  if (first.fut && last.fut) {
    const chg = last.fut - first.fut;
    const el = document.getElementById("sv-chg");
    el.textContent = (chg >= 0 ? "+" : "") + chg.toFixed(2);
    el.className = "sc-v " + (chg >= 0 ? "up" : "dn");
  }
}

// ─── Render: Charts ───────────────────────────────────────────────────────────

function renderCharts() {
  const labels = rows.map(r => r.time);
  const prices = rows.map(r => r.fut || null);
  const ois = rows.map(r => r.oi ? +(r.oi / 100000).toFixed(2) : null);
  const ceIVs = rows.map(r => r.ceIV || null);
  const peIVs = rows.map(r => r.peIV || null);

  // Price chart
  if (priceChart) priceChart.destroy();
  priceChart = new Chart(document.getElementById("price-chart"), {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Future Price",
          data: prices,
          borderColor: "#2563eb",
          borderWidth: 2,
          pointRadius: 3,
          pointBackgroundColor: "#2563eb",
          tension: 0.3,
          yAxisID: "y",
        },
        {
          label: "CE IV %",
          data: ceIVs,
          borderColor: "#16a34a",
          borderWidth: 1.5,
          borderDash: [5, 4],
          pointRadius: 2,
          tension: 0.3,
          yAxisID: "y2",
        },
        {
          label: "PE IV %",
          data: peIVs,
          borderColor: "#dc2626",
          borderWidth: 1.5,
          borderDash: [5, 4],
          pointRadius: 2,
          tension: 0.3,
          yAxisID: "y2",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { mode: "index", intersect: false },
      },
      scales: {
        x: {
          ticks: { font: { size: 11 }, maxRotation: 45, autoSkip: true },
          grid: { display: false },
        },
        y: {
          position: "left",
          ticks: { font: { size: 11 }, callback: v => v.toFixed(0) },
          grid: { color: "rgba(128,128,128,0.1)" },
        },
        y2: {
          position: "right",
          ticks: { font: { size: 11 }, callback: v => v.toFixed(0) + "%" },
          grid: { display: false },
        },
      },
    },
  });

  // OI chart
  if (oiChart) oiChart.destroy();
  oiChart = new Chart(document.getElementById("oi-chart"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "OI (L)",
          data: ois,
          backgroundColor: "rgba(37,99,235,0.45)",
          borderColor: "#2563eb",
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: v => fmtOI(v.raw * 100000) + " contracts" } },
      },
      scales: {
        x: {
          ticks: { font: { size: 11 }, maxRotation: 45, autoSkip: true },
          grid: { display: false },
        },
        y: {
          ticks: { font: { size: 11 }, callback: v => v.toFixed(1) + " L" },
          grid: { color: "rgba(128,128,128,0.1)" },
        },
      },
    },
  });
}

// ─── Demo Mode ────────────────────────────────────────────────────────────────

function startDemo() {
  isLive = false;
  setStatus("demo");
  document.getElementById("conn-card").style.display = "none";
  document.getElementById("sel-exp").innerHTML =
    `<option value="2025-06-26">26 Jun 2025</option><option value="2025-07-31">31 Jul 2025</option>`;

  rows = [];
  let price = 24450 + (Math.random() - 0.5) * 400;
  const atm = Math.round(price / 100) * 100;
  let oi = 9_000_000 + Math.floor(Math.random() * 2_000_000);
  const limit = nowSlot() + 1;

  for (let i = 0; i < limit; i++) {
    const prev = rows[i - 1] || null;
    price = +(price + (Math.random() - 0.47) * 70).toFixed(2);
    const oiDelta = Math.floor((Math.random() - 0.45) * 120_000);
    oi = Math.max(1_500_000, oi + oiDelta);
    const ceOI = oi * 0.45, peOI = oi * 0.55;
    const pcr = (peOI / ceOI).toFixed(2);
    rows.push({
      time: SLOTS[i],
      fut: price,
      oi,
      pm: prev ? +(price - prev.fut).toFixed(2) : null,
      om: prev ? oi - prev.oi : null,
      pcr,
      ceIV: +(14 + Math.random() * 7).toFixed(1),
      peIV: +(15 + Math.random() * 7).toFixed(1),
      atm,
    });
  }

  renderTable();
  updateStats();
  renderCharts();

  clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    const cur = nowSlot();
    if (cur >= SLOTS.length - 1) return;
    const prev = rows[rows.length - 1];
    if (!prev) return;
    const newPrice = +(prev.fut + (Math.random() - 0.47) * 60).toFixed(2);
    const oiDelta = Math.floor((Math.random() - 0.45) * 100_000);
    const newOI = Math.max(1_500_000, prev.oi + oiDelta);
    const ceOI = newOI * 0.45, peOI = newOI * 0.55;
    rows.push({
      time: SLOTS[cur],
      fut: newPrice,
      oi: newOI,
      pm: +(newPrice - prev.fut).toFixed(2),
      om: newOI - prev.oi,
      pcr: (peOI / ceOI).toFixed(2),
      ceIV: +(14 + Math.random() * 7).toFixed(1),
      peIV: +(15 + Math.random() * 7).toFixed(1),
      atm: Math.round(newPrice / 100) * 100,
    });
    renderTable();
    updateStats();
    renderCharts();
    countdownSecs = 900;
  }, REFRESH_INTERVAL_MS);

  startCountdown();
}

// ─── Live Mode ────────────────────────────────────────────────────────────────

async function connectLive() {
  apiKey = document.getElementById("inp-key").value.trim();
  token = document.getElementById("inp-tok").value.trim();
  if (!apiKey || !token) {
    alert("Please enter both your API Key and Access Token.");
    return;
  }
  isLive = true;
  setStatus("live");
  document.getElementById("conn-card").style.display = "none";

  await fetchExpiries();
  await fetchLive();

  clearInterval(refreshTimer);
  refreshTimer = setInterval(fetchLive, REFRESH_INTERVAL_MS);
  startCountdown();
}

async function fetchExpiries() {
  try {
    const idx = document.getElementById("sel-idx").value;
    // Fetch via proxy
    const resp = await fetch(`${PROXY_BASE}/instruments/NFO`, {
      headers: { "x-api-key": apiKey, "x-access-token": token },
    });
    const text = await resp.text();
    const lines = text.split("\n").filter(
      l => l.includes(idx + "FUT") || l.includes(idx + "CE") || l.includes(idx + "PE")
    );
    const expiries = [...new Set(lines.map(l => l.split(",")[5]).filter(Boolean))].sort();
    const sel = document.getElementById("sel-exp");
    if (expiries.length) {
      sel.innerHTML = expiries.map(e => `<option value="${e}">${e}</option>`).join("");
    }
  } catch (e) {
    console.warn("Could not fetch expiries:", e.message);
  }
}

async function fetchLive() {
  try {
    const idx = document.getElementById("sel-idx").value;

    // 1. Fetch futures price via proxy
    const futResp = await fetch(`${PROXY_BASE}/quote?i=NSE:${idx}`, {
      headers: { "x-api-key": apiKey, "x-access-token": token },
    });
    const futData = await futResp.json();
    const futPrice = futData?.data?.[`NSE:${idx}`]?.last_price;
    if (!futPrice) throw new Error("Could not get future price. Check API key / token.");

    const atm = Math.round(futPrice / 100) * 100;
    const exp = document.getElementById("sel-exp").value;

    // 2. Fetch ATM CE + PE quotes
    const ceInstr = `NFO:${idx}${exp}${atm}CE`;
    const peInstr = `NFO:${idx}${exp}${atm}PE`;

    const optResp = await fetch(
      `${PROXY_BASE}/quote?i=${encodeURIComponent(ceInstr)}&i=${encodeURIComponent(peInstr)}`,
      { headers: { "x-api-key": apiKey, "x-access-token": token } }
    );
    const optData = await optResp.json();
    const ce = optData?.data?.[ceInstr];
    const pe = optData?.data?.[peInstr];

    const ceOI = ce?.oi || 0;
    const peOI = pe?.oi || 0;
    const totalOI = ceOI + peOI;
    const pcr = ceOI > 0 ? (peOI / ceOI).toFixed(2) : "—";
    const ceIV = ce?.greeks?.iv ? +(ce.greeks.iv * 100).toFixed(1) : null;
    const peIV = pe?.greeks?.iv ? +(pe.greeks.iv * 100).toFixed(1) : null;

    const cur = nowSlot();
    const prev = rows[rows.length - 1] || null;

    const newRow = {
      time: SLOTS[cur],
      fut: futPrice,
      oi: totalOI,
      pm: prev ? +(futPrice - prev.fut).toFixed(2) : null,
      om: prev ? totalOI - prev.oi : null,
      pcr,
      ceIV,
      peIV,
      atm,
    };

    const existingIdx = rows.findIndex(r => r.time === SLOTS[cur]);
    if (existingIdx >= 0) rows[existingIdx] = newRow;
    else rows.push(newRow);

    renderTable();
    updateStats();
    renderCharts();
    countdownSecs = 900;

  } catch (err) {
    console.error("Kite fetch error:", err);
    alert("Error fetching from Kite:\n" + err.message + "\n\nFalling back to demo mode.");
    startDemo();
  }
}

// ─── Manual refresh ───────────────────────────────────────────────────────────

function manualRefresh() {
  if (isLive) {
    fetchLive();
  } else {
    const cur = nowSlot();
    const prev = rows[rows.length - 1];
    if (!prev) return startDemo();
    if (rows.find(r => r.time === SLOTS[cur])) return;
    const newPrice = +(prev.fut + (Math.random() - 0.47) * 60).toFixed(2);
    const oiDelta = Math.floor((Math.random() - 0.45) * 100_000);
    const newOI = Math.max(1_500_000, prev.oi + oiDelta);
    const ceOI = newOI * 0.45, peOI = newOI * 0.55;
    rows.push({
      time: SLOTS[cur],
      fut: newPrice,
      oi: newOI,
      pm: +(newPrice - prev.fut).toFixed(2),
      om: newOI - prev.oi,
      pcr: (peOI / ceOI).toFixed(2),
      ceIV: +(14 + Math.random() * 7).toFixed(1),
      peIV: +(15 + Math.random() * 7).toFixed(1),
      atm: Math.round(newPrice / 100) * 100,
    });
    renderTable();
    updateStats();
    renderCharts();
    countdownSecs = 900;
  }
}

function onIndexChange() {
  if (isLive) fetchLive();
}

// ─── Export CSV ───────────────────────────────────────────────────────────────

function exportCSV() {
  if (!rows.length) { alert("No data to export."); return; }
  const hdr = "Time,Future Price,OI (Contracts),Price Move,OI Move,PCR,CE IV%,PE IV%\n";
  const body = rows.map(r =>
    [r.time, r.fut || "", r.oi || "", r.pm ?? "", r.om ?? "", r.pcr || "", r.ceIV || "", r.peIV || ""].join(",")
  ).join("\n");
  const blob = new Blob([hdr + body], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `nifty_options_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

// ─── Daily Report ─────────────────────────────────────────────────────────────

function generateReport() {
  if (!rows.length) { alert("No data yet."); return; }

  const prices = rows.filter(r => r.fut).map(r => r.fut);
  const high = Math.max(...prices).toFixed(2);
  const low = Math.min(...prices).toFixed(2);
  const open = rows[0].fut?.toFixed(2) || "—";
  const close = rows[rows.length - 1].fut?.toFixed(2) || "—";
  const chg = rows[0].fut && rows[rows.length - 1].fut
    ? +(rows[rows.length - 1].fut - rows[0].fut).toFixed(2)
    : null;
  const chgPct = chg !== null ? ((chg / rows[0].fut) * 100).toFixed(2) : null;
  const avgPCR = (rows.reduce((s, r) => s + parseFloat(r.pcr || 0), 0) / rows.length).toFixed(2);
  const maxOI = Math.max(...rows.filter(r => r.oi).map(r => r.oi));
  const maxOIRow = rows.find(r => r.oi === maxOI);
  const bigMove = rows.reduce(
    (best, r) => (!r.pm ? best : Math.abs(r.pm) > Math.abs(best?.pm || 0) ? r : best),
    null
  );
  const now = new Date();

  const reportLines = [
    ["Date", now.toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" })],
    ["Index", document.getElementById("sel-idx").value],
    ["Open", open],
    ["Close / last", close],
    ["Day high", high],
    ["Day low", low],
    ["Net change", chg !== null ? `${chg >= 0 ? "+" : ""}${chg} (${chg >= 0 ? "+" : ""}${chgPct}%)` : "—"],
    ["Avg PCR", `${avgPCR} — ${pcrSentiment(avgPCR)}`],
    ["Peak OI slot", maxOIRow ? `${maxOIRow.time}  (${fmtOI(maxOI)})` : "—"],
    ["Biggest 15m move", bigMove ? `${bigMove.pm >= 0 ? "▲ +" : "▼ "}${bigMove.pm} at ${bigMove.time}` : "—"],
    ["Snapshots captured", `${rows.length} / ${SLOTS.length}`],
    ["Report generated", now.toLocaleTimeString("en-IN")],
  ];

  const rc = document.getElementById("report-card");
  const rs = document.getElementById("report-section");
  rs.style.display = "block";
  rc.style.display = "block";
  rc.innerHTML = `
    <div class="report-header">
      <span><i class="ti ti-file-text"></i> Daily Trading Report</span>
      <span class="report-sub">${now.toLocaleDateString("en-IN")}</span>
    </div>
    ${reportLines.map(([k, v]) => `
      <div class="report-row">
        <span class="report-key">${k}</span>
        <span class="report-val">${v}</span>
      </div>
    `).join("")}
  `;
  rc.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

// ─── Clock ────────────────────────────────────────────────────────────────────

setInterval(() => {
  const now = new Date();
  document.getElementById("clock").textContent = now.toLocaleTimeString("en-IN", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  });
}, 1000);

// ─── Boot ─────────────────────────────────────────────────────────────────────

startDemo();
