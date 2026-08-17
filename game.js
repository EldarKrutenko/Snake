/**
 * Slither — соло + локальный дуэль 1v1
 */

const COLS = 22;
const ROWS = 22;
const STORAGE_BEST = "slither.best";
const STORAGE_MUTE = "slither.mute";
const STORAGE_SPEED = "slither.speed";
const STORAGE_PLAYERS = "slither.players";

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

const PALETTES = [
  {
    name: "P1",
    glow: "rgba(13, 148, 136, 0.18)",
    stops: ["#84cc16", "#14b8a6", "#0d9488"],
    flash: "rgba(132, 204, 22, 0.14)",
    burst: "#65a30d",
  },
  {
    name: "P2",
    glow: "rgba(225, 29, 72, 0.16)",
    stops: ["#fb923c", "#f43f5e", "#e11d48"],
    flash: "rgba(244, 63, 94, 0.12)",
    burst: "#e11d48",
  },
];

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const stage = document.getElementById("stage");
const overlay = document.getElementById("overlay");
const overlayKicker = document.getElementById("overlayKicker");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const modeSwitch = document.getElementById("modeSwitch");
const statsSolo = document.getElementById("statsSolo");
const statsVersus = document.getElementById("statsVersus");
const controlsSolo = document.getElementById("controlsSolo");
const controlsDuo = document.getElementById("controlsDuo");
const hintMove = document.getElementById("hintMove");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const lengthEl = document.getElementById("length");
const scoreP1El = document.getElementById("scoreP1");
const scoreP2El = document.getElementById("scoreP2");
const foodLeftEl = document.getElementById("foodLeft");
const btnStart = document.getElementById("btnStart");
const btnMute = document.getElementById("btnMute");

const state = {
  mode: "menu", // menu | playing | paused | over
  playerCount: Number(localStorage.getItem(STORAGE_PLAYERS) || 1) === 2 ? 2 : 1,
  players: [],
  food: { x: 11, y: 11 },
  best: Number(localStorage.getItem(STORAGE_BEST) || 0),
  stepMs: Number(localStorage.getItem(STORAGE_SPEED) || 100),
  acc: 0,
  lastTs: 0,
  progress: 1,
  particles: [],
  flash: 0,
  flashColor: PALETTES[0].flash,
  shake: 0,
  muted: localStorage.getItem(STORAGE_MUTE) === "1",
  cell: 30,
  dpr: 1,
  winnerText: "",
};

let audioCtx = null;

bestEl.textContent = String(state.best);
btnMute.setAttribute("aria-pressed", state.muted ? "false" : "true");
btnMute.textContent = state.muted ? "Звук выкл" : "Звук";

function isVersus() {
  return state.playerCount === 2;
}

function createPlayer(index, body, dir) {
  return {
    id: index,
    alive: true,
    body: cloneSnake(body),
    prev: cloneSnake(body),
    dir,
    nextDir: dir,
    score: 0,
    palette: PALETTES[index],
  };
}

function syncModeUI() {
  modeSwitch.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("is-active", Number(chip.dataset.players) === state.playerCount);
  });

  const versus = isVersus();
  statsSolo.classList.toggle("is-hidden", versus);
  statsVersus.classList.toggle("is-hidden", !versus);
  controlsSolo.classList.toggle("is-hidden", versus);
  controlsDuo.classList.toggle("is-hidden", !versus);
  hintMove.innerHTML = versus
    ? "<kbd>WASD</kbd> P1 · <kbd>←↑→↓</kbd> P2"
    : "<kbd>WASD</kbd> / <kbd>←↑→↓</kbd> движение";

  if (state.mode === "menu") {
    overlayText.textContent = versus
      ? "Два игрока на одном поле. P1 — WASD (лайм), P2 — стрелки (коралл). Столкновение с соперником — поражение."
      : "Собирай цитрус, расти и не врезайся. Стрелки или WASD — на десктопе, свайпы — на телефоне.";
  }
}

