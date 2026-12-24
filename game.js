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
    }
  }

  window.addEventListener("keydown", (e) => {
    const code = e.code;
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
    { x: 265, y: 215, scale: 1.0, phase: 0.2 },
    { x: 315, y: 178, scale: 0.82, phase: 1.4 },
    { x: 655, y: 185, scale: 0.96, phase: 2.1 },
    { x: 705, y: 245, scale: 0.85, phase: 3.5 },
    { x: 245, y: 345, scale: 0.9, phase: 4.3 },
    { x: 695, y: 350, scale: 1.05, phase: 5.0 },
  ];

  const rocks = [
    { x: 390, y: 168, rx: 28, ry: 15, color: "#5e6f73" },
    { x: 418, y: 174, rx: 18, ry: 11, color: "#4e5e62" },
    { x: 585, y: 170, rx: 22, ry: 13, color: "#5c6d70" },
    { x: 210, y: 285, rx: 20, ry: 12, color: "#56686c" },
    { x: 745, y: 295, rx: 24, ry: 13, color: "#526367" },
    { x: 575, y: 382, rx: 16, ry: 9, color: "#68787b" },
  ];

  const bushes = [
    { x: 340, y: 205, r: 16 },
    { x: 358, y: 210, r: 13 },
    { x: 615, y: 212, r: 17 },
    { x: 635, y: 205, r: 12 },
    { x: 295, y: 335, r: 15 },
    { x: 640, y: 340, r: 16 },
    { x: 658, y: 345, r: 12 },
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

    // Apply movement & keep inside walkable island ellipse
    const nextX = player.x + player.vx * dt;
    const nextY = player.y + player.vy * dt;
    const normX = (nextX - island.cx) / (island.rx - 32);
    const normY = (nextY - island.cy) / (island.ry - 26);
    const dist = Math.hypot(normX, normY);

    if (dist <= 1) {
      player.x = nextX;
      player.y = nextY;
    } else {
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

    // Worn dirt clearing path leading from the dock toward the ancient ruin
    ctx.fillStyle = "rgba(209, 178, 122, 0.45)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 42, 34, 72, 0.08, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx, cy - 10, 56, 36, 0, 0, Math.PI * 2);
    ctx.fill();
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
    drawRocksAndBushes();

    // Simple depth ordering between obelisk, palms, and player
    const drawables = [
      { y: island.cy - 28, draw: drawAncientObelisk },
      { y: player.y, draw: drawPlayer },
      ...palms.map((p) => ({ y: p.y, draw: () => drawPalmTree(p) })),
    ];
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) {
      item.draw();
    }

    drawFirefliesAndAtmosphere();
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
