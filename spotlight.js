/* Spotlight Card — порт компонента <SpotlightCard /> из React Bits (MIT) на чистый JS.
   Подключение: spotlight(document.querySelectorAll('.card'), { ...настройки }).
   На каждый блок добавляются слои: мягкий свет под контентом и подсветка рамки над ним.
   Один общий обработчик мыши и один requestAnimationFrame на все блоки сразу. */
(() => {
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

  // плавное затухание пятна (как в оригинале): ядро + мягкий хвост
  const falloff = (color, softness) => {
    const soft = clamp(softness, 0, 1);
    const core = (1 - soft) ** 1.5 * 0.85;
    const stop = (alpha, at) =>
      `color-mix(in srgb, ${color} ${(alpha * 100).toFixed(2)}%, transparent) ${(at * 100).toFixed(2)}%`;
    const list = [stop(1, 0)];
    for (let i = 0; i <= 14; i++) {
      const t = core + ((1 - core) * i) / 14;
      const g = (t - core) / (1 - core);
      const smooth = 1 - g * g * (3 - 2 * g);
      const glow = Math.exp(-4.6 * g * g) * (1 - g ** 6);
      list.push(stop(smooth + (glow - smooth) * soft, t));
    }
    return list.join(', ');
  };

  const DEFAULTS = {
    color: '#ffffff',
    intensity: 0.15,   // яркость пятна
    size: 240,         // радиус пятна, px
    softness: 0.7,
    borderGlow: 0.6,   // яркость подсветки рамки
    proximity: 80,     // с какого расстояния до блока свет начинает появляться, px
    smoothing: 0.3,    // насколько плавно свет догоняет курсор
    flare: true        // вспышка при нажатии
  };

  const pointer = { x: 0, y: 0, active: false };
  const cards = [];
  let raf = 0;
  let last = 0;

  const paint = c => {
    const s = c.s;
    const size = s.size * (1 + 0.2 * c.flare);
    const boost = 1 + 0.7 * c.flare;
    const at = `${c.x.toFixed(1)}px ${c.y.toFixed(1)}px`;
    const fill = `radial-gradient(circle ${size.toFixed(1)}px at ${at}, ${c.fill})`;
    const rim = `radial-gradient(circle ${(size * 0.6).toFixed(1)}px at ${at}, ${c.edge})`;
    if (fill !== c.drawnLight) c.light.style.background = c.drawnLight = fill;
    if (rim !== c.drawnEdge) c.rim.style.background = c.drawnEdge = rim;
    c.light.style.opacity = String(Math.min(1, c.presence * s.intensity * boost));
    c.rim.style.opacity = String(Math.min(1, c.presence * s.borderGlow * boost));
  };

  const step = (c, dt) => {
    const s = c.s;
    const rect = c.root.getBoundingClientRect();
    let tx = c.x, ty = c.y, target = 0;
    if (c.focus && c.root.contains(c.focus)) {
      const box = c.focus.getBoundingClientRect();
      tx = box.left + box.width / 2 - rect.left;
      ty = box.top + box.height / 2 - rect.top;
      target = 1;
    } else if (pointer.active) {
      tx = pointer.x - rect.left;
      ty = pointer.y - rect.top;
      const gap = Math.hypot(Math.max(0, -tx, tx - rect.width), Math.max(0, -ty, ty - rect.height));
      if (gap === 0) target = 1;
      else if (s.proximity > 0) target = Math.max(0, 1 - gap / s.proximity) ** 2;
    }
    if (c.presence < 0.02 && target > 0) { c.x = tx; c.y = ty; }
    const follow = s.smoothing === 0 ? 1 : 1 - Math.exp(-dt / (0.015 + s.smoothing * 0.22));
    c.x += (tx - c.x) * follow;
    c.y += (ty - c.y) * follow;
    c.presence += (target - c.presence) * (1 - Math.exp(-dt / (target > c.presence ? 0.1 : 0.32)));
    if (Math.abs(target - c.presence) < 0.002) c.presence = target;
    const press = c.pressed && s.flare ? 1 : 0;
    c.flare += (press - c.flare) * (1 - Math.exp(-dt / (press ? 0.05 : 0.28)));
    if (Math.abs(press - c.flare) < 0.002) c.flare = press;
    paint(c);
    const moving = Math.abs(tx - c.x) > 0.1 || Math.abs(ty - c.y) > 0.1;
    return moving || c.presence !== target || c.flare !== press;
  };

  const tick = now => {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    let busy = false;
    for (const c of cards) if (c.visible && step(c, dt)) busy = true;
    if (busy) raf = requestAnimationFrame(tick);
  };

  const wake = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const visibility = new IntersectionObserver(entries => {
    entries.forEach(e => { const c = cards.find(k => k.root === e.target); if (c) c.visible = e.isIntersecting; });
    wake();
  });

  addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; wake(); }, { passive: true });
  addEventListener('scroll', () => { if (pointer.active) wake(); }, { capture: true, passive: true });
  document.addEventListener('pointerout', e => { if (!e.relatedTarget) { pointer.active = false; wake(); } });
  const release = e => {
    if (e.pointerType !== 'mouse') pointer.active = false;
    cards.forEach(c => { c.pressed = false; });
    wake();
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);

  window.spotlight = (elements, options = {}) => {
    const s = { ...DEFAULTS, ...options };
    const fill = falloff(s.color, s.softness);
    const edge = falloff(s.color, 1);
    elements.forEach(root => {
      root.classList.add('spotlight');
      const light = document.createElement('span');
      light.className = 'spotlight__light';
      light.setAttribute('aria-hidden', 'true');
      const rim = document.createElement('span');
      rim.className = 'spotlight__edge';
      rim.setAttribute('aria-hidden', 'true');
      root.prepend(light);
      root.append(rim);
      const c = { root, light, rim, s, fill, edge, x: 0, y: 0, presence: 0, flare: 0, pressed: false, focus: null, visible: true };
      root.addEventListener('pointerdown', e => {
        pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true;
        c.pressed = true; wake();
      });
      root.addEventListener('focusin', e => {
        if (e.target instanceof Element && e.target.matches(':focus-visible')) { c.focus = e.target; wake(); }
      });
      root.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) { c.focus = null; wake(); } });
      cards.push(c);
      visibility.observe(root);
    });
    wake();
  };
})();