modeSwitch.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    if (state.mode === "playing") return;
    state.playerCount = Number(chip.dataset.players) === 2 ? 2 : 1;
    localStorage.setItem(STORAGE_PLAYERS, String(state.playerCount));
    syncModeUI();
  });
});

document.querySelectorAll(".difficulty .chip").forEach((chip) => {
  const speed = Number(chip.dataset.speed);
  chip.classList.toggle("is-active", speed === state.stepMs);
  chip.addEventListener("click", () => {
    state.stepMs = speed;
    localStorage.setItem(STORAGE_SPEED, String(speed));
    document.querySelectorAll(".difficulty .chip").forEach((c) => c.classList.remove("is-active"));
    chip.classList.add("is-active");
  });
});

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") audioCtx.resume();
}

function tone(freq, dur = 0.08, type = "sine", gain = 0.04) {
  if (state.muted || !audioCtx) return;
  const t0 = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(audioCtx.destination);
  osc.start(t0);
  osc.stop(t0 + dur);
}

function resize() {
  const rect = stage.getBoundingClientRect();
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  const size = Math.floor(rect.width * state.dpr);
  canvas.width = size;
  canvas.height = size;
  state.cell = size / COLS;
}

function cloneSnake(snake) {
  return snake.map((s) => ({ x: s.x, y: s.y }));
}

function resetMatch() {
  const cy = Math.floor(ROWS / 2);

  if (isVersus()) {
    state.players = [
      createPlayer(0, [
        { x: 4, y: cy },
        { x: 3, y: cy },
        { x: 2, y: cy },
      ], "right"),
      createPlayer(1, [
        { x: COLS - 5, y: cy },
        { x: COLS - 4, y: cy },
        { x: COLS - 3, y: cy },
      ], "left"),
    ];
  } else {
    const cx = Math.floor(COLS / 2);
    state.players = [
      createPlayer(0, [
        { x: cx - 1, y: cy },
        { x: cx - 2, y: cy },
        { x: cx - 3, y: cy },
      ], "right"),
    ];
  }

  state.acc = 0;
  state.progress = 1;
  state.particles = [];
  state.flash = 0;
  state.shake = 0;
  state.winnerText = "";
  spawnFood();
  syncHud();
}

function syncHud() {
  if (isVersus()) {
    const [p1, p2] = state.players;
    scoreP1El.textContent = String(p1?.score ?? 0);
    scoreP2El.textContent = String(p2?.score ?? 0);
    foodLeftEl.textContent = "★";
  } else {
    const p = state.players[0];
    scoreEl.textContent = String(p?.score ?? 0);
    lengthEl.textContent = String(p?.body.length ?? 3);
    bestEl.textContent = String(state.best);
  }
}

function popStat(el, versusP2 = false) {
  el.classList.remove("pop", "pop-p2");
  void el.offsetWidth;
  el.classList.add(versusP2 ? "pop-p2" : "pop");
}

function cellBlocked(x, y, ignoreTails = true) {
  for (const player of state.players) {
    if (!player.alive) continue;
    const limit = ignoreTails ? player.body.length - 1 : player.body.length;
    for (let i = 0; i < limit; i++) {
      if (player.body[i].x === x && player.body[i].y === y) return true;
    }
  }
  return false;
}

function spawnFood() {
  const free = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (!cellBlocked(x, y, false)) free.push({ x, y });
    }
  }
  state.food = free[Math.floor(Math.random() * free.length)] || { x: 0, y: 0 };
}

function queueDir(playerIndex, name) {
  const player = state.players[playerIndex];
  if (!player || !player.alive || !DIRS[name]) return;
  if (OPPOSITE[name] === player.dir) return;
  player.nextDir = name;
}

function startGame() {
  ensureAudio();
  resetMatch();
  state.mode = "playing";
  state.lastTs = performance.now();
  hideOverlay();
  modeSwitch.classList.add("is-hidden");
  tone(520, 0.07, "triangle", 0.035);
}

function pauseGame() {
  if (state.mode !== "playing") return;
  state.mode = "paused";
  showOverlay({
    kicker: "пауза",
    title: "На паузе",
    text: "Продолжи с того же места. Space или кнопка ниже.",
    action: "Продолжить",
    showModes: false,
  });
}

