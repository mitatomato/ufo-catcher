const prizeData = [
  { icon: "★", color: "#ffd166", points: 40, height: 28 },
  { icon: "♥", color: "#ef476f", points: 35, height: 46 },
  { icon: "●", color: "#3bb273", points: 25, height: 64 },
  { icon: "◆", color: "#7b61ff", points: 30, height: 82 },
  { icon: "♪", color: "#38bdf8", points: 20, height: 54 },
  { icon: "▲", color: "#f59e0b", points: 25, height: 72 },
];

const storageKey = "miniUfoCatcher.best.v1";
const maxDropPx = 238;
const heightTolerance = 17;
const shareParam = "play";
const shareKey = "ufo-catcher";

const state = {
  craneX: 50,
  score: 0,
  plays: 10,
  best: Number(localStorage.getItem(storageKey) || 0),
  phase: "aiming",
  moveTimer: null,
  descentTimer: null,
  actionTimers: [],
  prizes: [],
  heldPrize: null,
  sensors: {
    height: 0,
    sway: 0,
    velocity: 0,
    load: 0,
    grip: 70,
    tilt: 0,
    tiltEnabled: false,
  },
};

const elements = {
  crane: document.querySelector("#crane"),
  prizeZone: document.querySelector("#prize-zone"),
  score: document.querySelector("#score"),
  plays: document.querySelector("#plays"),
  best: document.querySelector("#best"),
  message: document.querySelector("#message"),
  left: document.querySelector("#left-button"),
  right: document.querySelector("#right-button"),
  grab: document.querySelector("#grab-button"),
  share: document.querySelector("#share-button"),
  reset: document.querySelector("#reset-button"),
  sensorButton: document.querySelector("#sensor-button"),
  sensorX: document.querySelector("#sensor-x"),
  sensorHeight: document.querySelector("#sensor-height"),
  sensorSway: document.querySelector("#sensor-sway"),
  sensorLoad: document.querySelector("#sensor-load"),
  sensorGrip: document.querySelector("#sensor-grip"),
  barX: document.querySelector("#bar-x"),
  barHeight: document.querySelector("#bar-height"),
  barSway: document.querySelector("#bar-sway"),
  barLoad: document.querySelector("#bar-load"),
  barGrip: document.querySelector("#bar-grip"),
};

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function trackInterval(callback, delay) {
  const id = window.setInterval(callback, delay);
  state.actionTimers.push({ id, type: "interval" });
  return id;
}

function trackTimeout(callback, delay) {
  const id = window.setTimeout(callback, delay);
  state.actionTimers.push({ id, type: "timeout" });
  return id;
}

function clearActionTimers() {
  state.actionTimers.forEach((timer) => {
    if (timer.type === "interval") {
      window.clearInterval(timer.id);
    } else {
      window.clearTimeout(timer.id);
    }
  });
  state.actionTimers = [];
}

function setMessage(text) {
  elements.message.textContent = text;
}

function hasShareAccess() {
  if (window.location.protocol === "file:") return true;
  if (["localhost", "127.0.0.1", "::1"].includes(window.location.hostname)) return true;
  return new URLSearchParams(window.location.search).get(shareParam) === shareKey;
}

function shareUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set(shareParam, shareKey);
  return url.href;
}

async function copyShareLink() {
  const url = shareUrl();
  try {
    await navigator.clipboard.writeText(url);
    setMessage("共有リンクをコピーしました");
  } catch {
    window.prompt("共有リンク", url);
  }
}

function currentDropPx() {
  return state.sensors.height / 100 * maxDropPx;
}

function setPhase(phase) {
  state.phase = phase;
  elements.crane.classList.toggle("is-descending", phase === "descending");
  elements.crane.classList.toggle("is-closing", phase === "closing");
  elements.crane.classList.toggle("is-lifting", phase === "lifting");
  elements.crane.classList.toggle("is-carrying", phase === "carrying");
  updateButtons();
}

function renderStats() {
  elements.score.textContent = state.score;
  elements.plays.textContent = state.plays;
  elements.best.textContent = state.best;
}

