/* RepoReview front end
   Talks to your Flask backend at API_BASE + "/api/review".
   If the backend isn't running yet, it shows demo data so you can design the page. */

const API_BASE = "";
const HISTORY_KEY = "reporeview_history";
const SESSION_KEY = "reporeview_session";
const RING_LENGTH = 351.86; // 2 * PI * 56

const $ = (id) => document.getElementById(id);
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const screens = { home: $("screen-home"), report: $("screen-report"), history: $("screen-history") };

let pendingRepo = null;

/* ---------- Auth Session (30-Day Support) ---------- */
function getSession() {
  const raw = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    if (Date.now() > data.expiresAt) {
      clearSession();
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

function saveSession(user, token, remember) {
  const days = remember ? 30 : 1;
  const payload = JSON.stringify({
    name: user.name,
    email: user.email,
    is_admin: !!user.is_admin,
    token,
    expiresAt: Date.now() + days * 24 * 60 * 60 * 1000,
  });
  clearSession();
  if (remember) localStorage.setItem(SESSION_KEY, payload);
  else sessionStorage.setItem(SESSION_KEY, payload);
  updateAuthUI();
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(SESSION_KEY);
  updateAuthUI();
}

function updateAuthUI() {
  const session = getSession();
  const btn = $("nav-auth-btn");
  if (!btn) return;
  btn.textContent = session ? `${session.name} (Log out)` : "Log in";
  const adminLink = $("nav-admin");
  if (adminLink) adminLink.style.display = session && session.is_admin ? "" : "none";
}

/* ---------- Navigation ---------- */
let current = null;
function showScreen(name) {
  if (name === current) return;
  current = name;
  Object.entries(screens).forEach(([key, el]) => { el.hidden = key !== name; });
  document.querySelectorAll("[data-nav]").forEach((a) => {
    a.classList.toggle("active", a.dataset.nav === name);
  });
  if (name === "history") renderHistory();
  if (name === "report") animateReport();
  window.scrollTo(0, 0);
}

function route() {
  const name = location.hash.replace("#", "") || "home";
  showScreen(name === "report" && !state.last ? "home" : (screens[name] ? name : "home"));
}

const state = { last: null };

/* ---------- Splash ---------- */
const splash = $("splash");
let splashTimers = [];

[..."RepoReview"].forEach((letter, i) => {
  const span = document.createElement("span");
  span.textContent = letter;
  span.style.setProperty("--i", i);
  if (i >= 4) span.className = "accent";
  span.setAttribute("aria-hidden", "true");
  splash.querySelector(".splash-name").append(span);
});

function playSplash(onCovered) {
  splashTimers.forEach(clearTimeout);
  splashTimers = [];
  const later = (fn, ms) => splashTimers.push(setTimeout(fn, ms));
  const text = "git review --ready";

  splash.hidden = true;
  splash.classList.remove("leaving");
  void splash.offsetWidth;
  splash.hidden = false;
  document.body.classList.add("splashing");
  $("splash-type").textContent = calm ? text : "";
  if (onCovered) onCovered();

  let done = false;
  const leave = () => {
    if (done) return;
    done = true;
    splashTimers.forEach(clearTimeout);
    splash.classList.add("leaving");
    document.body.classList.remove("splashing");
    restartEntrance();
    later(() => { splash.hidden = true; }, calm ? 200 : 800);
  };
  $("splash-skip").onclick = leave;
  splash.onclick = leave;

  if (!calm) [...text].forEach((_, i) => later(() => { $("splash-type").textContent = text.slice(0, i + 1); }, 1500 + i * 55));
  later(leave, calm ? 900 : 3200);
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !splash.hidden) splash.click();
});

/* ---------- Effects ---------- */
function restartEntrance() {
  const el = Object.values(screens).find((s) => !s.hidden);
  if (!el) return;
  el.classList.remove("screen");
  void el.offsetWidth;
  el.classList.add("screen");
}