function resumeGame() {
  if (state.mode !== "paused") return;
  state.mode = "playing";
  state.lastTs = performance.now();
  hideOverlay();
}

function endMatch(title, text, kicker = "конец партии") {
  state.mode = "over";
  state.shake = 1;
  state.progress = 1;
  state.winnerText = title;

  if (!isVersus()) {
    const p = state.players[0];
    if (p && p.score > state.best) {
      state.best = p.score;
      localStorage.setItem(STORAGE_BEST, String(state.best));
    }
  }

  syncHud();
  tone(120, 0.22, "sawtooth", 0.05);
  setTimeout(() => tone(90, 0.28, "triangle", 0.04), 90);
  showOverlay({
    kicker,
    title,
    text,
    action: "Ещё раз",
    showModes: true,
  });
}

function showOverlay({ kicker, title, text, action, showModes = true }) {
  overlayKicker.textContent = kicker;
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  btnStart.textContent = action;
  modeSwitch.classList.toggle("is-hidden", !showModes);
  overlay.classList.add("is-visible");
}

function hideOverlay() {
  overlay.classList.remove("is-visible");
}

function stepLogic() {
  for (const player of state.players) {
    if (!player.alive) continue;
    player.prev = cloneSnake(player.body);
    player.dir = player.nextDir;
  }

  const intents = state.players.map((player) => {
    if (!player.alive) return null;
    const d = DIRS[player.dir];
    const head = player.body[0];
    return { x: head.x + d.x, y: head.y + d.y };
  });

  const deaths = new Set();

  // walls
  intents.forEach((next, i) => {
    if (!next) return;
    if (next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS) deaths.add(i);
  });

  // head-on
  if (
    isVersus() &&
    intents[0] &&
    intents[1] &&
    intents[0].x === intents[1].x &&
    intents[0].y === intents[1].y
  ) {
    deaths.add(0);
    deaths.add(1);
  }

  // swap heads (crossing)
  if (
    isVersus() &&
    intents[0] &&
    intents[1] &&
    intents[0].x === state.players[1].body[0].x &&
    intents[0].y === state.players[1].body[0].y &&
    intents[1].x === state.players[0].body[0].x &&
    intents[1].y === state.players[0].body[0].y
  ) {
    deaths.add(0);
    deaths.add(1);
  }

  // body collisions (ignore moving tails unless that player grows — checked after eat)
  intents.forEach((next, i) => {
    if (!next || deaths.has(i)) return;
    for (let j = 0; j < state.players.length; j++) {
      const other = state.players[j];
      if (!other.alive) continue;
      for (let s = 0; s < other.body.length; s++) {
        if (j === i && s === 0) continue;
        const isTail = s === other.body.length - 1;
        if (isTail) continue;
        if (other.body[s].x === next.x && other.body[s].y === next.y) {
          deaths.add(i);
          break;
        }
      }
    }
  });

  const grew = new Set();

  intents.forEach((next, i) => {
    if (!next || deaths.has(i)) return;
    if (next.x === state.food.x && next.y === state.food.y) grew.add(i);
  });

  // if someone grows, their old tail stays — re-check tail collisions
  intents.forEach((next, i) => {
    if (!next || deaths.has(i)) return;
    for (let j = 0; j < state.players.length; j++) {
      const other = state.players[j];
      if (!other.alive) continue;
      if (!grew.has(j)) continue;
      const tail = other.body[other.body.length - 1];
      if (tail.x === next.x && tail.y === next.y && !(j === i && other.body.length === 1)) {
        deaths.add(i);
      }
    }
  });

  // apply movement
  let foodEaten = false;
  intents.forEach((next, i) => {
    const player = state.players[i];
    if (!player.alive) return;
    if (deaths.has(i)) {
      player.alive = false;
      burst(player.body[0].x, player.body[0].y, player.palette.burst);
      return;
    }

    player.body.unshift(next);
    if (grew.has(i)) {
      foodEaten = true;
      player.score += 10 + Math.floor(player.body.length / 4);
      burst(next.x, next.y, player.palette.burst);
      state.flash = 1;
      state.flashColor = player.palette.flash;
      if (isVersus()) popStat(i === 0 ? scoreP1El : scoreP2El, i === 1);
      else {
        popStat(scoreEl);
        popStat(lengthEl);
      }
      tone(i === 0 ? 660 : 520, 0.06, "sine", 0.045);
      setTimeout(() => tone(i === 0 ? 880 : 700, 0.05, "triangle", 0.03), 40);

      if (!isVersus() && player.score > state.best) {
        state.best = player.score;
        localStorage.setItem(STORAGE_BEST, String(state.best));
        bestEl.textContent = String(state.best);
        popStat(bestEl);
      }
    } else {
      player.body.pop();
    }
  });

  if (foodEaten) spawnFood();
  syncHud();

  const alive = state.players.filter((p) => p.alive);

  if (!isVersus()) {
    if (alive.length === 0) {
      const p = state.players[0];
      endMatch(
        "Game Over",
        `Счёт ${p.score} · длина ${p.body.length}. Ещё раунд?`,
        p.score >= state.best && p.score > 0 ? "новый рекорд" : "конец партии"
      );
    }
    return;
  }

  if (alive.length === 1) {
    const winner = alive[0];
    const loser = state.players.find((p) => p !== winner);
    endMatch(
      `${winner.palette.name} победил`,
      `${winner.palette.name}: ${winner.score} · ${loser.palette.name}: ${loser.score}`,
      "дуэль"
    );
    tone(740, 0.12, "triangle", 0.05);
  } else if (alive.length === 0) {
    const [a, b] = state.players;
    if (a.score === b.score) {
      endMatch("Ничья", `Оба по ${a.score}. Столкновение лоб в лоб?`, "дуэль");
    } else {
      const winner = a.score > b.score ? a : b;
      endMatch(
        `${winner.palette.name} по очкам`,
        `P1 ${a.score} · P2 ${b.score}. Оба выбыли в один ход.`,
        "дуэль"
      );
    }
  }
}