function renderCrane() {
  elements.crane.style.setProperty("--x", state.craneX);
  elements.crane.style.setProperty("--sway", state.sensors.sway);
  elements.crane.style.setProperty("--drop", currentDropPx());
}

function renderSensors() {
  const xCm = (state.craneX - 6) / 88 * 42;
  elements.sensorX.textContent = `${xCm.toFixed(1)} cm`;
  elements.sensorHeight.textContent = `${Math.round(state.sensors.height)} cm`;
  elements.sensorSway.textContent = `${state.sensors.sway.toFixed(1)}°`;
  elements.sensorLoad.textContent = `${Math.round(state.sensors.load)}%`;
  elements.sensorGrip.textContent = `${Math.round(state.sensors.grip)}%`;
  elements.barX.style.setProperty("--level", clamp(state.craneX, 0, 100));
  elements.barHeight.style.setProperty("--level", clamp(state.sensors.height, 0, 100));
  elements.barSway.style.setProperty("--level", clamp(Math.abs(state.sensors.sway) * 8, 0, 100));
  elements.barLoad.style.setProperty("--level", clamp(state.sensors.load, 0, 100));
  elements.barGrip.style.setProperty("--level", clamp(state.sensors.grip, 0, 100));
}

function buildPrizes() {
  elements.prizeZone.innerHTML = "";
  state.prizes = prizeData.map((item, index) => {
    const prize = {
      ...item,
      id: index,
      x: randomBetween(10, 82),
      y: clamp(88 - item.height, 0, 70),
      collected: false,
    };

    const node = document.createElement("div");
    node.className = "prize";
    node.textContent = prize.icon;
    node.style.setProperty("--color", prize.color);
    node.style.setProperty("--x", prize.x);
    node.style.setProperty("--y", prize.y);
    node.dataset.id = String(prize.id);
    elements.prizeZone.append(node);
    prize.node = node;
    return prize;
  });
}

function canPlay() {
  return hasShareAccess() && state.plays > 0 && state.prizes.some((prize) => !prize.collected);
}

function updateButtons() {
  const ready = canPlay();
  const aiming = state.phase === "aiming";
  elements.left.disabled = !ready || !aiming;
  elements.right.disabled = !ready || !aiming;
  elements.grab.disabled = !ready && state.phase !== "descending";
  elements.grab.textContent = state.phase === "descending" ? "高さ停止" : "下降";
}

function moveCrane(direction) {
  if (state.phase !== "aiming" || !canPlay()) return;
  const before = state.craneX;
  state.craneX = clamp(state.craneX + direction * 3.2, 6, 94);
  state.sensors.velocity = state.craneX - before;
  state.sensors.sway = clamp(state.sensors.sway + direction * 1.5, -12, 12);
  renderCrane();
}

function startMoving(direction) {
  moveCrane(direction);
  stopMoving();
  state.moveTimer = window.setInterval(() => moveCrane(direction), 90);
}

function stopMoving() {
  if (!state.moveTimer) return;
  window.clearInterval(state.moveTimer);
  state.moveTimer = null;
}

function availablePrizes() {
  return state.prizes.filter((prize) => !prize.collected);
}

function closestPrize() {
  const available = availablePrizes();
  if (!available.length) return null;
  return available
    .map((prize) => ({
      prize,
      xDistance: Math.abs(prize.x - state.craneX),
      heightDistance: Math.abs(prize.height - state.sensors.height),
    }))
    .sort((a, b) => (a.xDistance + a.heightDistance * 0.8) - (b.xDistance + b.heightDistance * 0.8))[0];
}

function matchingHeightPrize() {
  return availablePrizes()
    .map((prize) => ({
      prize,
      xDistance: Math.abs(prize.x - state.craneX),
      heightDistance: Math.abs(prize.height - state.sensors.height),
    }))
    .filter((result) => result.heightDistance <= heightTolerance)
    .sort((a, b) => a.xDistance - b.xDistance)[0] || null;
}

