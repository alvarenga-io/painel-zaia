// js/confetti.js — explosão leve de confetes em canvas para o estado REVEALED
const COLORS = ['#FDC41F', '#F8EECD', '#d56f24', '#184443', '#2a9d8f', '#e63946'];

export function createConfetti(canvas, panelEl) {
  const ctx = canvas.getContext('2d');
  let particles = [];
  let rafId = 0;
  let lastTime = 0;

  function toCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: canvas.width / 2, y: canvas.height / 2 };
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function spawnGroup(originX, originY, count, spreadRad, minSpeed, maxSpeed, baseAngle) {
    for (let i = 0; i < count; i++) {
      const angle = baseAngle + (Math.random() - 0.5) * spreadRad;
      const speed = minSpeed + Math.random() * (maxSpeed - minSpeed);
      particles.push({
        x: originX + (Math.random() - 0.5) * 24,
        y: originY + (Math.random() - 0.5) * 16,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: 8 + Math.random() * 8,
        h: 12 + Math.random() * 10,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        rot: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 10,
        tilt: Math.random() * Math.PI * 2,
        tiltSpeed: 4 + Math.random() * 6,
        life: 0,
        maxLife: 2.5 + Math.random() * 0.5,
      });
    }
  }

  function frame(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const drag = Math.pow(0.985, dt * 60);
    const gravity = 860;

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }

      p.vx *= drag;
      p.vy = p.vy * drag + gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.spin * dt;
      p.tilt += p.tiltSpeed * dt;

      const progress = p.life / p.maxLife;
      const alpha = progress > 0.65 ? Math.max(0, (1 - progress) / 0.35) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.25, Math.abs(Math.cos(p.tilt))));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }

    if (particles.length > 0) {
      rafId = requestAnimationFrame(frame);
    } else {
      rafId = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }

  function burst(cellEl) {
    stop();

    if (cellEl) {
      const cr = cellEl.getBoundingClientRect();
      const origin = toCanvasCoords(cr.left + cr.width / 2, cr.top + cr.height / 2);
      spawnGroup(origin.x, origin.y, 90, Math.PI * 1.4, 280, 780, -Math.PI / 2);
    }

    if (panelEl) {
      const pr = panelEl.getBoundingClientRect();
      const topOrigin = toCanvasCoords(pr.left + pr.width / 2, pr.top + 16);
      spawnGroup(topOrigin.x, topOrigin.y, 45, Math.PI * 1.1, 220, 560, -Math.PI / 2);
    }

    if (particles.length > 0) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    }
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    particles = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  return { burst, stop };
}