function burst(gx, gy, color) {
  const cx = (gx + 0.5) * state.cell;
  const cy = (gy + 0.5) * state.cell;
  for (let i = 0; i < 18; i++) {
    const a = (Math.PI * 2 * i) / 18 + Math.random() * 0.4;
    const sp = 0.6 + Math.random() * 1.8;
    state.particles.push({
      x: cx,
      y: cy,
      vx: Math.cos(a) * sp * state.cell * 0.08,
      vy: Math.sin(a) * sp * state.cell * 0.08,
      life: 1,
      color,
      r: 1.5 + Math.random() * 2.5,
    });
  }
}

function update(dt) {
  if (state.mode === "playing") {
    state.acc += dt;
    while (state.acc >= state.stepMs && state.mode === "playing") {
      state.acc -= state.stepMs;
      stepLogic();
      state.progress = 0;
    }
    if (state.mode === "playing") {
      state.progress = Math.min(1, state.acc / state.stepMs);
    }
  }

  state.flash = Math.max(0, state.flash - dt * 0.004);
  state.shake = Math.max(0, state.shake - dt * 0.004);

  for (const p of state.particles) {
    p.x += p.vx;
    p.y += p.vy;
    p.vx *= 0.96;
    p.vy *= 0.96;
    p.life -= dt * 0.0018;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function smoothSnakePoints(player) {
  const t = state.mode === "playing" && player.alive ? easeOutCubic(state.progress) : 1;
  const curr = player.body;
  const prev = player.prev.length ? player.prev : curr;
  const pts = [];

  for (let i = 0; i < curr.length; i++) {
    const c = curr[i];
    const p = prev[Math.min(i, prev.length - 1)];
    pts.push({
      x: (lerp(p.x, c.x, t) + 0.5) * state.cell,
      y: (lerp(p.y, c.y, t) + 0.5) * state.cell,
    });
  }
  return pts;
}

function drawBoard() {
  const w = canvas.width;
  const h = canvas.height;
  const cell = state.cell;

  ctx.clearRect(0, 0, w, h);

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#f4f8f5");
  g.addColorStop(1, "#e4eee7");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const vg = ctx.createRadialGradient(w * 0.5, h * 0.45, cell * 2, w * 0.5, h * 0.5, w * 0.72);
  vg.addColorStop(0, "rgba(26,36,32,0)");
  vg.addColorStop(1, "rgba(26,36,32,0.06)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(26,36,32,0.08)";
  ctx.lineWidth = Math.max(1, state.dpr * 0.7);
  ctx.beginPath();
  for (let i = 1; i < COLS; i++) {
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, h);
    ctx.moveTo(0, i * cell);
    ctx.lineTo(w, i * cell);
  }
  ctx.stroke();
}

function drawFood(ts) {
  const pulse = 0.5 + Math.sin(ts / 220) * 0.5;
  const x = (state.food.x + 0.5) * state.cell;
  const y = (state.food.y + 0.5) * state.cell;
  const r = state.cell * (0.28 + pulse * 0.06);

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r * 1.8, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 122, 61, ${0.12 + pulse * 0.1})`;
  ctx.fill();

  const fg = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  fg.addColorStop(0, "#ffb087");
  fg.addColorStop(0.55, "#ff7a3d");
  fg.addColorStop(1, "#d14a14");
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = fg;
  ctx.fill();

  ctx.fillStyle = "#7ad9a0";
  ctx.beginPath();
  ctx.ellipse(x + r * 0.35, y - r * 0.85, r * 0.28, r * 0.45, 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSnake(player) {
  if (!player.body.length) return;
  const pts = smoothSnakePoints(player);
  if (!pts.length) return;

  const cell = state.cell;
  const pal = player.palette;
  const alpha = player.alive ? 1 : 0.35;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = pal.glow;
  ctx.lineWidth = cell * 0.78;
  ctx.stroke();

  const grad = ctx.createLinearGradient(
    pts[0].x,
    pts[0].y,
    pts[pts.length - 1].x,
    pts[pts.length - 1].y
  );
  grad.addColorStop(0, pal.stops[0]);
  grad.addColorStop(0.45, pal.stops[1]);
  grad.addColorStop(1, pal.stops[2]);
  ctx.strokeStyle = grad;
  ctx.lineWidth = cell * 0.62;
  ctx.stroke();

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const rr = cell * (i === 0 ? 0.34 : 0.26 - Math.min(0.08, i * 0.004));
    const hg = ctx.createRadialGradient(p.x - rr * 0.25, p.y - rr * 0.3, rr * 0.1, p.x, p.y, rr);
    hg.addColorStop(0, i === 0 ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.18)");
    hg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, 0, Math.PI * 2);
    ctx.fillStyle = hg;
    ctx.fill();
  }

  if (player.alive) {
    const head = pts[0];
    const d = DIRS[player.dir];
    const ox = -d.y * cell * 0.14;
    const oy = d.x * cell * 0.14;
    const fx = d.x * cell * 0.12;
    const fy = d.y * cell * 0.12;

    for (const side of [-1, 1]) {
      const ex = head.x + fx + ox * side;
      const ey = head.y + fy + oy * side;
      ctx.beginPath();
      ctx.arc(ex, ey, cell * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = "#1a2420";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + fx * 0.35, ey + fy * 0.35, cell * 0.035, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawParticles() {
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * state.dpr, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFlash() {
  if (state.flash <= 0) return;
  const p2 = state.flashColor.includes("244") || state.flashColor.includes("255, 107");
  ctx.fillStyle = p2
    ? `rgba(244, 63, 94, ${state.flash * 0.1})`
    : `rgba(132, 204, 22, ${state.flash * 0.12})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function render(ts) {
  ctx.save();
  if (state.shake > 0) {
    const mag = state.shake * 6 * state.dpr;
    ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
  }
  drawBoard();
  drawFood(ts);
  for (const player of state.players) drawSnake(player);
  drawParticles();
  drawFlash();
  ctx.restore();
}

function frame(ts) {
  const dt = Math.min(48, ts - (state.lastTs || ts));
  state.lastTs = ts;
  update(dt);
  render(ts);
  requestAnimationFrame(frame);
}

function bindPad(pad) {
  const press = (e) => {
    e.preventDefault();
    pad.classList.add("is-pressed");
    if (state.mode === "menu" || state.mode === "over") startGame();
    else if (state.mode === "paused") resumeGame();
    const player = Number(pad.dataset.player || 0);
    queueDir(player, pad.dataset.dir);
  };
  const release = () => pad.classList.remove("is-pressed");
  pad.addEventListener("pointerdown", press);
  pad.addEventListener("pointerup", release);
  pad.addEventListener("pointerleave", release);
  pad.addEventListener("pointercancel", release);
}

document.querySelectorAll(".pad").forEach(bindPad);

window.addEventListener("keydown", (e) => {
  const p1Keys = {
    w: "up",
    W: "up",
    s: "down",
    S: "down",
    a: "left",
    A: "left",
    d: "right",
    D: "right",
  };
  const p2Keys = {
    ArrowUp: "up",
    ArrowDown: "down",
    ArrowLeft: "left",
    ArrowRight: "right",
  };

  // Solo: both schemes control P1
  if (!isVersus()) {
    const dir = p1Keys[e.key] || p2Keys[e.key];
    if (dir) {
      e.preventDefault();
      if (state.mode === "menu" || state.mode === "over") startGame();
      else if (state.mode === "paused") resumeGame();
      queueDir(0, dir);
      return;
    }
  } else {
    if (p1Keys[e.key]) {
      e.preventDefault();
      if (state.mode === "menu" || state.mode === "over") startGame();
      else if (state.mode === "paused") resumeGame();
      queueDir(0, p1Keys[e.key]);
      return;
    }
    if (p2Keys[e.key]) {
      e.preventDefault();
      if (state.mode === "menu" || state.mode === "over") startGame();
      else if (state.mode === "paused") resumeGame();
      queueDir(1, p2Keys[e.key]);
      return;
    }
  }

  if (e.key === " " || e.code === "Space") {
    e.preventDefault();
    if (state.mode === "playing") pauseGame();
    else if (state.mode === "paused") resumeGame();
    return;
  }

  if (e.key === "Enter") {
    if (state.mode === "menu" || state.mode === "over") startGame();
    else if (state.mode === "paused") resumeGame();
  }
});

btnStart.addEventListener("click", () => {
  ensureAudio();
  if (state.mode === "paused") resumeGame();
  else startGame();
});

btnMute.addEventListener("click", () => {
  state.muted = !state.muted;
  localStorage.setItem(STORAGE_MUTE, state.muted ? "1" : "0");
  btnMute.setAttribute("aria-pressed", state.muted ? "false" : "true");
  btnMute.textContent = state.muted ? "Звук выкл" : "Звук";
  if (!state.muted) {
    ensureAudio();
    tone(440, 0.05, "sine", 0.03);
  }
});

// Swipe: solo only (or P1 in versus — both pads preferred on mobile)
let touchStart = null;
canvas.addEventListener(
  "touchstart",
  (e) => {
    const t = e.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  },
  { passive: true }
);

canvas.addEventListener(
  "touchend",
  (e) => {
    if (!touchStart || isVersus()) {
      touchStart = null;
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.hypot(dx, dy) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(0, dx > 0 ? "right" : "left");
    else queueDir(0, dy > 0 ? "down" : "up");
    if (state.mode === "menu" || state.mode === "over") startGame();
  },
  { passive: true }
);

window.addEventListener("blur", () => {
  if (state.mode === "playing") pauseGame();
});

window.addEventListener("resize", resize);

resize();
syncModeUI();
showOverlay({
  kicker: "современная классика",
  title: "Slither",
  text: isVersus()
    ? "Два игрока на одном поле. P1 — WASD (лайм), P2 — стрелки (коралл)."
    : "Собирай цитрус, расти и не врезайся. Стрелки или WASD — на десктопе, свайпы — на телефоне.",
  action: "Играть",
  showModes: true,
});
requestAnimationFrame(frame);