function countUp(el, to, ms = 1100) {
  cancelAnimationFrame(el.frame);
  if (calm) { el.textContent = to; return; }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / ms));
    el.textContent = Math.round(to * (1 - Math.pow(1 - t, 3)));
    if (t < 1) el.frame = requestAnimationFrame(step);
  };
  el.textContent = 0;
  el.frame = requestAnimationFrame(step);
}

if ("IntersectionObserver" in window) {
  const seen = new IntersectionObserver((items) => items.forEach((item) => {
    if (item.isIntersecting) { item.target.classList.add("in"); seen.unobserve(item.target); }
  }), { threshold: 0.15 });
  document.querySelectorAll(".reveal").forEach((el) => seen.observe(el));
} else {
  document.querySelectorAll(".reveal").forEach((el) => el.classList.add("in"));
}

document.addEventListener("pointermove", (e) => {
  const card = e.target.closest(".spot");
  if (!card) return;
  const box = card.getBoundingClientRect();
  card.style.setProperty("--x", `${e.clientX - box.left}px`);
  card.style.setProperty("--y", `${e.clientY - box.top}px`);
});

document.addEventListener("pointerdown", (e) => {
  const btn = e.target.closest(".btn");
  if (!btn || calm) return;
  const box = btn.getBoundingClientRect();
  const dot = document.createElement("span");
  dot.className = "ripple";
  dot.style.left = `${e.clientX - box.left}px`;
  dot.style.top = `${e.clientY - box.top}px`;
  btn.append(dot);
  setTimeout(() => dot.remove(), 600);
});

