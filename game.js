(function () {
  "use strict";

  // Configuration
  const TILE_SIZE = 24; // px per tile
  const TILES_WIDE = 28; // classic width
  const TILES_HIGH = 31; // classic height
  const CANVAS_WIDTH = TILES_WIDE * TILE_SIZE;
  const CANVAS_HEIGHT = TILES_HIGH * TILE_SIZE;

  const WALL = 1;
  const DOT = 2;
  const POWER = 3;
  const EMPTY = 0;
  const GATE = 4; // ghost house gate (passable only by ghosts)

  const BASE_PAC_SPEED = 6.2; // tiles per second
  const BASE_GHOST_SPEED = 5.6; // tiles per second

  const FRIGHTENED_DURATION = 6.5; // seconds
  const EAT_ANIMATION_SPEED = 12.0; // mouth open/close cycles per second

  // Colors
  const COLORS = {
    wall: "#1b2bff",
    dot: "#ffc857",
    power: "#ffda00",
    bg: "#000014",
    pac: "#ffe400",
    ghostRed: "#ff3b3b",
    ghostPink: "#ff8ec7",
    ghostCyan: "#00fff2",
    ghostOrange: "#ff9f1c",
    ghostEyes: "#ffffff",
    ghostPupil: "#001133",
    frightened: "#2f7fff",
    frightenedBlink: "#ffffff",
    gate: "#7f7fbb"
  };

  // Map layout (28x31). 1=wall, 2=dot, 3=power, 0=empty, 4=gate
  // Layout derived/simplified from classic Pac-Man with symmetry.
  const MAP_TEMPLATE = [
    "1111111111111111111111111111",
    "1222222222111222222222222221",
    "1211112112111211112112111121",
    "1311112112111211112112111131",
    "1211112112111211112112111121",
    "1222222222222222222222222221",
    "1211112111111111111121111121",
    "1222222111222222111222222221",
    "1111112111211112111211111111",
    "0000012111211112111210000000",
    "1111112111211112111211111111",
    "2222222112222222112222222222",
    "1211112111114111111121111121",
    "1211112110000000000211111121",
    "1222222110111111100222222221",
    "1111112110111111100211111111",
    "0000012110100000100210000000",
    "1111112110111111100211111111",
    "1222222110111111100222222221",
    "1211112110000000000211111121",
    "1211112111111111111121111121",
    "2222222222222222222222222222",
    "1111112111211112111211111111",
    "0000012111211112111210000000",
    "1111112111222222111211111111",
    "1222222222111222222222222221",
    "1211111112111211111111111121",
    "1311111112111211111111111131",
    "1222222222222222222222222221",
    "1111111111111111111111111111",
    "1111111111111111111111111111"
  ];

  function parseMap(template) {
    const grid = new Array(TILES_HIGH);
    for (let y = 0; y < TILES_HIGH; y++) {
      const row = template[y];
      const arr = new Array(TILES_WIDE);
      for (let x = 0; x < TILES_WIDE; x++) {
        const c = row[x];
        if (c === "1") arr[x] = WALL;
        else if (c === "2") arr[x] = DOT;
        else if (c === "3") arr[x] = POWER;
        else if (c === "4") arr[x] = GATE;
        else arr[x] = EMPTY;
      }
      grid[y] = arr;
    }
    return grid;
  }

  // Utility functions
  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function distance(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

  function tileAt(grid, x, y) {
    const tx = ((x % TILES_WIDE) + TILES_WIDE) % TILES_WIDE; // wrap tunnels
    const ty = clamp(y, 0, TILES_HIGH - 1);
    return grid[ty][tx];
  }

  function setTile(grid, x, y, value) {
    if (y < 0 || y >= TILES_HIGH) return;
    const tx = ((x % TILES_WIDE) + TILES_WIDE) % TILES_WIDE;
    grid[y][tx] = value;
  }

  function isWallLike(tile) { return tile === WALL; }

  // Input handling
  const Key = { Left: "ArrowLeft", Right: "ArrowRight", Up: "ArrowUp", Down: "ArrowDown", Space: " ", SpaceName: "Space" };
  const pressed = new Set();

  window.addEventListener("keydown", (e) => {
    if ([Key.Left, Key.Right, Key.Up, Key.Down, Key.Space, Key.SpaceName].includes(e.key)) {
      e.preventDefault();
      pressed.add(e.key);
    }
  }, { passive: false });
  window.addEventListener("keyup", (e) => { pressed.delete(e.key); });

  function isPausePressed() { return pressed.has(Key.Space) || pressed.has(Key.SpaceName); }

  // Directions
  const DIRS = {
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    none: { x: 0, y: 0 }
  };
  const ALL_DIRS = [DIRS.left, DIRS.right, DIRS.up, DIRS.down];

  function opposite(dir) {
    if (dir === DIRS.left) return DIRS.right;
    if (dir === DIRS.right) return DIRS.left;
    if (dir === DIRS.up) return DIRS.down;
    if (dir === DIRS.down) return DIRS.up;
    return DIRS.none;
  }

  // Entity helpers
  function moveEntity(entity, speedTilesPerSec, dt, grid, canPassGate) {
    const speed = speedTilesPerSec * dt;
    let nx = entity.x + entity.dir.x * speed;
    let ny = entity.y + entity.dir.y * speed;

    // Wrap horizontally (tunnels)
    if (nx < -0.5) nx += TILES_WIDE;
    if (nx > TILES_WIDE - 0.5) nx -= TILES_WIDE;

    // Collision: if attempting to enter a wall, clamp to tile center and stop
    const targetX = Math.round(nx);
    const targetY = Math.round(ny);
    const tile = tileAt(grid, targetX, targetY);
    const blocked = isWallLike(tile) || (!canPassGate && tile === GATE);
    if (blocked) {
      // Align to near edge
      entity.x = Math.round(entity.x);
      entity.y = Math.round(entity.y);
      return; // keep direction; turning handled elsewhere
    } else {
      entity.x = nx;
      entity.y = ny;
    }
  }

  function canMove(grid, fromX, fromY, dir, canPassGate) {
    const tx = Math.round(fromX + dir.x);
    const ty = Math.round(fromY + dir.y);
    const t = tileAt(grid, tx, ty);
    if (isWallLike(t)) return false;
    if (!canPassGate && t === GATE) return false;
    return true;
  }

  function availableDirections(grid, x, y, currentDir, canPassGate) {
    const result = [];
    for (const d of ALL_DIRS) {
      if (d === opposite(currentDir)) continue; // no immediate backtrack bias
      if (canMove(grid, x, y, d, canPassGate)) result.push(d);
    }
    // If dead-end, allow backtrack
    if (result.length === 0) {
      const back = opposite(currentDir);
      if (canMove(grid, x, y, back, canPassGate)) result.push(back);
    }
    return result;
  }

  // Game state
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const scoreEl = document.getElementById("score");
  const livesEl = document.getElementById("lives");
  const levelEl = document.getElementById("level");

  const overlayEl = document.getElementById("overlay");
  const overlayTitleEl = document.getElementById("overlay-title");
  const overlayMessageEl = document.getElementById("overlay-message");
  const overlayActionEl = document.getElementById("overlay-action");

  const btnUp = document.getElementById("btn-up");
  const btnDown = document.getElementById("btn-down");
  const btnLeft = document.getElementById("btn-left");
  const btnRight = document.getElementById("btn-right");
  const btnPause = document.getElementById("btn-pause");

  let grid = parseMap(MAP_TEMPLATE);

  let score = 0;
  let lives = 3;
  let level = 1;
  let remainingDots = 0;

  function countDots() {
    let c = 0;
    for (let y = 0; y < TILES_HIGH; y++) {
      for (let x = 0; x < TILES_WIDE; x++) {
        const t = grid[y][x];
        if (t === DOT || t === POWER) c++;
      }
    }
    remainingDots = c;
  }

  const pacman = {
    x: 14, y: 23,
    dir: DIRS.left,
    pendingDir: DIRS.left,
    mouthPhase: 0
  };

  const ghosts = [
    { name: "Blinky", color: COLORS.ghostRed, x: 13, y: 14, dir: DIRS.left, mode: "chase", frightenedTimer: 0, eyesOnly: false },
    { name: "Pinky", color: COLORS.ghostPink, x: 14, y: 14, dir: DIRS.right, mode: "chase", frightenedTimer: 0, eyesOnly: false },
    { name: "Inky", color: COLORS.ghostCyan, x: 13, y: 16, dir: DIRS.up, mode: "chase", frightenedTimer: 0, eyesOnly: false },
    { name: "Clyde", color: COLORS.ghostOrange, x: 14, y: 16, dir: DIRS.down, mode: "chase", frightenedTimer: 0, eyesOnly: false },
  ];

  function resetActors() {
    pacman.x = 14; pacman.y = 23; pacman.dir = DIRS.left; pacman.pendingDir = DIRS.left; pacman.mouthPhase = 0;
    ghosts[0].x = 13; ghosts[0].y = 14; ghosts[0].dir = DIRS.left; ghosts[0].frightenedTimer = 0; ghosts[0].eyesOnly = false;
    ghosts[1].x = 14; ghosts[1].y = 14; ghosts[1].dir = DIRS.right; ghosts[1].frightenedTimer = 0; ghosts[1].eyesOnly = false;
    ghosts[2].x = 13; ghosts[2].y = 16; ghosts[2].dir = DIRS.up; ghosts[2].frightenedTimer = 0; ghosts[2].eyesOnly = false;
    ghosts[3].x = 14; ghosts[3].y = 16; ghosts[3].dir = DIRS.down; ghosts[3].frightenedTimer = 0; ghosts[3].eyesOnly = false;
  }

  function resetLevel(newLevel) {
    grid = parseMap(MAP_TEMPLATE);
    countDots();
    resetActors();
    level = newLevel || level;
    updateHud();
  }

  function updateHud() {
    scoreEl.textContent = String(score);
    livesEl.textContent = String(lives);
    levelEl.textContent = String(level);
  }

  function openOverlay(title, message, actionLabel) {
    overlayTitleEl.textContent = title;
    overlayMessageEl.textContent = message;
    overlayActionEl.textContent = actionLabel || "OK";
    overlayEl.classList.remove("hidden");
  }
  function closeOverlay() { overlayEl.classList.add("hidden"); }

  function drawBoard() {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Draw tiles
    for (let y = 0; y < TILES_HIGH; y++) {
      for (let x = 0; x < TILES_WIDE; x++) {
        const tile = grid[y][x];
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;
        if (tile === WALL) {
          ctx.fillStyle = COLORS.wall;
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          // inner glow
          ctx.strokeStyle = "rgba(255,255,255,0.08)";
          ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        } else if (tile === DOT) {
          ctx.fillStyle = COLORS.dot;
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === POWER) {
          ctx.fillStyle = COLORS.power;
          ctx.beginPath();
          ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, 6, 0, Math.PI * 2);
          ctx.fill();
        } else if (tile === GATE) {
          ctx.fillStyle = COLORS.gate;
          ctx.fillRect(px + 2, py + TILE_SIZE / 2 - 2, TILE_SIZE - 4, 4);
        }
      }
    }
  }

  function drawPacman() {
    const centerX = (pacman.x + 0.5) * TILE_SIZE;
    const centerY = (pacman.y + 0.5) * TILE_SIZE;

    const anim = (Math.sin(pacman.mouthPhase) + 1) / 2; // 0..1
    const maxOpen = Math.PI / 3; // 60 degrees total
    const mouthAngle = anim * maxOpen;

    let dirAngle = 0;
    if (pacman.dir === DIRS.right) dirAngle = 0;
    else if (pacman.dir === DIRS.down) dirAngle = Math.PI / 2;
    else if (pacman.dir === DIRS.left) dirAngle = Math.PI;
    else if (pacman.dir === DIRS.up) dirAngle = -Math.PI / 2;

    ctx.fillStyle = COLORS.pac;
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, TILE_SIZE * 0.48, dirAngle + mouthAngle, dirAngle - mouthAngle, true);
    ctx.closePath();
    ctx.fill();
  }

  function drawGhost(ghost) {
    const cx = (ghost.x + 0.5) * TILE_SIZE;
    const cy = (ghost.y + 0.5) * TILE_SIZE;
    const r = TILE_SIZE * 0.45;

    const bodyColor = ghost.eyesOnly ? COLORS.ghostEyes : (ghost.frightenedTimer > 0 ? COLORS.frightened : ghost.color);

    // Body
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI, 0);
    const legs = 4;
    const legWidth = (r * 2) / legs;
    const baseY = cy + r;
    ctx.lineTo(cx + r, baseY);
    for (let i = legs - 1; i >= 0; i--) {
      const lx = cx - r + i * legWidth + legWidth / 2;
      ctx.lineTo(lx + legWidth / 2, baseY - 6);
      ctx.lineTo(lx - legWidth / 2, baseY);
    }
    ctx.lineTo(cx - r, baseY);
    ctx.closePath();
    ctx.fill();

    // Eyes
    const eyeOffsetX = ghost.dir.x * 3;
    const eyeOffsetY = ghost.dir.y * 3;
    const eyeRadius = 4;
    const pupilRadius = 2.2;

    ctx.fillStyle = COLORS.ghostEyes;
    ctx.beginPath();
    ctx.arc(cx - 6, cy - 2, eyeRadius, 0, Math.PI * 2);
    ctx.arc(cx + 6, cy - 2, eyeRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = COLORS.ghostPupil;
    ctx.beginPath();
    ctx.arc(cx - 6 + eyeOffsetX, cy - 2 + eyeOffsetY, pupilRadius, 0, Math.PI * 2);
    ctx.arc(cx + 6 + eyeOffsetX, cy - 2 + eyeOffsetY, pupilRadius, 0, Math.PI * 2);
    ctx.fill();

    // frightened blink near end
    if (ghost.frightenedTimer > 0 && ghost.frightenedTimer < 2.0) {
      if (Math.floor(performance.now() / 200) % 2 === 0) {
        ctx.fillStyle = COLORS.frightenedBlink;
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function tryTurnAtTileCenters() {
    // Attempt to turn when near center of tile
    const nearCenterX = Math.abs(pacman.x - Math.round(pacman.x)) < 0.15;
    const nearCenterY = Math.abs(pacman.y - Math.round(pacman.y)) < 0.15;
    if (nearCenterX && nearCenterY) {
      const canTurn = canMove(grid, Math.round(pacman.x), Math.round(pacman.y), pacman.pendingDir, false);
      if (canTurn) {
        pacman.dir = pacman.pendingDir;
      }
    }
  }

  function updatePendingDirFromInput() {
    if (pressed.has(Key.Left)) pacman.pendingDir = DIRS.left;
    else if (pressed.has(Key.Right)) pacman.pendingDir = DIRS.right;
    else if (pressed.has(Key.Up)) pacman.pendingDir = DIRS.up;
    else if (pressed.has(Key.Down)) pacman.pendingDir = DIRS.down;
  }

  function stepGhostAI(ghost, dt) {
    // Eyes-only mode: return to house center then revive
    if (ghost.eyesOnly) {
      const house = { x: 14, y: 15 };
      chooseGreedyDirection(ghost, house, true);
      moveEntity(ghost, BASE_GHOST_SPEED * (0.9 + 0.05 * level), dt, grid, true);
      if (Math.round(ghost.x) === house.x && Math.round(ghost.y) === house.y) {
        ghost.eyesOnly = false;
        ghost.frightenedTimer = 0;
        ghost.dir = DIRS.up;
      }
      return;
    }

    if (ghost.frightenedTimer > 0) {
      ghost.frightenedTimer = Math.max(0, ghost.frightenedTimer - dt);
      // Random choices more often
      chooseRandomDirection(ghost, 0.6);
      moveEntity(ghost, BASE_GHOST_SPEED * 0.75, dt, grid, false);
      return;
    }

    // Chase behavior: greedy target selection with slight randomness
    const target = { x: Math.round(pacman.x), y: Math.round(pacman.y) };
    if (ghost.name === "Pinky") {
      // aim 2 tiles ahead of pacman
      target.x += pacman.dir.x * 2;
      target.y += pacman.dir.y * 2;
    } else if (ghost.name === "Inky") {
      // aim 2 tiles behind pacman
      target.x -= pacman.dir.x * 2;
      target.y -= pacman.dir.y * 2;
    } else if (ghost.name === "Clyde") {
      // if close, scatter to a corner
      if (distance({ x: Math.round(ghost.x), y: Math.round(ghost.y) }, target) < 6) {
        target.x = 1; target.y = TILES_HIGH - 2;
      }
    }

    chooseGreedyDirection(ghost, target, false, 0.2);
    moveEntity(ghost, BASE_GHOST_SPEED * (0.95 + 0.05 * Math.min(level, 8)), dt, grid, false);
  }

  function chooseGreedyDirection(entity, target, canPassGate, randomness = 0.1) {
    const options = availableDirections(grid, Math.round(entity.x), Math.round(entity.y), entity.dir, canPassGate);
    if (options.length === 0) return;

    // Random choice sometimes
    if (Math.random() < randomness) {
      entity.dir = options[(Math.random() * options.length) | 0];
      return;
    }

    // Pick direction minimizing Manhattan distance
    let best = options[0];
    let bestDist = Infinity;
    for (const d of options) {
      const nx = Math.round(entity.x) + d.x;
      const ny = Math.round(entity.y) + d.y;
      const dist = Math.abs(nx - target.x) + Math.abs(ny - target.y);
      if (dist < bestDist) { bestDist = dist; best = d; }
    }
    entity.dir = best;
  }

  function chooseRandomDirection(entity, randomness = 0.5) {
    const options = availableDirections(grid, Math.round(entity.x), Math.round(entity.y), entity.dir, false);
    if (options.length === 0) return;
    if (Math.random() < randomness) {
      entity.dir = options[(Math.random() * options.length) | 0];
    }
  }

  function checkCollisions() {
    const px = Math.round(pacman.x);
    const py = Math.round(pacman.y);

    // Dots and power pellets
    const tile = tileAt(grid, px, py);
    if (tile === DOT) {
      setTile(grid, px, py, EMPTY);
      score += 10; remainingDots -= 1; updateHud();
    } else if (tile === POWER) {
      setTile(grid, px, py, EMPTY);
      score += 50; remainingDots -= 1; updateHud();
      // Frighten all ghosts
      for (const g of ghosts) {
        if (!g.eyesOnly) g.frightenedTimer = FRIGHTENED_DURATION;
      }
    }

    // Ghost collisions
    for (const g of ghosts) {
      const gx = Math.round(g.x);
      const gy = Math.round(g.y);
      if (gx === px && gy === py) {
        if (g.frightenedTimer > 0 && !g.eyesOnly) {
          score += 200; updateHud();
          g.eyesOnly = true; g.frightenedTimer = 0; // turn into eyes and head home
        } else if (!g.eyesOnly) {
          // Pac-Man loses a life
          lives -= 1; updateHud();
          if (lives <= 0) {
            openOverlay("Game Over", "Your final score: " + score, "Play again");
            gameState = "over";
          } else {
            // reset actors only
            resetActors();
            gameState = "ready";
            openOverlay("Ready!", "Get ready...", "Start");
          }
          return;
        }
      }
    }

    if (remainingDots <= 0) {
      level += 1; score += 500; updateHud();
      resetLevel(level);
      gameState = "ready";
      openOverlay("Level Up!", "Level " + level + " - Press start", "Start");
    }
  }

  function drawEntities() {
    drawPacman();
    for (const g of ghosts) drawGhost(g);
  }

  function render() {
    drawBoard();
    drawEntities();
  }

  // UI controls
  function setupControls() {
    function bindHold(btn, dir) {
      let hold = false;
      btn.addEventListener("touchstart", (e) => { e.preventDefault(); hold = true; pacman.pendingDir = dir; }, { passive: false });
      btn.addEventListener("mousedown", (e) => { e.preventDefault(); hold = true; pacman.pendingDir = dir; });
      const end = () => { hold = false; };
      btn.addEventListener("touchend", end);
      btn.addEventListener("mouseup", end);
      btn.addEventListener("mouseleave", end);
    }
    bindHold(btnUp, DIRS.up);
    bindHold(btnDown, DIRS.down);
    bindHold(btnLeft, DIRS.left);
    bindHold(btnRight, DIRS.right);

    function togglePause() {
      if (gameState === "running") {
        gameState = "paused"; openOverlay("Paused", "Press continue to resume", "Continue");
      } else if (gameState === "paused" || gameState === "ready") {
        closeOverlay(); gameState = "running";
      } else if (gameState === "over") {
        // restart
        score = 0; lives = 3; level = 1; updateHud();
        resetLevel(1); closeOverlay(); gameState = "running";
      }
    }

    btnPause.addEventListener("click", togglePause);
    overlayActionEl.addEventListener("click", togglePause);

    window.addEventListener("keydown", (e) => {
      if (e.key === " " || e.key === "Space") {
        togglePause();
      }
    });
  }

  // Main loop
  let lastTime = 0;
  let gameState = "ready"; // ready|running|paused|over

  function tick(ts) {
    const timeInSeconds = ts / 1000;
    const dt = Math.min(0.05, timeInSeconds - lastTime);
    lastTime = timeInSeconds;

    if (gameState === "running") {
      updatePendingDirFromInput();
      tryTurnAtTileCenters();

      // Update animations
      pacman.mouthPhase += dt * Math.PI * 2 * EAT_ANIMATION_SPEED;

      moveEntity(pacman, BASE_PAC_SPEED * (1 + (level - 1) * 0.05), dt, grid, false);

      for (const g of ghosts) {
        stepGhostAI(g, dt);
      }

      checkCollisions();
    }

    render();
    requestAnimationFrame(tick);
  }

  // Initialize
  function init() {
    countDots();
    updateHud();
    setupControls();
    openOverlay("Ready!", "Press Start to play", "Start");
    requestAnimationFrame((t) => { lastTime = t / 1000; requestAnimationFrame(tick); });
  }

  init();
})();