function prizePositionFromCrane() {
  const zoneRect = elements.prizeZone.getBoundingClientRect();
  const glassRect = elements.prizeZone.parentElement.getBoundingClientRect();
  const x = ((state.craneX / 100) * glassRect.width - zoneRect.left + glassRect.left) / zoneRect.width * 100;
  return clamp(x, 6, 94);
}

function finishGameIfNeeded() {
  const allCollected = state.prizes.every((prize) => prize.collected);
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem(storageKey, String(state.best));
  }

  if (allCollected) {
    setMessage("全部ゲット！もう一回で再配置");
  } else if (state.plays <= 0) {
    setMessage("終了！もう一回でリトライ");
  }

  renderStats();
  updateButtons();
}

function startDescent() {
  if (state.phase !== "aiming" || !canPlay()) return;
  stopMoving();
  state.plays -= 1;
  state.sensors.height = 0;
  state.sensors.grip = randomBetween(62, 90);
  setPhase("descending");
  renderStats();
  setMessage("下降中。よさそうな高さで「高さ停止」");

  state.descentTimer = trackInterval(() => {
    state.sensors.height = clamp(state.sensors.height + 2.05, 0, 100);
    renderCrane();
    if (state.sensors.height >= 100) {
      stopAtHeight();
    }
  }, 75);
}

function stopAtHeight() {
  if (state.phase !== "descending") return;
  window.clearInterval(state.descentTimer);
  state.descentTimer = null;
  setPhase("closing");
  setMessage(`${Math.round(state.sensors.height)}cmで停止。爪を閉じています`);

  trackTimeout(evaluateGrab, 520);
}

function evaluateGrab() {
  const result = matchingHeightPrize();
  const swayPenalty = Math.abs(state.sensors.sway) * 0.55;
  const sensedDistance = result ? result.xDistance + swayPenalty : 99;
  const gripBonus = (state.sensors.grip - 58) / 72;
  const loadBonus = state.sensors.load / 190;
  const caught = result && sensedDistance < 25 && Math.random() < clamp(1 - sensedDistance / 28 + gripBonus + loadBonus, 0.18, 0.98);

  if (!result) {
    setMessage("高さが少し外れました。センサー値を見ながら再挑戦");
    liftAndReset(null);
    return;
  }

  if (!caught) {
    setMessage("高さは合っています。横位置をもう少し真上へ");
    liftAndReset(null);
    return;
  }

  state.heldPrize = result.prize;
  result.prize.node.classList.add("is-held");
  result.prize.node.style.setProperty("--x", prizePositionFromCrane());
  result.prize.node.style.setProperty("--y", clamp(88 - state.sensors.height, 0, 70));
  setMessage("キャッチ！上昇中");
  liftAndReset(result.prize);
}

function liftAndReset(prize) {
  setPhase("lifting");
  const liftTimer = trackInterval(() => {
    state.sensors.height = clamp(state.sensors.height - 3.2, 0, 100);
    if (prize) {
      prize.node.style.setProperty("--x", prizePositionFromCrane());
      prize.node.style.setProperty("--y", clamp(88 - state.sensors.height, 0, 70));
    }
    renderCrane();

    if (state.sensors.height <= 0) {
      window.clearInterval(liftTimer);
      if (prize) {
        carryPrize(prize);
      } else {
        completeCycle();
      }
    }
  }, 55);
}

function carryPrize(prize) {
  setPhase("carrying");
  const targetX = 90;
  const carryTimer = trackInterval(() => {
    const delta = targetX - state.craneX;
    state.craneX = clamp(state.craneX + Math.sign(delta) * Math.min(Math.abs(delta), 2.2), 6, 94);
    prize.node.style.setProperty("--x", prizePositionFromCrane());
    prize.node.style.setProperty("--y", 86);
    renderCrane();

    if (Math.abs(delta) <= 2.4) {
      window.clearInterval(carryTimer);
      prize.collected = true;
      prize.node.classList.add("is-collected");
      state.score += prize.points;
      setMessage(`${prize.points}点ゲット！`);
      completeCycle();
    }
  }, 45);
}

