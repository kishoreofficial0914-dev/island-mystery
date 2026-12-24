(() => {
  "use strict";

  const LOGICAL_WIDTH = 960;
  const LOGICAL_HEIGHT = 540;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // Handle crisp HiDPI rendering while keeping a fixed 960x540 logical space
  function setupCanvasResolution() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = LOGICAL_WIDTH * dpr;
    canvas.height = LOGICAL_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  setupCanvasResolution();
  window.addEventListener("resize", setupCanvasResolution);

  // Island geometry (elliptical playable zone)
  const island = {
    cx: LOGICAL_WIDTH * 0.5,
    cy: LOGICAL_HEIGHT * 0.53,
    rx: 330,
    ry: 175,
  };

  // Player state
  const player = {
    x: island.cx - 40,
    y: island.cy + 55,
    vx: 0,
    vy: 0,
    radius: 15,
    maxSpeed: 195,
    accel: 1200,
    friction: 1050,
    facing: 1, // 1 = right, -1 = left
    state: "idle", // "idle" | "walking" | "investigating"
    idleTime: 0,
    walkTime: 0,
    investigateTimer: 0,
    investigateDuration: 1.15,
    stepDustTimer: 0,
  };

  // Footstep dust particles
  const dustParticles = [];

  // Input state
  const keys = new Set();
  const moveKeys = [
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "KeyW",
    "KeyA",
    "KeyS",
    "KeyD",
  ];

  function triggerInvestigate() {
    if (player.state !== "investigating") {
      player.state = "investigating";
      player.investigateTimer = player.investigateDuration;

      if (isNearPuzzle()) {
        setPuzzleOpen(true);
        return;
      }

      const nearby = getNearbyArea();
      if (nearby) {
        if (nearby.x !== player.x) {
          player.facing = nearby.x > player.x ? 1 : -1;
        }
        const wasFound = nearby.found;
        nearby.found = true;
        inventory.add(nearby);
        if (!wasFound) {
          addScore(100);
          audio.playClue();
          spawnBurst(nearby.x, nearby.y - 6, "#9ff7ec", 18);
        }
        updateClueCounter();

        clueBanner.title = wasFound
          ? `Revisited: ${nearby.name}`
          : `Clue Discovered: ${nearby.name}`;
        clueBanner.text = nearby.clue;
        clueBanner.timer = 4.5;
      }
    }
  }

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (code === "KeyI" || code === "Tab") {
      e.preventDefault();
      setInventoryOpen(!inventory.isOpen);
      return;
    }
    if (code === "Escape" && (inventory.isOpen || puzzle.isOpen)) {
      setInventoryOpen(false);
      setPuzzleOpen(false);
      return;
    }
    if (inventory.isOpen || puzzle.isOpen || levelCompleted || levelFailed) return;

    if (moveKeys.includes(code)) {
      e.preventDefault();
      keys.add(code);
    } else if (code === "KeyE" || code === "Space") {
      e.preventDefault();
      triggerInvestigate();
    }
  });
  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  // Scenery props for the Island Mystery environment
  const palms = [
    { x: 228, y: 248, scale: 0.96, phase: 0.2 },
    { x: 256, y: 368, scale: 0.92, phase: 4.3 },
    { x: 695, y: 365, scale: 1.02, phase: 5.0 },
    { x: 738, y: 255, scale: 0.88, phase: 3.5 },
    { x: 405, y: 408, scale: 0.82, phase: 1.1 },
    { x: 562, y: 406, scale: 0.85, phase: 2.8 },
  ];

  // Denser inland forest trees (upper-left & upper-right groves)
  const forestTrees = [
    { x: 295, y: 175, scale: 0.95, tint: "#235432", phase: 0.4 },
    { x: 335, y: 158, scale: 1.12, tint: "#2b663a", phase: 1.3 },
    { x: 378, y: 170, scale: 0.92, tint: "#1f4b2d", phase: 2.2 },
    { x: 590, y: 168, scale: 0.95, tint: "#225231", phase: 0.8 },
    { x: 632, y: 154, scale: 1.14, tint: "#2a6439", phase: 1.9 },
    { x: 672, y: 176, scale: 0.96, tint: "#1e492c", phase: 2.7 },
    { x: 705, y: 205, scale: 0.86, tint: "#265a35", phase: 3.4 },
    { x: 262, y: 208, scale: 0.88, tint: "#245733", phase: 4.0 },
  ];

  // Abandoned huts
  const huts = [
    { x: 325, y: 298, flip: false, label: "West Hut" },
    { x: 642, y: 282, flip: true, label: "East Hut" },
  ];

  // Level 1: 3 beginner-friendly hidden clues
  const hiddenAreas = [
    {
      id: "symbol",
      type: "Hidden Symbol",
      icon: "✦",
      x: island.cx,
      y: island.cy - 28,
      r: 44,
      name: "Ancient Obelisk",
      clue: "Glowing tide runes point to the Sunken Cove on the eastern shore.",
      found: false,
    },
    {
      id: "note",
      type: "Mysterious Note",
      icon: "📜",
      x: 604,
      y: 312,
      r: 34,
      name: "Hut Floorboards",
      clue: "A faded note reads: 'Tide, Star, then Peak opens the stone dial.'",
      found: false,
    },
    {
      id: "map",
      type: "Ancient Map",
      icon: "🗺️",
      x: 238,
      y: 324,
      r: 34,
      name: "Half-Buried Crate",
      clue: "A salt-stained island map marks the Sunken Cove entrance.",
      found: false,
    },
  ];

  // Inventory system storing collected clues
  const inventory = {
    items: [], // Array of collected clue objects in discovery order
    isOpen: false,
    add(area) {
      if (!this.items.some((item) => item.id === area.id)) {
        this.items.push({
          id: area.id,
          type: area.type,
          icon: area.icon,
          name: area.name,
          clue: area.clue,
        });
      }
    },
    getProgress() {
      const total = hiddenAreas.length;
      const found = this.items.length;
      return {
        found,
        total,
        percent: Math.round((found / total) * 100),
      };
    },
  };

  // Environmental symbol puzzle pedestal
  const RUNE_SYMBOLS = ["≈", "✦", "▲", "☾"];
  const puzzle = {
    x: 382,
    y: 344,
    r: 28,
    values: [1, 3, 2], // starting dial indices
    solution: [0, 1, 2], // ≈ (Tide), ✦ (Star), ▲ (Peak)
    solved: false,
    isOpen: false,
    reward: {
      id: "sunMedallion",
      type: "Sun Medallion",
      icon: "☼",
      name: "Rune Dial Secret",
      clue: "Unlocked from the Ancient Rune Dial! This bronze medallion reveals the island's final secret.",
    },
  };

  const puzzleModalEl = document.getElementById("puzzleModal");
  const puzzleCloseBtn = document.getElementById("puzzleCloseBtn");
  const puzzleCheckBtn = document.getElementById("puzzleCheckBtn");
  const puzzleFeedbackEl = document.getElementById("puzzleFeedback");
  const dialBtns = Array.from(document.querySelectorAll(".dial-btn"));

  function setPuzzleOpen(open) {
    puzzle.isOpen = open;
    if (puzzleModalEl) {
      puzzleModalEl.classList.toggle("hidden", !open);
    }
    if (open) {
      keys.clear();
      dialBtns.forEach((btn, i) => {
        btn.textContent = RUNE_SYMBOLS[puzzle.values[i]];
      });
      if (puzzleFeedbackEl) {
        puzzleFeedbackEl.textContent = puzzle.solved
          ? "Puzzle solved! The Sun Medallion is in your inventory."
          : "Click each stone dial to align the hidden symbol combination.";
      }
    }
  }

  dialBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (puzzle.solved) return;
      const idx = Number(btn.dataset.index);
      puzzle.values[idx] = (puzzle.values[idx] + 1) % RUNE_SYMBOLS.length;
      btn.textContent = RUNE_SYMBOLS[puzzle.values[idx]];
    });
  });

  if (puzzleCloseBtn) {
    puzzleCloseBtn.addEventListener("click", () => setPuzzleOpen(false));
  }
  if (puzzleModalEl) {
    puzzleModalEl.addEventListener("click", (e) => {
      if (e.target === puzzleModalEl) setPuzzleOpen(false);
    });
  }
  if (puzzleCheckBtn) {
    puzzleCheckBtn.addEventListener("click", () => {
      if (puzzle.solved) {
        setPuzzleOpen(false);
        return;
      }
      const correct = puzzle.solution.every((val, i) => puzzle.values[i] === val);
      if (correct) {
        puzzle.solved = true;
        inventory.add(puzzle.reward);
        addScore(250);
        audio.playPuzzleSolve();
        spawnBurst(puzzle.x, puzzle.y - 8, "#f4c95d", 24);
        setPuzzleOpen(false);
        clueBanner.title = "Puzzle Solved: Bonus Clue Found!";
        clueBanner.text = `${puzzle.reward.icon} ${puzzle.reward.type}: ${puzzle.reward.clue}`;
        clueBanner.timer = 5.5;
        updateClueCounter();
      } else if (puzzleFeedbackEl) {
        audio.playWrong();
        puzzleFeedbackEl.textContent = "The stones rumble softly—try another combination.";
      }
    });
  }

  function isNearPuzzle() {
    return Math.hypot(player.x - puzzle.x, player.y - puzzle.y) < puzzle.r + 34;
  }

  // Level state (1 = Beginner Island, 2 = Shifting Island)
  let currentLevel = 1;
  let levelCompleted = false;
  let levelFailed = false;
  let coveHintShown = false;
  const LEVEL2_TIME_LIMIT = 90; // seconds
  let level2Timer = LEVEL2_TIME_LIMIT;
  const levelTimerEl = document.getElementById("levelTimer");
  const timeoutModalEl = document.getElementById("timeoutModal");
  const retryLevel2Btn = document.getElementById("retryLevel2Btn");
  const victoryModalEl = document.getElementById("victoryModal");
  const victoryTitleEl = document.getElementById("victoryTitle");
  const playAgainBtn = document.getElementById("playAgainBtn");
  const nextLevelBtn = document.getElementById("nextLevelBtn");

  function updateTimerDisplay() {
    if (!levelTimerEl) return;
    if (currentLevel !== 2) {
      levelTimerEl.style.display = "none";
      return;
    }
    levelTimerEl.style.display = "inline";
    const secs = Math.max(0, Math.ceil(level2Timer));
    const m = String(Math.floor(secs / 60)).padStart(2, "0");
    const s = String(secs % 60).padStart(2, "0");
    levelTimerEl.textContent = `⏱ ${m}:${s}`;
    levelTimerEl.style.color = secs <= 15 ? "#ff6b6b" : secs <= 30 ? "#f4a261" : "#f4c95d";
  }

  // Level 2 dynamic hazards & mechanics
  const shiftingPlatforms = [
    { baseX: 480, y: 268, w: 72, h: 28, amp: 58, speed: 1.25, phase: 0, x: 480, prevX: 480 },
    { baseX: 350, y: 315, w: 62, h: 24, amp: 44, speed: 1.55, phase: 1.6, x: 350, prevX: 350 },
  ];

  // Movable object hiding the Broken Artifact clue in Level 2
  const movableCrate = {
    x: 342,
    y: 196,
    r: 18,
    homeX: 342,
    homeY: 196,
    revealed: false,
  };

  const movingObstacles = [
    { x: 410, y: 225, minX: 300, maxX: 520, speed: 88, dir: 1, r: 16 },
    { x: 560, y: 348, minX: 440, maxX: 650, speed: 105, dir: -1, r: 15 },
  ];

  const changingPathway = {
    x: 446,
    y: 165,
    w: 68,
    h: 50,
    cycle: 5.5,
    open: true,
  };

  function startLevel2() {
    currentLevel = 2;
    levelCompleted = false;
    levelFailed = false;
    level2Timer = LEVEL2_TIME_LIMIT;
    coveHintShown = false;
    movableCrate.x = movableCrate.homeX;
    movableCrate.y = movableCrate.homeY;
    movableCrate.revealed = false;
    if (timeoutModalEl) timeoutModalEl.classList.add("hidden");
    updateTimerDisplay();
    player.x = island.cx - 40;
    player.y = island.cy + 70;
    player.vx = 0;
    player.vy = 0;
    player.state = "idle";
    keys.clear();

    // Update to 4 harder clues in Level 2
    hiddenAreas.length = 0;
    hiddenAreas.push(
      {
        id: "symbol",
        type: "Hidden Symbol",
        icon: "✦",
        x: island.cx,
        y: island.cy - 28,
        r: 44,
        name: "Ancient Obelisk",
        clue: "The inner cipher begins with Moon, then Tide.",
        found: false,
      },
      {
        id: "artifact",
        type: "Broken Artifact",
        icon: "🏺",
        x: 342,
        y: 196,
        r: 34,
        name: "Mossy Stone Circle",
        clue: "A fractured relic bears a glowing Peak glyph.",
        found: false,
      },
      {
        id: "note",
        type: "Mysterious Note",
        icon: "📜",
        x: 604,
        y: 312,
        r: 34,
        name: "Hut Floorboards",
        clue: "Watch the shifting boulders and cross the tide bridge when cyan!",
        found: false,
      },
      {
        id: "footprints",
        type: "Footprints",
        icon: "👣",
        x: 540,
        y: 382,
        r: 32,
        name: "Shoreline Trail",
        clue: "Tracks lead straight toward the Sunken Temple seal.",
        found: false,
      }
    );

    lockedLocations.length = 0;
    lockedLocations.push({
      id: "sunkenTemple",
      name: "Sunken Temple",
      required: ["symbol", "artifact", "note", "footprints"],
      unlocked: false,
      x: 685,
      y: 312,
      w: 62,
      h: 44,
      hint: "Requires: All 4 Level 2 Clues",
    });

    inventory.items = [];
    puzzle.solved = false;
    puzzle.solution = [3, 0, 2]; // ☾ (Moon), ≈ (Tide), ▲ (Peak)
    puzzle.values = [1, 2, 0];
    puzzle.reward = {
      id: "astralRelic",
      type: "Astral Relic",
      icon: "◈",
      name: "Cipher Master",
      clue: "Unlocked in Level 2! The Astral Relic resonates with the Sunken Temple.",
    };

    const subtitle = document.querySelector("#puzzleModal .inventory-subtitle");
    if (subtitle) {
      subtitle.textContent = "“First the Moon, then the Tide, last the Peak.”";
    }
    const hud = document.getElementById("clueHud");
    if (hud) {
      hud.style.gridTemplateColumns = "repeat(4, 1fr)";
    }

    if (victoryModalEl) victoryModalEl.classList.add("hidden");
    clueBanner.title = "Welcome to Level 2!";
    clueBanner.textContent = "Watch out for moving boulders, shifting platforms & changing pathways.";
    clueBanner.timer = 5.0;
    updateClueCounter();
  }

  if (nextLevelBtn) {
    nextLevelBtn.addEventListener("click", startLevel2);
  }
  if (retryLevel2Btn) {
    retryLevel2Btn.addEventListener("click", () => {
      restartedCurrentLevel = true;
      startLevel2();
    });
  }

  function checkLevelCompletion() {
    if (levelCompleted) return;
    const finalLoc = lockedLocations[0];
    if (!finalLoc || !finalLoc.unlocked) return;

    const distToLoc = Math.hypot(player.x - finalLoc.x, player.y - finalLoc.y);
    if (distToLoc < 34) {
      const allCluesFound = hiddenAreas.every((a) => a.found);
      if (allCluesFound && puzzle.solved) {
        levelCompleted = true;
        keys.clear();
        if (!restartedCurrentLevel) {
          addScore(300); // No-restart bonus
        }
        if (currentLevel === 2) {
          addScore(Math.max(0, Math.ceil(level2Timer)) * 10); // Time efficiency bonus
        }
        if (victoryTitleEl) {
          victoryTitleEl.textContent =
            currentLevel === 1 ? "Level 1 Complete!" : "Island Mystery Solved!";
        }
        const victoryScoreEl = document.getElementById("victoryScoreText");
        if (victoryScoreEl) {
          victoryScoreEl.textContent = `Final Score: ${score} pts`;
        }
        if (nextLevelBtn) {
          nextLevelBtn.style.display = currentLevel === 1 ? "inline-flex" : "none";
        }
        if (victoryModalEl) {
          victoryModalEl.classList.remove("hidden");
        }
        audio.playVictory();
        spawnBurst(player.x, player.y - 12, "#f4c95d", 28);
      } else if (!puzzle.solved && !coveHintShown) {
        coveHintShown = true;
        clueBanner.title = "Almost There!";
        clueBanner.text = "Solve the Ancient Rune Dial puzzle to unlock this level's mystery.";
        clueBanner.timer = 4.5;
      }
    }
  }

  function resetLevel1() {
    currentLevel = 1;
    restartedCurrentLevel = true;
    levelCompleted = false;
    levelFailed = false;
    coveHintShown = false;
    updateTimerDisplay();
    if (timeoutModalEl) timeoutModalEl.classList.add("hidden");
    const hud = document.getElementById("clueHud");
    if (hud) hud.style.gridTemplateColumns = "repeat(3, 1fr)";
    player.x = island.cx - 40;
    player.y = island.cy + 55;
    player.vx = 0;
    player.vy = 0;
    player.state = "idle";
    keys.clear();

    hiddenAreas.forEach((a) => {
      a.found = false;
    });
    inventory.items = [];
    puzzle.solved = false;
    puzzle.solution = [0, 1, 2];
    puzzle.values = [1, 3, 2];
    const subtitle = document.querySelector("#puzzleModal .inventory-subtitle");
    if (subtitle) {
      subtitle.textContent = "“First the Tide, then the Star, last the Peak.”";
    }
    lockedLocations.forEach((loc) => {
      loc.unlocked = false;
    });
    clueBanner.timer = 0;
    if (victoryModalEl) victoryModalEl.classList.add("hidden");
    setInventoryOpen(false);
    setPuzzleOpen(false);
    updateClueCounter();
  }

  if (playAgainBtn) {
    playAgainBtn.addEventListener("click", resetLevel1);
  }

  // Lightweight Web Audio API sound engine (zero external assets)
  const audio = {
    ctx: null,
    muted: false,
    ambienceStarted: false,
    ambienceGain: null,
    ensure() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (this.ctx && !this.ambienceStarted && !this.muted) {
        this.startAmbience();
      }
    },
    startAmbience() {
      if (!this.ctx || this.ambienceStarted) return;
      this.ambienceStarted = true;
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 340;

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = 0.035;

      noise.connect(filter);
      filter.connect(this.ambienceGain);
      this.ambienceGain.connect(this.ctx.destination);
      noise.start();
    },
    setMuted(mute) {
      this.muted = mute;
      if (this.ambienceGain && this.ctx) {
        this.ambienceGain.gain.setTargetAtTime(mute ? 0 : 0.035, this.ctx.currentTime, 0.15);
      }
    },
    tone(freq, duration = 0.18, type = "sine", vol = 0.08, delay = 0) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    },
    playStep() {
      this.ensure();
      this.tone(95 + Math.random() * 25, 0.07, "triangle", 0.03);
    },
    playClue() {
      this.ensure();
      this.tone(523.25, 0.22, "sine", 0.08, 0);
      this.tone(659.25, 0.24, "sine", 0.08, 0.08);
      this.tone(783.99, 0.35, "sine", 0.09, 0.16);
    },
    playPuzzleSolve() {
      this.ensure();
      this.tone(392.0, 0.25, "triangle", 0.08, 0);
      this.tone(523.25, 0.28, "triangle", 0.08, 0.1);
      this.tone(659.25, 0.3, "triangle", 0.09, 0.2);
      this.tone(1046.5, 0.45, "sine", 0.1, 0.3);
    },
    playWrong() {
      this.ensure();
      this.tone(180, 0.22, "sawtooth", 0.05, 0);
    },
    playVictory() {
      this.ensure();
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.tone(f, 0.5, "sine", 0.09, i * 0.12);
      });
    },
    playFailure() {
      this.ensure();
      [330, 293.66, 220].forEach((f, i) => {
        this.tone(f, 0.38, "triangle", 0.08, i * 0.18);
      });
    },
  };

  const audioToggleBtn = document.getElementById("audioToggleBtn");
  if (audioToggleBtn) {
    audioToggleBtn.addEventListener("click", () => {
      audio.ensure();
      audio.setMuted(!audio.muted);
      audioToggleBtn.textContent = audio.muted ? "🔇 Muted" : "🔊 Audio";
    });
  }

  // Celebratory sparkle burst particles
  const sparkleParticles = [];
  function spawnBurst(x, y, color = "#f4c95d", count = 16) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
      const speed = 38 + Math.random() * 68;
      sparkleParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        size: 2 + Math.random() * 2.5,
        color,
      });
    }
  }

  // Pause & Restart HUD controls
  let isPaused = false;
  const pauseBtn = document.getElementById("pauseBtn");
  const restartBtn = document.getElementById("restartBtn");

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      if (levelCompleted || levelFailed) return;
      isPaused = !isPaused;
      pauseBtn.textContent = isPaused ? "Resume" : "Pause";
      if (isPaused) keys.clear();
    });
  }
  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      isPaused = false;
      if (pauseBtn) pauseBtn.textContent = "Pause";
      restartedCurrentLevel = true;
      if (currentLevel === 2) {
        startLevel2();
      } else {
        resetLevel1();
      }
    });
  }

  // Scoring system
  let score = 0;
  let restartedCurrentLevel = false;
  const scoreDisplayEl = document.getElementById("scoreDisplay");

  function addScore(points) {
    score += points;
    if (scoreDisplayEl) {
      scoreDisplayEl.textContent = `Score: ${score}`;
    }
  }

  // Active clue banner state
  const clueBanner = {
    title: "",
    text: "",
    timer: 0,
  };
  const clueCounterEl = document.getElementById("clueCounter");
  const clueHudEl = document.getElementById("clueHud");
  const inventoryModalEl = document.getElementById("inventoryModal");
  const inventoryToggleBtn = document.getElementById("inventoryToggleBtn");
  const inventoryCloseBtn = document.getElementById("inventoryCloseBtn");
  const inventoryListEl = document.getElementById("inventoryList");
  const inventoryProgressTextEl = document.getElementById("inventoryProgressText");
  const inventoryProgressFillEl = document.getElementById("inventoryProgressFill");

  function renderInventory() {
    if (!inventoryListEl) return;
    const { found, total, percent } = inventory.getProgress();
    if (inventoryProgressTextEl) {
      inventoryProgressTextEl.textContent =
        found === total
          ? `All ${total} clues discovered (100%) — Mystery Ready!`
          : `${found} of ${total} clues discovered (${percent}%)`;
    }
    if (inventoryProgressFillEl) {
      inventoryProgressFillEl.style.width = `${percent}%`;
    }

    inventoryListEl.innerHTML = hiddenAreas
      .map((area) => {
        if (area.found) {
          return `
            <li class="inventory-item">
              <span class="inventory-item-icon" aria-hidden="true">${area.icon}</span>
              <div>
                <div class="inventory-item-title">${area.type} · ${area.name}</div>
                <div class="inventory-item-desc">${area.clue}</div>
              </div>
            </li>`;
        }
        return `
          <li class="inventory-item locked">
            <span class="inventory-item-icon" aria-hidden="true">?</span>
            <div>
              <div class="inventory-item-title">Undiscovered Clue</div>
              <div class="inventory-item-desc">Explore the island and press [E] near suspicious spots.</div>
            </div>
          </li>`;
      })
      .join("");
  }

  function setInventoryOpen(open) {
    inventory.isOpen = open;
    if (inventoryModalEl) {
      inventoryModalEl.classList.toggle("hidden", !open);
    }
    if (open) {
      keys.clear();
      renderInventory();
    }
  }

  if (inventoryToggleBtn) {
    inventoryToggleBtn.addEventListener("click", () => setInventoryOpen(!inventory.isOpen));
  }
  if (inventoryCloseBtn) {
    inventoryCloseBtn.addEventListener("click", () => setInventoryOpen(false));
  }
  if (inventoryModalEl) {
    inventoryModalEl.addEventListener("click", (e) => {
      if (e.target === inventoryModalEl) setInventoryOpen(false);
    });
  }

  function renderClueHud() {
    if (!clueHudEl) return;
    clueHudEl.innerHTML = hiddenAreas
      .map(
        (area) => `
        <div class="clue-slot ${area.found ? "found" : ""}">
          <span class="clue-icon" aria-hidden="true">${area.icon}</span>
          <span class="clue-meta">
            <span class="clue-type">${area.type}</span>
            <span class="clue-status">${area.found ? "Collected" : "Unfound"}</span>
          </span>
        </div>`
      )
      .join("");
  }

  function getNearbyArea() {
    let closest = null;
    let bestDist = Infinity;
    for (const area of hiddenAreas) {
      if (currentLevel === 2 && area.id === "artifact" && !movableCrate.revealed) {
        continue;
      }
      const d = Math.hypot(player.x - area.x, player.y - area.y);
      if (d < area.r + 34 && d < bestDist) {
        bestDist = d;
        closest = area;
      }
    }
    return closest;
  }

  // Level 1: 1 locked location that opens once all 3 clues are collected
  const lockedLocations = [
    {
      id: "sunkenCove",
      name: "Sunken Cove",
      required: ["symbol", "note", "map"],
      unlocked: false,
      x: 685,
      y: 312,
      w: 58,
      h: 42,
      hint: "Requires: Hidden Symbol, Mysterious Note & Ancient Map",
    },
  ];

  function checkLocationUnlocks() {
    for (const loc of lockedLocations) {
      if (loc.unlocked) continue;
      const ready = loc.required.every((reqId) =>
        inventory.items.some((item) => item.id === reqId)
      );
      if (ready) {
        loc.unlocked = true;
        addScore(150);
        clueBanner.title = `Location Unlocked: ${loc.name}!`;
        clueBanner.text = "The ancient seal has faded — the area is now accessible.";
        clueBanner.timer = 5.0;
      }
    }
  }

  function updateClueCounter() {
    checkLocationUnlocks();
    const { found, total } = inventory.getProgress();
    if (clueCounterEl) {
      const { percent } = inventory.getProgress();
      const tag = currentLevel === 1 ? "Level 1" : "Level 2";
      clueCounterEl.textContent =
        found === total
          ? `${tag} · Clues: ${found} / ${total} · ${percent}%`
          : `${tag} · Clues: ${found} / ${total} · ${percent}%`;
    }
    renderClueHud();
    if (inventory.isOpen) {
      renderInventory();
    }
  }

  updateClueCounter();

  const rocks = [
    { x: 405, y: 168, rx: 28, ry: 15, color: "#5e6f73" },
    { x: 432, y: 174, rx: 18, ry: 11, color: "#4e5e62" },
    { x: 562, y: 170, rx: 22, ry: 13, color: "#5c6d70" },
    { x: 196, y: 288, rx: 20, ry: 12, color: "#56686c" },
    { x: 760, y: 295, rx: 24, ry: 13, color: "#526367" },
    { x: 590, y: 392, rx: 16, ry: 9, color: "#68787b" },
    { x: 358, y: 394, rx: 14, ry: 8, color: "#6b7b7e" },
    { x: 722, y: 332, rx: 15, ry: 9, color: "#596a6e" },
  ];

  const bushes = [
    { x: 365, y: 222, r: 15 },
    { x: 382, y: 226, r: 12 },
    { x: 588, y: 218, r: 16 },
    { x: 608, y: 212, r: 12 },
    { x: 288, y: 342, r: 14 },
    { x: 678, y: 342, r: 15 },
    { x: 695, y: 346, r: 11 },
    { x: 446, y: 224, r: 11 },
    { x: 518, y: 226, r: 11 },
  ];

  const beachDetails = [
    { x: 245, y: 352, type: "starfish" },
    { x: 676, y: 386, type: "starfish" },
    { x: 315, y: 405, type: "shell" },
    { x: 625, y: 406, type: "shell" },
    { x: 742, y: 274, type: "shell" },
  ];

  // Mysterious floating fireflies / dust motes
  const fireflies = Array.from({ length: 18 }, (_, i) => ({
    x: island.cx + Math.cos(i * 1.7) * (80 + (i % 5) * 45),
    y: island.cy + Math.sin(i * 2.3) * (50 + (i % 4) * 28),
    baseY: 0,
    size: 1.5 + (i % 3) * 0.8,
    phase: i * 0.9,
    speed: 0.7 + (i % 4) * 0.25,
  }));
  fireflies.forEach((f) => {
    f.baseY = f.y;
  });

  // Ocean wave shimmer lines
  const waves = Array.from({ length: 28 }, (_, i) => ({
    x: (i * 97) % LOGICAL_WIDTH,
    y: ((i * 53) % (LOGICAL_HEIGHT - 40)) + 20,
    len: 28 + (i % 5) * 14,
    phase: i * 0.7,
  }));

  let elapsed = 0;
  let lastTime = performance.now();

  function update(dt) {
    if (isPaused) return;
    elapsed += dt;

    let inputX = 0;
    let inputY = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) inputY -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) inputY += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) inputX -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) inputX += 1;

    const hasInput = inputX !== 0 || inputY !== 0;

    // Cancel investigate if player starts moving
    if (player.state === "investigating") {
      player.investigateTimer -= dt;
      if (player.investigateTimer <= 0 || hasInput) {
        player.state = hasInput ? "walking" : "idle";
      }
    }

    // Smooth acceleration & deceleration
    if (player.state !== "investigating" && hasInput) {
      const length = Math.hypot(inputX, inputY);
      inputX /= length;
      inputY /= length;

      player.vx += inputX * player.accel * dt;
      player.vy += inputY * player.accel * dt;

      if (inputX !== 0) {
        player.facing = inputX > 0 ? 1 : -1;
      }
    } else {
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 0) {
        const drop = player.friction * dt;
        const scale = Math.max(0, speed - drop) / speed;
        player.vx *= scale;
        player.vy *= scale;
      }
    }

    // Clamp max speed
    const currentSpeed = Math.hypot(player.vx, player.vy);
    if (currentSpeed > player.maxSpeed) {
      const clamp = player.maxSpeed / currentSpeed;
      player.vx *= clamp;
      player.vy *= clamp;
    }

    // Apply movement & resolve collisions
    const nextX = player.x + player.vx * dt;
    const nextY = player.y + player.vy * dt;
    player.x = nextX;
    player.y = nextY;

    resolveCollisions();

    // Keep inside walkable island ellipse
    const normX = (player.x - island.cx) / (island.rx - 32);
    const normY = (player.y - island.cy) / (island.ry - 26);
    const dist = Math.hypot(normX, normY);

    if (dist > 1) {
      player.x = island.cx + (normX / dist) * (island.rx - 32);
      player.y = island.cy + (normY / dist) * (island.ry - 26);
    }

    // Update animation state & timers
    if (player.state !== "investigating") {
      if (currentSpeed > 12) {
        player.state = "walking";
        player.walkTime += dt * (7 + (currentSpeed / player.maxSpeed) * 5);

        player.stepDustTimer -= dt;
        if (player.stepDustTimer <= 0) {
          player.stepDustTimer = 0.14;
          audio.playStep();
          dustParticles.push({
            x: player.x - player.facing * 4 + (Math.random() - 0.5) * 6,
            y: player.y + 4,
            vx: (Math.random() - 0.5) * 14,
            vy: -10 - Math.random() * 10,
            life: 0.45,
            maxLife: 0.45,
            size: 2.5 + Math.random() * 2,
          });
        }
      } else {
        player.state = "idle";
        player.idleTime += dt;
      }
    }

    // Update sparkle burst particles
    for (let i = sparkleParticles.length - 1; i >= 0; i--) {
      const sp = sparkleParticles[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 45 * dt;
      sp.life -= dt;
      if (sp.life <= 0) sparkleParticles.splice(i, 1);
    }

    // Update footstep dust particles
    for (let i = dustParticles.length - 1; i >= 0; i--) {
      const p = dustParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        dustParticles.splice(i, 1);
      }
    }

    for (const f of fireflies) {
      f.y = f.baseY + Math.sin(elapsed * f.speed + f.phase) * 10;
      f.x += Math.cos(elapsed * 0.4 + f.phase) * 6 * dt;
    }

    if (clueBanner.timer > 0) {
      clueBanner.timer = Math.max(0, clueBanner.timer - dt);
    }

    // Update Level 2 dynamic mechanics & countdown timer
    if (currentLevel === 2) {
      if (!levelCompleted && !levelFailed) {
        level2Timer = Math.max(0, level2Timer - dt);
        updateTimerDisplay();
        if (level2Timer <= 0) {
          levelFailed = true;
          keys.clear();
          audio.playFailure();
          setInventoryOpen(false);
          setPuzzleOpen(false);
          if (timeoutModalEl) timeoutModalEl.classList.remove("hidden");
        }
      }
      for (const p of shiftingPlatforms) {
        p.prevX = p.x;
        p.x = p.baseX + Math.sin(elapsed * p.speed + p.phase) * p.amp;
        const deltaX = p.x - p.prevX;

        // Carry the player along when standing on a shifting stone platform
        const onPlatform =
          Math.abs(player.x - p.prevX) <= p.w * 0.5 &&
          Math.abs(player.y - p.y) <= p.h * 0.5 + 4;
        if (onPlatform) {
          player.x += deltaX;
        }
      }

      for (const obs of movingObstacles) {
        obs.x += obs.speed * obs.dir * dt;
        if (obs.x > obs.maxX) {
          obs.x = obs.maxX;
          obs.dir = -1;
        } else if (obs.x < obs.minX) {
          obs.x = obs.minX;
          obs.dir = 1;
        }

        // Gentle knockback if player touches a moving boulder
        const d = Math.hypot(player.x - obs.x, player.y - obs.y);
        if (d < obs.r + player.radius * 0.75 && d > 0.001) {
          const push = obs.r + player.radius * 0.75 - d + 4;
          player.x += ((player.x - obs.x) / d) * push;
          player.y += ((player.y - obs.y) / d) * push;
        }
      }

      changingPathway.open = Math.floor(elapsed / changingPathway.cycle) % 2 === 0;

      // Pushable heavy crate hiding the Broken Artifact clue
      const cdx = movableCrate.x - player.x;
      const cdy = movableCrate.y - player.y;
      const cdist = Math.hypot(cdx, cdy);
      const minPush = movableCrate.r + player.radius * 0.75;
      if (cdist < minPush && cdist > 0.001) {
        const push = (minPush - cdist) * 0.55;
        movableCrate.x += (cdx / cdist) * push;
        movableCrate.y += (cdy / cdist) * push;
        player.x -= (cdx / cdist) * (minPush - cdist - push);
        player.y -= (cdy / cdist) * (minPush - cdist - push);
      }
      movableCrate.revealed =
        Math.hypot(movableCrate.x - movableCrate.homeX, movableCrate.y - movableCrate.homeY) > 22;
    }

    checkLevelCompletion();
  }

  // Build solid colliders from environmental props
  const circleColliders = [
    ...palms.map((p) => ({ x: p.x, y: p.y - 2, r: 10 * p.scale })),
    ...forestTrees.map((t) => ({ x: t.x, y: t.y - 2, r: 11 * t.scale })),
    ...rocks.map((r) => ({ x: r.x, y: r.y, r: Math.max(r.rx, r.ry) * 0.78 })),
  ];

  const rectColliders = [
    // Abandoned huts (solid wall footprints)
    ...huts.map((h) => ({ x: h.x - 30, y: h.y - 16, w: 60, h: 28 })),
    // Ancient obelisk pedestal
    { x: island.cx - 24, y: island.cy - 34, w: 48, h: 18 },
  ];

  function resolveCollisions() {
    const pr = player.radius * 0.75; // Player foot collision radius

    for (let pass = 0; pass < 2; pass++) {
      // Circle vs Circle (trees & rocks)
      for (const c of circleColliders) {
        const dx = player.x - c.x;
        const dy = player.y - c.y;
        const minDist = pr + c.r;
        const dist = Math.hypot(dx, dy);

        if (dist < minDist && dist > 0.0001) {
          const push = minDist - dist;
          player.x += (dx / dist) * push;
          player.y += (dy / dist) * push;
        }
      }

      // Circle vs AABB (huts, obelisk, locked location gates & closed Level 2 pathways)
      const activeRects = [
        ...rectColliders,
        ...lockedLocations
          .filter((loc) => !loc.unlocked)
          .map((loc) => ({
            x: loc.x - loc.w * 0.5,
            y: loc.y - loc.h * 0.5,
            w: loc.w,
            h: loc.h,
          })),
      ];

      if (currentLevel === 2 && !changingPathway.open) {
        activeRects.push({
          x: changingPathway.x,
          y: changingPathway.y,
          w: changingPathway.w,
          h: changingPathway.h,
        });
      }

      for (const rect of activeRects) {
        const closestX = Math.max(rect.x, Math.min(player.x, rect.x + rect.w));
        const closestY = Math.max(rect.y, Math.min(player.y, rect.y + rect.h));
        const dx = player.x - closestX;
        const dy = player.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < pr * pr) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = pr - dist;
            player.x += (dx / dist) * push;
            player.y += (dy / dist) * push;
          } else {
            // Inside rect fallback: push out along nearest vertical edge
            const distTop = Math.abs(player.y - rect.y);
            const distBottom = Math.abs(rect.y + rect.h - player.y);
            player.y = distTop < distBottom ? rect.y - pr : rect.y + rect.h + pr;
          }
        }
      }
    }
  }

  function drawOcean() {
    const grad = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    grad.addColorStop(0, "#0b3d59");
    grad.addColorStop(0.5, "#0e4f6e");
    grad.addColorStop(1, "#082f46");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    // Subtle animated wave crests
    ctx.strokeStyle = "rgba(145, 224, 239, 0.22)";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";

    for (const w of waves) {
      const drift = Math.sin(elapsed * 0.8 + w.phase) * 12;
      const wx = w.x + drift;
      ctx.beginPath();
      ctx.moveTo(wx, w.y);
      ctx.quadraticCurveTo(wx + w.len * 0.5, w.y - 3, wx + w.len, w.y);
      ctx.stroke();
    }
  }

  function drawIsland() {
    const { cx, cy, rx, ry } = island;
    const foamPulse = Math.sin(elapsed * 1.6) * 6;

    // Shallow turquoise lagoon
    ctx.fillStyle = "rgba(38, 166, 179, 0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 6, rx + 58 + foamPulse, ry + 42 + foamPulse * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated seafoam ring
    ctx.strokeStyle = "rgba(220, 250, 252, 0.45)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, rx + 22 + foamPulse * 0.8, ry + 18 + foamPulse * 0.4, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Warm sandy beach
    const sandGrad = ctx.createRadialGradient(cx, cy - 10, 40, cx, cy, rx + 12);
    sandGrad.addColorStop(0, "#f0d399");
    sandGrad.addColorStop(0.75, "#e2be79");
    sandGrad.addColorStop(1, "#c9a059");
    ctx.fillStyle = sandGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Lush inner jungle grass
    const grassGrad = ctx.createRadialGradient(cx - 20, cy - 25, 30, cx, cy - 4, rx - 38);
    grassGrad.addColorStop(0, "#5ca156");
    grassGrad.addColorStop(0.7, "#3f7d44");
    grassGrad.addColorStop(1, "#2f6138");
    ctx.fillStyle = grassGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 6, rx - 40, ry - 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Worn dirt clearing path leading from the dock toward the ancient ruin & huts
    ctx.fillStyle = "rgba(209, 178, 122, 0.48)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 46, 32, 72, 0.08, 0, Math.PI * 2);
    ctx.fill();

    // Central ruin clearing
    ctx.beginPath();
    ctx.ellipse(cx, cy - 10, 62, 38, 0, 0, Math.PI * 2);
    ctx.fill();

    // Side footpaths to the abandoned huts
    ctx.save();
    ctx.strokeStyle = "rgba(209, 178, 122, 0.36)";
    ctx.lineWidth = 22;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx - 28, cy + 12);
    ctx.quadraticCurveTo(cx - 95, cy + 28, 330, 312);
    ctx.moveTo(cx + 28, cy + 6);
    ctx.quadraticCurveTo(cx + 98, cy + 12, 635, 298);
    ctx.stroke();
    ctx.restore();

    // Small beach details (shells & starfish)
    for (const d of beachDetails) {
      if (d.type === "starfish") {
        ctx.fillStyle = "#e06c55";
        ctx.beginPath();
        ctx.arc(d.x, d.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#f4977b";
        ctx.beginPath();
        ctx.arc(d.x - 1, d.y - 1, 2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#f7ead0";
        ctx.beginPath();
        ctx.ellipse(d.x, d.y, 4, 2.5, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawHiddenAreas() {
    // Mossy stone circle in the forest clearing
    ctx.save();
    ctx.strokeStyle = "rgba(125, 168, 152, 0.45)";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.ellipse(342, 196, 22, 12, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.fillStyle = "#6b7e78";
      ctx.beginPath();
      ctx.arc(342 + Math.cos(a) * 20, 196 + Math.sin(a) * 10, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Half-buried weathered crate on the west beach
    ctx.save();
    ctx.translate(238, 324);
    ctx.rotate(-0.18);
    ctx.fillStyle = "#6e4e32";
    ctx.fillRect(-11, -7, 22, 14);
    ctx.strokeStyle = "#47301d";
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -7, 22, 14);
    ctx.beginPath();
    ctx.moveTo(-11, 0);
    ctx.lineTo(11, 0);
    ctx.stroke();
    ctx.restore();

    // Footprints trail on the south-east sandy beach
    ctx.save();
    ctx.fillStyle = "rgba(128, 92, 50, 0.55)";
    const prints = [
      { x: 526, y: 396, r: -0.35 },
      { x: 536, y: 386, r: -0.2 },
      { x: 544, y: 376, r: -0.3 },
      { x: 554, y: 367, r: -0.15 },
    ];
    for (const p of prints) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.beginPath();
      ctx.ellipse(0, 0, 3.2, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Mysterious note tucked near the east hut floorboards
    ctx.save();
    ctx.translate(604, 312);
    ctx.rotate(0.22);
    ctx.fillStyle = "#f2e2b8";
    ctx.fillRect(-7, -5, 14, 10);
    ctx.strokeStyle = "#8c6d42";
    ctx.lineWidth = 1;
    ctx.strokeRect(-7, -5, 14, 10);
    ctx.restore();

    // Broken artifact shard in the mossy stone circle
    ctx.save();
    ctx.translate(342, 196);
    ctx.fillStyle = "#b87a52";
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.lineTo(-2, -6);
    ctx.lineTo(7, -2);
    ctx.lineTo(4, 5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Ancient Rune Dial puzzle pedestal
    ctx.save();
    ctx.translate(puzzle.x, puzzle.y);
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 8, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = puzzle.solved ? "#4f6b64" : "#5e6d70";
    ctx.beginPath();
    ctx.ellipse(0, 0, 19, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = puzzle.solved
      ? "rgba(244, 201, 93, 0.9)"
      : `rgba(116, 240, 224, ${0.5 + Math.sin(elapsed * 3) * 0.25})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = puzzle.solved ? "#f4c95d" : "#b8fff5";
    ctx.font = "700 12px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(puzzle.solved ? "☼" : "≈✦▲", 0, 0.5);
    ctx.restore();

    // Draw locked/unlocked location gates & seals
    for (const loc of lockedLocations) {
      ctx.save();
      if (!loc.unlocked) {
        const pulse = 0.5 + 0.3 * Math.sin(elapsed * 3.0);
        // Translucent magical/wooden barrier
        ctx.fillStyle = `rgba(30, 58, 72, ${0.48 + pulse * 0.14})`;
        ctx.strokeStyle = `rgba(244, 162, 97, ${0.65 + pulse * 0.25})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(loc.x - loc.w * 0.5, loc.y - loc.h * 0.5, loc.w, loc.h, 8);
        ctx.fill();
        ctx.stroke();

        // Lock label
        ctx.fillStyle = "#ffd6a5";
        ctx.font = "700 11px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`🔒 ${loc.name}`, loc.x, loc.y);

        // Show unlock hint when player is nearby
        const dist = Math.hypot(player.x - loc.x, player.y - loc.y);
        if (dist < 88) {
          ctx.font = "600 11px 'Segoe UI', system-ui, sans-serif";
          const tw = ctx.measureText(loc.hint).width;
          ctx.fillStyle = "rgba(8, 25, 36, 0.9)";
          ctx.beginPath();
          ctx.roundRect(loc.x - tw * 0.5 - 8, loc.y - loc.h * 0.5 - 26, tw + 16, 20, 5);
          ctx.fill();
          ctx.fillStyle = "#f4c95d";
          ctx.fillText(loc.hint, loc.x, loc.y - loc.h * 0.5 - 16);
        }
      } else {
        // Unlocked glowing sanctuary marker
        const glow = 0.35 + 0.25 * Math.sin(elapsed * 2.6);
        ctx.strokeStyle = `rgba(116, 240, 224, ${glow})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.ellipse(loc.x, loc.y, loc.w * 0.48, loc.h * 0.48, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = `rgba(159, 247, 236, ${glow + 0.25})`;
        ctx.font = "600 10.5px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`✨ ${loc.name} Open`, loc.x, loc.y + 3);
      }
      ctx.restore();
    }

    // Subtle shimmering mystery glint on each hidden investigation area
    const nearby = getNearbyArea();
    for (const area of hiddenAreas) {
      const isNear = nearby === area;
      const pulse = 0.45 + 0.4 * Math.sin(elapsed * 3.2 + area.x * 0.05);
      const ringColor = area.found ? "244, 201, 93" : "116, 240, 224";

      if (isNear) {
        ctx.save();
        ctx.strokeStyle = `rgba(${ringColor}, ${0.4 + pulse * 0.45})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(area.x, area.y + 4, area.r * 0.65, area.r * 0.34, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Tiny sparkle glint (golden once found, cyan while undiscovered)
      const sx = area.x + Math.sin(elapsed * 1.8 + area.y) * 5;
      const sy = area.y - 4 + Math.cos(elapsed * 2.1 + area.x) * 3;
      ctx.fillStyle = area.found
        ? `rgba(244, 201, 93, ${isNear ? 0.9 : 0.45})`
        : `rgba(180, 255, 244, ${isNear ? 0.95 : pulse * 0.7})`;
      ctx.beginPath();
      ctx.arc(sx, sy, isNear ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawClueUI() {
    // Floating prompt above Rune Dial puzzle
    if (isNearPuzzle() && !puzzle.isOpen && player.state !== "investigating") {
      const py = puzzle.y - 34 + Math.sin(elapsed * 4) * 2.5;
      const label = puzzle.solved ? "[E] Rune Dial (Solved)" : "[E] Solve Rune Puzzle";
      ctx.save();
      ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
      const tw = ctx.measureText(label).width;
      const bw = tw + 18;
      ctx.fillStyle = "rgba(8, 28, 38, 0.88)";
      ctx.strokeStyle = puzzle.solved
        ? "rgba(244, 201, 93, 0.7)"
        : "rgba(116, 240, 224, 0.8)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(puzzle.x - bw * 0.5, py - 12, bw, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = puzzle.solved ? "#f4c95d" : "#b8fff5";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, puzzle.x, py + 0.5);
      ctx.restore();
    }

    // Floating "[E] Investigate" prompt above nearby suspicious object
    const nearby = getNearbyArea();
    if (nearby && player.state !== "investigating") {
      const px = nearby.x;
      const py = nearby.y - 46 + Math.sin(elapsed * 4) * 2.5;
      const label = nearby.found ? `[E] Review ${nearby.name}` : `[E] Investigate`;

      ctx.save();
      ctx.font = "600 12px 'Segoe UI', system-ui, sans-serif";
      const tw = ctx.measureText(label).width;
      const bw = tw + 18;
      const bh = 24;

      ctx.fillStyle = "rgba(8, 28, 38, 0.88)";
      ctx.strokeStyle = nearby.found
        ? "rgba(244, 201, 93, 0.7)"
        : "rgba(116, 240, 224, 0.75)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(px - bw * 0.5, py - bh * 0.5, bw, bh, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = nearby.found ? "#f4c95d" : "#b8fff5";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, px, py + 0.5);
      ctx.restore();
    }

    // Active clue discovery banner at bottom of canvas
    if (clueBanner.timer > 0) {
      const alpha = Math.min(1, clueBanner.timer / 0.5);
      const bw = 540;
      const bh = 62;
      const bx = (LOGICAL_WIDTH - bw) * 0.5;
      const by = LOGICAL_HEIGHT - bh - 18;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(7, 25, 35, 0.92)";
      ctx.strokeStyle = "rgba(244, 201, 93, 0.75)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.fillStyle = "#f4c95d";
      ctx.font = "700 13px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(clueBanner.title, LOGICAL_WIDTH * 0.5, by + 22);

      ctx.fillStyle = "#e9f5f3";
      ctx.font = "400 12.5px 'Segoe UI', system-ui, sans-serif";
      ctx.fillText(clueBanner.text, LOGICAL_WIDTH * 0.5, by + 44);
      ctx.restore();
    }
  }

  function drawAbandonedHut(hut) {
    ctx.save();
    ctx.translate(hut.x, hut.y);
    if (hut.flip) ctx.scale(-1, 1);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 14, 42, 16, 0, 0, Math.PI * 2);
    ctx.fill();

    // Weathered wooden walls
    ctx.fillStyle = "#7d5939";
    ctx.fillRect(-30, -24, 60, 36);
    ctx.fillStyle = "#69482d";
    for (let x = -22; x < 30; x += 10) {
      ctx.fillRect(x, -24, 2, 36);
    }

    // Dark doorway
    ctx.fillStyle = "#241911";
    ctx.beginPath();
    ctx.roundRect(-9, -8, 18, 20, [4, 4, 0, 0]);
    ctx.fill();

    // Cracked window
    ctx.fillStyle = "#2c2218";
    ctx.fillRect(14, -15, 10, 10);
    ctx.strokeStyle = "#4d3522";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, -15, 10, 10);

    // Slanted thatch roof
    ctx.fillStyle = "#9c7e44";
    ctx.beginPath();
    ctx.moveTo(-40, -18);
    ctx.lineTo(0, -48);
    ctx.lineTo(40, -18);
    ctx.closePath();
    ctx.fill();

    // Roof moss patches & highlight
    ctx.fillStyle = "#b59656";
    ctx.beginPath();
    ctx.moveTo(-4, -45);
    ctx.lineTo(36, -20);
    ctx.lineTo(4, -20);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "rgba(56, 110, 58, 0.55)";
    ctx.beginPath();
    ctx.ellipse(-16, -26, 10, 5, -0.35, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawForestTree(tree) {
    const sway = Math.sin(elapsed * 1.1 + tree.phase) * 2.5;
    ctx.save();
    ctx.translate(tree.x, tree.y);
    ctx.scale(tree.scale, tree.scale);

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.beginPath();
    ctx.ellipse(4, 6, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.fillStyle = "#5c3e28";
    ctx.fillRect(-5, -24, 10, 28);

    // Layered leafy canopy
    ctx.fillStyle = tree.tint;
    ctx.beginPath();
    ctx.arc(sway * 0.4 - 12, -30, 16, 0, Math.PI * 2);
    ctx.arc(sway * 0.4 + 12, -30, 16, 0, Math.PI * 2);
    ctx.arc(sway * 0.6, -42, 19, 0, Math.PI * 2);
    ctx.fill();

    // Top highlight
    ctx.fillStyle = "rgba(130, 198, 120, 0.28)";
    ctx.beginPath();
    ctx.arc(sway * 0.6 - 5, -47, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawDock() {
    const x = island.cx - 32;
    const y = island.cy + island.ry - 24;

    // Dock posts
    ctx.fillStyle = "#4d3524";
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(x + 4, y + i * 22, 7, 18);
      ctx.fillRect(x + 53, y + i * 22, 7, 18);
    }

    // Wooden planks
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#8c623d" : "#7b5433";
      ctx.fillRect(x, y + i * 11, 64, 9);
    }
  }

  function drawAncientObelisk() {
    const ox = island.cx;
    const oy = island.cy - 28;
    const glow = 0.55 + Math.sin(elapsed * 2.2) * 0.25;

    // Stone base shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(ox, oy + 14, 34, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Base pedestal
    ctx.fillStyle = "#6c7a7c";
    ctx.fillRect(ox - 24, oy - 2, 48, 16);
    ctx.fillStyle = "#8a999b";
    ctx.fillRect(ox - 20, oy - 8, 40, 8);

    // Tall obelisk shaft
    ctx.fillStyle = "#7a898b";
    ctx.beginPath();
    ctx.moveTo(ox - 13, oy - 8);
    ctx.lineTo(ox - 9, oy - 64);
    ctx.lineTo(ox, oy - 78);
    ctx.lineTo(ox + 9, oy - 64);
    ctx.lineTo(ox + 13, oy - 8);
    ctx.closePath();
    ctx.fill();

    // Side highlight
    ctx.fillStyle = "#95a5a8";
    ctx.beginPath();
    ctx.moveTo(ox, oy - 78);
    ctx.lineTo(ox + 9, oy - 64);
    ctx.lineTo(ox + 13, oy - 8);
    ctx.lineTo(ox, oy - 8);
    ctx.closePath();
    ctx.fill();

    // Glowing carved mystery rune
    ctx.save();
    ctx.strokeStyle = `rgba(116, 240, 224, ${glow})`;
    ctx.lineWidth = 2.5;
    ctx.shadowColor = "#4cead7";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(ox, oy - 56);
    ctx.lineTo(ox + 5, oy - 44);
    ctx.lineTo(ox, oy - 32);
    ctx.lineTo(ox - 5, oy - 44);
    ctx.closePath();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(ox, oy - 32);
    ctx.lineTo(ox, oy - 18);
    ctx.stroke();
    ctx.restore();
  }

  function drawRocksAndBushes() {
    for (const r of rocks) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.beginPath();
      ctx.ellipse(r.x, r.y + r.ry * 0.45, r.rx, r.ry * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = r.color;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.rx, r.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
      ctx.beginPath();
      ctx.ellipse(r.x - r.rx * 0.22, r.y - r.ry * 0.28, r.rx * 0.45, r.ry * 0.35, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const b of bushes) {
      ctx.fillStyle = "#224a2a";
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#39733f";
      ctx.beginPath();
      ctx.arc(b.x - 3, b.y - 3, b.r * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPalmTree(palm) {
    const sway = Math.sin(elapsed * 1.4 + palm.phase) * 4;
    ctx.save();
    ctx.translate(palm.x, palm.y);
    ctx.scale(palm.scale, palm.scale);

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
    ctx.beginPath();
    ctx.ellipse(12, 4, 24, 9, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Trunk
    ctx.strokeStyle = "#7a5436";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-8, -32, sway * 0.5, -58);
    ctx.stroke();

    // Fronds
    const topX = sway * 0.5;
    const topY = -58;
    const angles = [-2.5, -1.9, -1.1, -0.4, 0.35, 2.7];

    for (const angle of angles) {
      const len = 34;
      const fx = topX + Math.cos(angle) * len + sway * 0.3;
      const fy = topY + Math.sin(angle) * len + 10;

      ctx.strokeStyle = "#2e7d3b";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(angle) * (len * 0.5),
        topY + Math.sin(angle) * (len * 0.5) - 10,
        fx,
        fy
      );
      ctx.stroke();

      ctx.strokeStyle = "#4fa353";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(
        topX + Math.cos(angle) * (len * 0.5),
        topY + Math.sin(angle) * (len * 0.5) - 10,
        fx,
        fy
      );
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawPlayer() {
    const { x, y, facing, state, walkTime, idleTime } = player;

    // Draw footstep dust behind the character
    for (const p of dustParticles) {
      const alpha = (p.life / p.maxLife) * 0.45;
      ctx.fillStyle = `rgba(235, 220, 185, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.2 - p.life / p.maxLife * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    const isWalking = state === "walking";
    const isInvestigating = state === "investigating";

    const bob = isWalking
      ? Math.abs(Math.sin(walkTime)) * 3.8
      : isInvestigating
      ? -3.5 + Math.sin(elapsed * 5) * 0.8
      : Math.sin(idleTime * 2.6) * 1.4;

    const lean = isWalking
      ? facing * 0.08
      : isInvestigating
      ? facing * 0.22
      : 0;

    // Blink occasionally while idle
    const blinking = state === "idle" && Math.sin(idleTime * 1.3) > 0.985;

    ctx.save();
    ctx.translate(x, y);

    // Pulsing inspection ring on the ground when investigating
    if (isInvestigating) {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7);
      const ringX = facing * 26;
      const ringY = 4;
      ctx.save();
      ctx.strokeStyle = `rgba(116, 240, 224, ${0.45 + pulse * 0.4})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(ringX, ringY, 14 + pulse * 6, 6 + pulse * 2.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 6, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Character body offset by bob and lean
    ctx.translate(0, -bob);
    ctx.rotate(lean);

    // Legs / boots
    const legSwing = isWalking ? Math.sin(walkTime) * 4.5 : 0;
    ctx.fillStyle = "#3a291f";
    ctx.fillRect(-7 + legSwing * 0.5, -2, 5, 8);
    ctx.fillRect(2 - legSwing * 0.5, -2, 5, 8);

    // Back arm
    const armSwing = isWalking ? -Math.sin(walkTime) * 5 : 0;
    ctx.fillStyle = "#b85532";
    ctx.beginPath();
    ctx.roundRect(-facing * 11, -18 + armSwing * 0.4, 5, 11, 2.5);
    ctx.fill();

    // Explorer coat
    ctx.fillStyle = "#d96b43";
    ctx.beginPath();
    ctx.roundRect(-10, -22, 20, 22, 6);
    ctx.fill();

    // Scarf accent with gentle idle sway
    const scarfTail = Math.sin(elapsed * (isWalking ? 9 : 2.8)) * 2.5;
    ctx.fillStyle = "#f4c95d";
    ctx.fillRect(-9, -20, 18, 4);
    ctx.beginPath();
    ctx.moveTo(-facing * 6, -18);
    ctx.lineTo(-facing * 14, -13 + scarfTail);
    ctx.lineTo(-facing * 12, -9 + scarfTail);
    ctx.lineTo(-facing * 4, -16);
    ctx.closePath();
    ctx.fill();

    // Head
    ctx.fillStyle = "#f2cfb1";
    ctx.beginPath();
    ctx.arc(0, -28, 9, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = "#1e2a2e";
    if (blinking) {
      ctx.fillRect(facing * 3 - 3.5, -29, 3, 1.3);
      ctx.fillRect(facing * 3 + 1.5, -29, 3, 1.3);
    } else {
      ctx.beginPath();
      ctx.arc(facing * 3 - 2, -29, 1.5, 0, Math.PI * 2);
      ctx.arc(facing * 3 + 3, -29, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Explorer hat
    ctx.fillStyle = "#4c3926";
    ctx.beginPath();
    ctx.ellipse(0, -34, 14, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -35, 8, Math.PI, 0);
    ctx.fill();

    // Front arm / Magnifying glass when investigating
    if (isInvestigating) {
      ctx.strokeStyle = "#d96b43";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(facing * 6, -15);
      ctx.lineTo(facing * 19, -8);
      ctx.stroke();

      // Magnifying glass handle
      ctx.strokeStyle = "#5c3d28";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(facing * 19, -8);
      ctx.lineTo(facing * 24, -12);
      ctx.stroke();

      // Magnifying glass lens with glow
      ctx.save();
      ctx.fillStyle = "rgba(130, 248, 236, 0.45)";
      ctx.strokeStyle = "#f4c95d";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#4cead7";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(facing * 27, -15, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = changingPathway.open ? "#b8fff5" : "#ffd6a5";
      ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        changingPathway.open ? "BRIDGE OPEN" : "SEALED",
        changingPathway.x + changingPathway.w * 0.5,
        changingPathway.y + changingPathway.h * 0.5
      );
      ctx.restore();
    } else {
      ctx.fillStyle = "#c45c36";
      ctx.beginPath();
      ctx.roundRect(facing * 6, -18 - armSwing * 0.4, 5, 11, 2.5);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawFirefliesAndAtmosphere() {
    for (const f of fireflies) {
      const alpha = 0.35 + Math.sin(elapsed * 2.5 + f.phase) * 0.3;
      ctx.fillStyle = `rgba(255, 240, 168, ${Math.max(0.1, alpha)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw sparkle burst particles
    for (const sp of sparkleParticles) {
      const alpha = Math.max(0, sp.life / sp.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Subtle atmospheric vignette
    const vignette = ctx.createRadialGradient(
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      LOGICAL_WIDTH * 0.28,
      LOGICAL_WIDTH * 0.5,
      LOGICAL_HEIGHT * 0.5,
      LOGICAL_WIDTH * 0.62
    );
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(1, "rgba(4, 18, 28, 0.42)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }

  function render() {
    drawOcean();
    drawIsland();
    drawDock();
    drawHiddenAreas();
    drawRocksAndBushes();

    // Depth ordering between obelisk, huts, forest trees, palms, and player
    const drawables = [
      { y: island.cy - 28, draw: drawAncientObelisk },
      { y: player.y, draw: drawPlayer },
      ...huts.map((h) => ({ y: h.y, draw: () => drawAbandonedHut(h) })),
      ...forestTrees.map((t) => ({ y: t.y, draw: () => drawForestTree(t) })),
      ...palms.map((p) => ({ y: p.y, draw: () => drawPalmTree(p) })),
    ];
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) {
      item.draw();
    }

    // Level 2 shifting platforms, changing pathways & moving boulders
    if (currentLevel === 2) {
      // Changing pathway gate
      ctx.save();
      if (changingPathway.open) {
        ctx.fillStyle = "rgba(76, 234, 215, 0.22)";
        ctx.strokeStyle = "rgba(116, 240, 224, 0.75)";
      } else {
        ctx.fillStyle = "rgba(217, 107, 67, 0.28)";
        ctx.strokeStyle = "rgba(244, 162, 97, 0.8)";
      }
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(
        changingPathway.x,
        changingPathway.y,
        changingPathway.w,
        changingPathway.h,
        8
      );
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = changingPathway.open ? "#b8fff5" : "#ffd6a5";
      ctx.font = "700 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(
        changingPathway.open ? "BRIDGE OPEN" : "SEALED",
        changingPathway.x + changingPathway.w * 0.5,
        changingPathway.y + changingPathway.h * 0.5
      );
      ctx.restore();

      // Shifting stone platforms
      for (const p of shiftingPlatforms) {
        ctx.save();
        ctx.fillStyle = "#5c7073";
        ctx.strokeStyle = "rgba(116, 240, 224, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect(p.x - p.w * 0.5, p.y - p.h * 0.5, p.w, p.h, 6);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Moving boulder obstacles
      for (const obs of movingObstacles) {
        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
        ctx.beginPath();
        ctx.ellipse(obs.x, obs.y + obs.r * 0.6, obs.r, obs.r * 0.45, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#596366";
        ctx.strokeStyle = "#f4a261";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Movable wooden crate concealing the Broken Artifact
      ctx.save();
      ctx.translate(movableCrate.x, movableCrate.y);
      ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
      ctx.beginPath();
      ctx.ellipse(0, 10, 19, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#8a5a32";
      ctx.strokeStyle = movableCrate.revealed ? "#9ff7ec" : "#f4c95d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-16, -14, 32, 26, 4);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-16, -1);
      ctx.lineTo(16, -1);
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 12);
      ctx.stroke();

      if (!movableCrate.revealed) {
        ctx.fillStyle = "#f4c95d";
        ctx.font = "700 9.5px 'Segoe UI', system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("PUSH", 0, -20);
      }
      ctx.restore();
    }

    drawFirefliesAndAtmosphere();
    drawClueUI();
  }

  function gameLoop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  requestAnimationFrame(gameLoop);
})();
