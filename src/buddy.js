// Cute desktop-only Sunny Star Buddy cursor companion (never activates on touch/iPad)

const HOT_SELECTOR = 'button:not(:disabled), select, input, [data-hot], .opt-card, .sent-opt, .word-tile, .wall-card, .story-art-btn';

export function initSunnyBuddy() {
  const cv = document.createElement('canvas');
  cv.className = 'buddy-canvas';
  document.body.appendChild(cv);
  const g = cv.getContext('2d');

  let W = 0, H = 0, dpr = 1;
  function fit() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth;
    H = innerHeight;
    cv.width = W * dpr;
    cv.height = H * dpr;
  }
  fit();
  addEventListener('resize', fit);

  const COLORS = ['#ffb830', '#ff8a3d', '#25a9f5', '#46be2d', '#ff70a6', '#a970ff'];
  const SZ = 60;

  function buildSunSprite(mood) {
    const c = document.createElement('canvas');
    c.width = c.height = SZ * 2;
    const x = c.getContext('2d');
    x.scale(2, 2);
    const cx = SZ / 2, cy = SZ / 2;

    // 8 warm sun rays
    x.fillStyle = '#ff9f1c';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      x.save();
      x.translate(cx + Math.cos(a) * 21, cy + Math.sin(a) * 21);
      x.rotate(a);
      x.beginPath();
      x.ellipse(0, 0, 5.2, 3.2, 0, 0, Math.PI * 2);
      x.fill();
      x.restore();
    }

    // Golden sun body
    const gr = x.createRadialGradient(cx - 5, cy - 5, 2, cx, cy, 17);
    gr.addColorStop(0, '#fff4a8');
    gr.addColorStop(1, '#ffc42e');
    x.fillStyle = gr;
    x.strokeStyle = '#e58e00';
    x.lineWidth = 2.4;
    x.beginPath();
    x.arc(cx, cy, 16, 0, Math.PI * 2);
    x.fill();
    x.stroke();

    // Rosy cheeks
    x.fillStyle = 'rgba(255, 110, 130, 0.55)';
    x.beginPath();
    x.ellipse(cx - 8.5, cy + 3, 3.2, 2.1, 0, 0, Math.PI * 2);
    x.ellipse(cx + 8.5, cy + 3, 3.2, 2.1, 0, 0, Math.PI * 2);
    x.fill();

    // Face expression: 0 happy smile, 1 excited eyes, 2 sleepy
    x.strokeStyle = '#4a3520';
    x.fillStyle = '#4a3520';
    x.lineCap = 'round';
    x.lineWidth = 2;

    if (mood === 1) {
      for (const dx of [-5.2, 5.2]) {
        x.beginPath(); x.arc(cx + dx, cy - 2, 2.6, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#fff';
        x.beginPath(); x.arc(cx + dx + 0.9, cy - 2.9, 1, 0, Math.PI * 2); x.fill();
        x.fillStyle = '#4a3520';
      }
      x.fillStyle = '#ff5c5c';
      x.beginPath();
      x.arc(cx, cy + 3.2, 4.2, 0, Math.PI);
      x.closePath();
      x.fill();
    } else if (mood === 2) {
      for (const dx of [-5.2, 5.2]) {
        x.beginPath(); x.arc(cx + dx, cy - 1.5, 2.6, Math.PI * 0.15, Math.PI * 0.85); x.stroke();
      }
      x.beginPath(); x.arc(cx, cy + 4.2, 2.2, Math.PI * 0.2, Math.PI * 0.8); x.stroke();
    } else {
      for (const dx of [-5.2, 5.2]) {
        x.beginPath(); x.arc(cx + dx, cy - 1, 2.4, Math.PI * 1.15, Math.PI * 1.85); x.stroke();
      }
      x.beginPath(); x.arc(cx, cy + 2.5, 3.8, Math.PI * 0.15, Math.PI * 0.85); x.stroke();
    }
    return c;
  }

  const SPRITES = [buildSunSprite(0), buildSunSprite(1), buildSunSprite(2)];
  let on = false, hot = false, mx = 0, my = 0, bx = 0, by = 0, last = 0, moved = 0, hop = 0, acc = 0, raf = 0;
  const parts = [];

  function drawStar(x, y, r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.48 : r;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
  }

  function addPart(x, y, vx, vy, life, size, kind = 'star') {
    parts.push({
      x, y, vx, vy, t: 0, life, size, kind,
      c: COLORS[(Math.random() * COLORS.length) | 0],
      rot: Math.random() * 6,
      spin: (Math.random() - 0.5) * 0.25,
    });
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(50, now - (last || now));
    last = now;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    const sleep = now - moved > 4500;
    const tx = mx + (sleep ? 58 : 34);
    const ty = my + (sleep ? 14 : 30);
    const k = 1 - Math.pow(sleep ? 0.94 : 0.78, dt / 16);
    bx += (tx - bx) * k;
    by += (ty - by) * k;

    if (sleep && Math.random() < dt / 950) {
      addPart(bx + 14, by - 16, 0.2, -0.45, 1600, 11, 'z');
    }

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.t += dt;
      if (p.t >= p.life) { parts.splice(i, 1); continue; }
      const f = p.t / p.life;
      p.x += p.vx * dt / 16;
      p.y += p.vy * dt / 16;
      p.rot += p.spin * dt / 16;
      if (p.kind === 'z') {
        g.globalAlpha = 1 - f;
        g.fillStyle = '#ff9f1c';
        g.font = `900 ${p.size + f * 7}px sans-serif`;
        g.fillText('z', p.x, p.y);
        continue;
      }
      p.vy += 0.02 * dt / 16;
      p.vx *= 0.98;
      g.globalAlpha = 1 - f;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.fillStyle = p.c;
      drawStar(0, 0, p.size * (1 - f * 0.45));
      g.fill();
      g.restore();
    }
    g.globalAlpha = 1;

    if (on) {
      hop = Math.max(0, hop - dt / 280);
      const bob = sleep ? Math.sin(now / 700) * 1.5 : Math.sin(now / 260) * 2.4;
      const scale = (hot ? 1.18 : 1) * (1 + Math.sin(hop * Math.PI) * 0.25);
      const sz = SZ * scale * 0.85;
      g.save();
      g.translate(bx, by + bob - Math.sin(hop * Math.PI) * 9);
      g.rotate(sleep ? 0.2 : hot ? Math.sin(now / 180) * 0.14 : Math.sin(now / 600) * 0.08);
      if (hot) {
        g.shadowColor = 'rgba(255, 184, 48, 0.85)';
        g.shadowBlur = 18;
      }
      g.drawImage(SPRITES[sleep ? 2 : hot ? 1 : 0], -sz / 2, -sz / 2, sz, sz);
      g.restore();
    }

    if (on || parts.length) raf = requestAnimationFrame(frame);
    else last = 0;
  }

  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || !e.target?.closest) return;
    document.documentElement.classList.add('mouse');
    const isHot = !!e.target.closest(HOT_SELECTOR);
    const d = Math.hypot(e.clientX - mx, e.clientY - my);
    if (!on) { bx = e.clientX + 34; by = e.clientY + 30; acc = 0; }
    else {
      acc += d;
      while (acc > 20) {
        acc -= 20;
        addPart(
          e.clientX + (Math.random() - 0.5) * 10,
          e.clientY + (Math.random() - 0.5) * 10,
          (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 0.8 - 0.2,
          550,
          4 + Math.random() * 4
        );
      }
    }
    mx = e.clientX; my = e.clientY; hot = isHot; on = true; moved = performance.now();
    kick();
  }, { passive: true });

  document.addEventListener('pointerout', e => {
    if (!e.relatedTarget) { on = false; kick(); }
  });

  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse') return;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      const v = 2 + Math.random() * 2;
      addPart(e.clientX, e.clientY, Math.cos(a) * v, Math.sin(a) * v, 520, 5 + Math.random() * 4);
    }
    hop = 1;
    moved = performance.now();
    kick();
  });
}