function completeCycle() {
  state.heldPrize = null;
  state.sensors.height = 0;
  state.sensors.load = 0;
  setPhase("aiming");
  renderCrane();
  finishGameIfNeeded();
  if (canPlay()) {
    setMessage(elements.message.textContent || "次の景品を狙ってください");
  }
}

function resetGame() {
  stopMoving();
  if (state.descentTimer) {
    window.clearInterval(state.descentTimer);
    state.descentTimer = null;
  }
  clearActionTimers();
  state.craneX = 50;
  state.score = 0;
  state.plays = 10;
  state.heldPrize = null;
  state.sensors.height = 0;
  state.sensors.sway = 0;
  state.sensors.velocity = 0;
  state.sensors.load = 0;
  state.sensors.grip = 70;
  buildPrizes();
  setPhase("aiming");
  renderCrane();
  renderSensors();
  renderStats();
  if (hasShareAccess()) {
    setMessage("横位置を合わせて「下降」。センサーを見て高さ停止");
  } else {
    setMessage("共有リンクから開くと操作できます");
  }
}

function updateSensorPhysics() {
  const target = closestPrize();
  const xProximity = target ? clamp(100 - target.xDistance * 7.5, 0, 100) : 0;
  const heightProximity = target ? clamp(100 - target.heightDistance * 8, 0, 100) : 0;
  const heightFactor = state.phase === "descending" || state.phase === "closing" ? 1 : 0.35;
  state.sensors.load = clamp((xProximity * 0.5 + heightProximity * 0.5) * heightFactor - Math.abs(state.sensors.sway) * 2, 0, 100);
  state.sensors.sway = clamp(state.sensors.sway * 0.9 + state.sensors.velocity * 0.16 + state.sensors.tilt * 0.05, -12, 12);
  state.sensors.velocity *= 0.72;

  if (state.sensors.tiltEnabled && state.phase === "aiming" && canPlay() && Math.abs(state.sensors.tilt) > 1.2) {
    const before = state.craneX;
    state.craneX = clamp(state.craneX + state.sensors.tilt * 0.18, 6, 94);
    state.sensors.velocity += state.craneX - before;
  }

  renderCrane();
  renderSensors();
}

async function toggleTiltSensor() {
  if (state.sensors.tiltEnabled) {
    state.sensors.tiltEnabled = false;
    state.sensors.tilt = 0;
    elements.sensorButton.textContent = "傾きOFF";
    setMessage("傾き操作をOFFにしました");
    return;
  }

  if (!window.DeviceOrientationEvent) {
    setMessage("この端末では傾きセンサーが使えません");
    return;
  }

  if (typeof DeviceOrientationEvent.requestPermission === "function") {
    const permission = await DeviceOrientationEvent.requestPermission();
    if (permission !== "granted") {
      setMessage("傾きセンサーの許可が必要です");
      return;
    }
  }

  state.sensors.tiltEnabled = true;
  elements.sensorButton.textContent = "傾きON";
  setMessage("端末を左右に傾けるとアームが動きます");
}

function handleGrabButton() {
  if (state.phase === "aiming") {
    startDescent();
    return;
  }

  if (state.phase === "descending") {
    stopAtHeight();
  }
}

function bindHoldButton(button, direction) {
  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    startMoving(direction);
  });
  button.addEventListener("pointerup", stopMoving);
  button.addEventListener("pointerleave", stopMoving);
  button.addEventListener("pointercancel", stopMoving);
}

window.addEventListener("deviceorientation", (event) => {
  if (!state.sensors.tiltEnabled) return;
  state.sensors.tilt = clamp(Number(event.gamma || 0) / 4, -8, 8);
});

bindHoldButton(elements.left, -1);
bindHoldButton(elements.right, 1);

elements.grab.addEventListener("click", handleGrabButton);
elements.share.addEventListener("click", copyShareLink);
elements.reset.addEventListener("click", resetGame);
elements.sensorButton.addEventListener("click", toggleTiltSensor);

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") moveCrane(-1);
  if (event.key === "ArrowRight") moveCrane(1);
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    handleGrabButton();
  }
});

window.addEventListener("keyup", stopMoving);

resetGame();
window.setInterval(updateSensorPhysics, 80);