(function background() {
  const canvas = $("bg");
  const ctx = canvas.getContext("2d");
  let w, h, dots;
  function resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * ratio; canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    dots = Array.from({ length: Math.min(60, Math.round(w / 22)) }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      dx: (Math.random() - 0.5) * 0.3, dy: (Math.random() - 0.5) * 0.3,
    }));
    draw();
  }
  function draw() {
    ctx.clearRect(0, 0, w, h);
    dots.forEach((a, i) => {
      ctx.fillStyle = "rgba(167,139,250,.55)";
      ctx.beginPath(); ctx.arc(a.x, a.y, 1.8, 0, Math.PI * 2); ctx.fill();
      for (let j = i + 1; j < dots.length; j++) {
        const b = dots[j];
        const far = Math.hypot(a.x - b.x, a.y - b.y);
        if (far < 120) {
          ctx.strokeStyle = `rgba(124,58,237,${(1 - far / 120) * 0.25})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    });
  }
  function tick() {
    dots.forEach((d) => {
      d.x += d.dx; d.y += d.dy;
      if (d.x < 0 || d.x > w) d.dx *= -1;
      if (d.y < 0 || d.y > h) d.dy *= -1;
    });
    draw();
    requestAnimationFrame(tick);
  }
  window.addEventListener("resize", resize);
  resize();
  if (!calm) tick();
})();

/* ---------- Parse the link ---------- */
function parseRepo(input) {
  const cleaned = input.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "");
  const match = cleaned.match(/^github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i);
  return match ? { owner: match[1], name: match[2] } : null;
}

/* ---------- Get a review ---------- */
async function fetchReview(repo) {
  const session = getSession();
  const headers = { "Content-Type": "application/json" };
  if (session?.token) headers["Authorization"] = `Bearer ${session.token}`;

  try {
    const res = await fetch(`${API_BASE}/api/review`, {
      method: "POST",
      headers,
      body: JSON.stringify({ owner: repo.owner, name: repo.name }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || `Server returned ${res.status}`);
    }
    return { data: await res.json(), demo: false };
  } catch (err) {
    if (err instanceof TypeError) {
      return { data: demoReview(repo), demo: true };
    }
    throw err;
  }
}

function demoReview(repo) {
  return {
    repo: `${repo.owner}/${repo.name}`,
    score: 55,
    checks: [
      { name: "README explains what the project does", status: "pass", points: 25, max: 25, note: "Clear title and description." },
      { name: "Setup steps are given", status: "fail", points: 0, max: 20, note: "No installation commands found." },
      { name: "Screenshots or live link", status: "fail", points: 0, max: 20, note: "Add a screenshot or your Render link." },
      { name: "Clean files", status: "pass", points: 20, max: 20, note: ".gitignore found, no .env uploaded." },
      { name: "Description and recent commits", status: "warn", points: 10, max: 15, note: "Repo description is short." },
    ],
    fix_first: "Add installation commands to your README, such as pip install -r requirements.txt.",
    ai_suggestions: "",
  };
}

/* ---------- Render the report ---------- */
const MARKS = { pass: "✓", warn: "!", fail: "✕" };
const STATUS_LABEL = { pass: "Passed", warn: "Needs work", fail: "Missing" };

function scoreColor(score) {
  if (score >= 75) return "var(--pass)";
  if (score >= 50) return "var(--warn)";
  return "var(--fail)";
}

function renderReport(data, demo, previous) {
  $("report-title").textContent = data.repo.replace("/", " / ");
  $("demo-note").hidden = !demo;

  $("ring-fg").style.stroke = scoreColor(data.score);
  $("score-num").textContent = data.score;
  $("score-ring").setAttribute("aria-label", `Score ${data.score} out of 100`);

  const change = $("score-change");
  if (previous != null && previous !== data.score) {
    const diff = data.score - previous;
    change.textContent = `${diff > 0 ? "+" : ""}${diff} since last review`;
    change.style.color = diff > 0 ? "var(--pass)" : "var(--fail)";
    change.hidden = false;
  } else {
    change.hidden = true;
  }

  const list = $("check-list");
  list.innerHTML = "";
  data.checks.forEach((c) => {
    const li = document.createElement("li");
    li.style.setProperty("--i", list.children.length);

    const mark = document.createElement("span");
    mark.className = `mark ${c.status}`;
    mark.textContent = MARKS[c.status] || "?";
    mark.setAttribute("role", "img");
    mark.setAttribute("aria-label", STATUS_LABEL[c.status] || "");

    const body = document.createElement("div");
    body.className = "check-body";
    const name = document.createElement("div");
    name.className = "check-name";
    name.textContent = c.name;
    const note = document.createElement("div");
    note.className = "check-note";
    note.textContent = c.note || "";
    body.append(name, note);

    const pts = document.createElement("span");
    pts.className = "check-pts";
    pts.textContent = `${c.points}/${c.max}`;

    li.append(mark, body, pts);
    list.append(li);
  });

  $("fix-first").textContent = data.fix_first || "Nothing urgent. Nice work.";

  const hasAi = Boolean(data.ai_suggestions);
  $("ai-card").hidden = !hasAi;
  $("ai-text").textContent = hasAi ? data.ai_suggestions : "";
}

function animateReport() {
  if (!state.last) return;
  const { score } = state.last.data;
  const ring = $("ring-fg");
  ring.style.transition = "none";
  ring.style.strokeDashoffset = RING_LENGTH;
  void ring.getBoundingClientRect();
  ring.style.transition = "";
  ring.style.strokeDashoffset = RING_LENGTH * (1 - score / 100);
  countUp($("score-num"), score);
  if (score >= 75) confetti();
}

function confetti() {
  if (calm) return;
  const colors = ["#7C3AED", "#3FB950", "#D29922", "#58A6FF", "#E6EDF3"];
  for (let i = 0; i < 70; i++) {
    const bit = document.createElement("i");
    bit.className = "confetti";
    bit.style.left = `${Math.random() * 100}vw`;
    bit.style.background = colors[i % colors.length];
    bit.style.animationDelay = `${Math.random() * 0.6}s`;
    bit.style.setProperty("--drift", `${(Math.random() - 0.5) * 200}px`);
    document.body.append(bit);
    setTimeout(() => bit.remove(), 3600);
  }
}

/* ---------- History ---------- */
function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
  catch { return []; }
}

function saveHistory(entries) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(entries)); }
  catch { /* storage unavailable: ignore */ }
}

function addToHistory(repo, score) {
  const entries = loadHistory();
  entries.push({ repo, score, date: new Date().toISOString() });
  saveHistory(entries);
}

function lastScoreFor(repo) {
  const matches = loadHistory().filter((e) => e.repo === repo);
  return matches.length ? matches[matches.length - 1].score : null;
}

function make(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text != null) el.textContent = text;
  return el;
}

function sparkline(scores) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 120 36");
  svg.setAttribute("class", "spark");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Scores over time: ${scores.join(", ")}`);
  const line = document.createElementNS(NS, "polyline");
  line.setAttribute("points", scores.map((v, i) =>
    `${4 + (i * 112) / (scores.length - 1)},${32 - (v / 100) * 28}`).join(" "));
  line.setAttribute("pathLength", "1");
  svg.append(line);
  return svg;
}

function renderHistory() {
  const entries = loadHistory();
  const container = $("history-list");
  container.innerHTML = "";
  $("history-empty").hidden = entries.length > 0;
  $("clear-history").hidden = entries.length === 0;
  $("history-stats").hidden = entries.length === 0;
  resetClear();

  const groups = {};
  entries.forEach((e) => { (groups[e.repo] = groups[e.repo] || []).push(e); });

  if (entries.length) {
    countUp($("stat-reviews"), entries.length);
    countUp($("stat-repos"), Object.keys(groups).length);
    countUp($("stat-best"), Math.max(...entries.map((e) => e.score)));
  }

  Object.entries(groups).forEach(([repo, items], n) => {
    const group = make("div", "history-group card");
    group.style.setProperty("--i", n);

    const head = make("div", "history-head");
    head.append(make("h3", "", repo));
    if (items.length > 1) head.append(sparkline(items.map((e) => e.score)));
    const again = make("button", "btn btn-ghost btn-small", "Review again");
    again.type = "button";
    again.addEventListener("click", () => {
      playSplash(() => {
        $("repo-url").value = `github.com/${repo}`;
        $("form-error").hidden = true;
        location.hash = "home";
        showScreen("home");
      });
    });
    head.append(again);
    group.append(head);

    items.slice().reverse().forEach((item, i, arr) => {
      const older = arr[i + 1];
      const row = make("div", "history-row");
      row.style.setProperty("--i", i);

      const bar = make("span", "meter");
      const fill = make("i");
      fill.style.width = `${item.score}%`;
      fill.style.background = scoreColor(item.score);
      bar.append(fill);

      const delta = make("span", "delta");
      if (older) {
        const diff = item.score - older.score;
        delta.classList.add(diff > 0 ? "up" : diff < 0 ? "down" : "same");
        delta.textContent = diff > 0 ? `▲ +${diff}` : diff < 0 ? `▼ ${diff}` : "no change";
      }

      row.append(
        make("span", "history-score", `${item.score}/100`),
        bar,
        make("span", "history-date", new Date(item.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })),
        delta
      );
      group.append(row);
    });
    container.append(group);
  });
}

/* ---------- Review & Splash Events ---------- */
$("review-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = $("form-error");
  error.hidden = true;

  const repo = parseRepo($("repo-url").value);
  if (!repo) {
    error.textContent = "Enter a link like github.com/username/project";
    error.hidden = false;
    return;
  }

  if (!getSession()) {
    pendingRepo = repo;
    $("auth-error").hidden = true;
    $("auth-step-1").hidden = false;
    $("auth-step-2").hidden = true;
    $("auth-modal").hidden = false;
    return;
  }

  $("loading").hidden = false;
  $("review-btn").disabled = true;
  const stages = ["Reading README", "Looking for setup steps", "Checking files and commits", "Adding up your score"];
  let stage = 0;
  $("loading-step").textContent = stages[0];
  const ticker = setInterval(() => {
    stage = Math.min(stage + 1, stages.length - 1);
    $("loading-step").textContent = stages[stage];
  }, 450);

  try {
    const [{ data, demo }] = await Promise.all([fetchReview(repo), wait(calm ? 0 : 1800)]);
    const previous = lastScoreFor(data.repo);
    addToHistory(data.repo, data.score);
    state.last = { repo, data, demo };
    renderReport(data, demo, previous);
    current = null;
    location.hash = "report";
    showScreen("report");
  } catch (err) {
    error.textContent = err.message || "Couldn't review that repository. Try again.";
    error.hidden = false;
  } finally {
    clearInterval(ticker);
    $("loading").hidden = true;
    $("review-btn").disabled = false;
  }
});

$("review-again").addEventListener("click", () => {
  playSplash(() => {
    if (state.last) $("repo-url").value = `github.com/${state.last.repo.owner}/${state.last.repo.name}`;
    $("form-error").hidden = true;
    location.hash = "home";
    showScreen("home");
  });
});

$("review-another").addEventListener("click", () => {
  playSplash(() => {
    $("repo-url").value = "";
    $("form-error").hidden = true;
    location.hash = "home";
    showScreen("home");
  });
});

let armed = null;
function resetClear() {
  clearTimeout(armed);
  armed = null;
  $("clear-history").textContent = "Clear history";
  $("clear-history").classList.remove("danger");
}
$("clear-history").addEventListener("click", () => {
  if (!armed) {
    $("clear-history").textContent = "Click again to clear";
    $("clear-history").classList.add("danger");
    armed = setTimeout(resetClear, 3000);
    return;
  }
  saveHistory([]);
  renderHistory();
});

/* ---------- Auth Modal Events ---------- */
$("nav-auth-btn").addEventListener("click", () => {
  if (getSession()) {
    clearSession();
    return;
  }
  pendingRepo = null;
  $("auth-error").hidden = true;
  $("auth-step-1").hidden = false;
  $("auth-step-2").hidden = true;
  $("auth-modal").hidden = false;
});

$("auth-close").addEventListener("click", () => {
  $("auth-modal").hidden = true;
});

$("auth-back").addEventListener("click", () => {
  $("auth-step-2").hidden = true;
  $("auth-step-1").hidden = false;
  $("auth-error").hidden = true;
});

$("auth-step-1").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = $("auth-error");
  error.hidden = true;
  const name = $("auth-name").value.trim();
  const email = $("auth-email").value.trim();
  const btn = $("send-otp-btn");
  btn.disabled = true;
  btn.textContent = "Sending...";

  try {
    const res = await fetch(`${API_BASE}/api/auth/send-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to send OTP");

    $("auth-email-display").textContent = email;
    $("auth-step-1").hidden = true;
    $("auth-step-2").hidden = false;
    $("auth-otp").focus();
  } catch (err) {
    if (err instanceof TypeError) {
      $("auth-email-display").textContent = `${email} (Demo OTP: 123456)`;
      $("auth-step-1").hidden = true;
      $("auth-step-2").hidden = false;
    } else {
      error.textContent = err.message;
      error.hidden = false;
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "Send OTP";
  }
});

$("auth-step-2").addEventListener("submit", async (e) => {
  e.preventDefault();
  const error = $("auth-error");
  error.hidden = true;
  const name = $("auth-name").value.trim();
  const email = $("auth-email").value.trim();
  const otp = $("auth-otp").value.trim();
  const remember = $("auth-remember").checked;
  const btn = $("verify-otp-btn");
  btn.disabled = true;

  try {
    const res = await fetch(`${API_BASE}/api/auth/verify-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, otp, remember }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Invalid OTP");

    saveSession(data.user, data.token, remember);
    $("auth-modal").hidden = true;
    if (pendingRepo) {
      pendingRepo = null;
      $("review-form").requestSubmit();
    }
  } catch (err) {
    if (err instanceof TypeError && otp === "123456") {
      saveSession({ name, email }, "demo-token", remember);
      $("auth-modal").hidden = true;
      if (pendingRepo) {
        pendingRepo = null;
        $("review-form").requestSubmit();
      }
    } else {
      error.textContent = err.message;
      error.hidden = false;
    }
  } finally {
    btn.disabled = false;
  }
});

updateAuthUI();
window.addEventListener("hashchange", route);
route();
playSplash();