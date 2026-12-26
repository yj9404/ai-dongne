// svg[data-zoom] 지도를 휠·핀치·드래그·더블클릭·버튼으로 확대/이동한다.
// viewBox만 바꾸고, 점 크기는 확대해도 너무 커지지 않게 r을 줄인다.
type Box = { x: number; y: number; w: number; h: number };
export interface ZoomApi { zoomTo(cx: number, cy: number, k: number, ms?: number): void; reset(ms?: number): void; getBox(): Box; setBox(b: Box): void }

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initZoom(svg: SVGSVGElement): ZoomApi {
  const [x0, y0, W, H] = svg.getAttribute('viewBox')!.split(/\s+/).map(Number);
  const base: Box = { x: x0, y: y0, w: W, h: H };
  const MAXK = Number(svg.dataset.zoomMax || 12);
  let box: Box = { ...base };
  let anim = 0;
  const dots = Array.from(svg.querySelectorAll<SVGCircleElement>('circle[r]'));
  dots.forEach((c) => (c.dataset.r = c.getAttribute('r')!));

  const wrap = document.createElement('div');
  wrap.className = 'zoomwrap';
  svg.parentNode!.insertBefore(wrap, svg);
  wrap.appendChild(svg);
  const ctl = document.createElement('div');
  ctl.className = 'zoomctl';
  ctl.innerHTML = '<button type="button" data-z="in" aria-label="확대">+</button><button type="button" data-z="out" aria-label="축소">−</button><button type="button" data-z="reset" aria-label="처음 크기로">⟲</button>';
  wrap.appendChild(ctl);

  const k = () => base.w / box.w;
  function clamp(b: Box): Box {
    const w = Math.min(base.w, Math.max(base.w / MAXK, b.w));
    const h = w * (base.h / base.w);
    const x = Math.min(base.x + base.w - w, Math.max(base.x, b.x));
    const y = Math.min(base.y + base.h - h, Math.max(base.y, b.y));
    return { x, y, w, h };
  }
  function apply(b: Box) {
    box = clamp(b);
    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    const s = Math.pow(k(), 0.75);
    for (const c of dots) c.setAttribute('r', String(Number(c.dataset.r) / s));
    const z = k() > 1.01;
    wrap.classList.toggle('zoomed', z);
    svg.style.touchAction = z ? 'none' : 'pan-x pan-y';
  }
  function animateTo(b: Box, ms = 320) {
    cancelAnimationFrame(anim);
    const from = { ...box }, to = clamp(b);
    if (reduce || ms <= 0) return apply(to);
    const t0 = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / ms), e = ease(t);
      apply({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
      if (t < 1) anim = requestAnimationFrame(step);
    };
    anim = requestAnimationFrame(step);
  }
  // 화면 좌표 → viewBox 좌표
  function toSvg(cx: number, cy: number) {
    const r = svg.getBoundingClientRect();
    return { x: box.x + ((cx - r.left) / r.width) * box.w, y: box.y + ((cy - r.top) / r.height) * box.h };
  }
  function zoomAt(px: number, py: number, factor: number, ms = 0) {
    const w = box.w / factor, h = box.h / factor;
    const nb = { x: px - (px - box.x) / factor, y: py - (py - box.y) / factor, w, h };
    ms ? animateTo(nb, ms) : apply(nb);
  }
  const api: ZoomApi = {
    zoomTo(cx, cy, kk, ms = 450) { const w = base.w / kk, h = base.h / kk; animateTo({ x: cx - w / 2, y: cy - h / 2, w, h }, ms); },
    reset(ms = 320) { animateTo(base, ms); },
    getBox() { return { ...box }; },
    setBox(b) { cancelAnimationFrame(anim); apply(b); },
  };

  ctl.addEventListener('click', (e) => {
    const z = (e.target as HTMLElement).closest('button')?.dataset.z;
    const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    if (z === 'in') zoomAt(c.x, c.y, 2, 320);
    else if (z === 'out') zoomAt(c.x, c.y, 0.5, 320);
    else if (z === 'reset') api.reset();
  });
  const hint = document.createElement('div');
  hint.className = 'zoomhint';
  hint.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ 누른 채 스크롤하거나 두 손가락으로 확대해요' : 'Ctrl 누른 채 스크롤하거나 두 손가락으로 확대해요';
  wrap.appendChild(hint);
  let hintT = 0;
  svg.addEventListener('wheel', (e) => {
    // 평소 스크롤은 페이지로 넘기고, Ctrl/⌘(트랙패드 핀치 포함)일 때만 확대
    if (!e.ctrlKey && !e.metaKey) { hint.classList.add('on'); clearTimeout(hintT); hintT = window.setTimeout(() => hint.classList.remove('on'), 1200); return; }
    e.preventDefault();
    const p = toSvg(e.clientX, e.clientY);
    zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0022)));
  }, { passive: false });
  svg.addEventListener('dblclick', (e) => { e.preventDefault(); const p = toSvg(e.clientX, e.clientY); zoomAt(p.x, p.y, e.shiftKey ? 0.5 : 2, 320); });

  // 드래그 이동 + 두 손가락 핀치
  const pts = new Map<number, { x: number; y: number }>();
  let moved = 0, last: { d: number; mx: number; my: number } | null = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0; last = null;
  });
  svg.addEventListener('pointermove', (e) => {
    const prev = pts.get(e.pointerId);
    if (!prev) return;
    const r = svg.getBoundingClientRect();
    if (pts.size === 1) {
      const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 4 && k() > 1.01) {
        svg.setPointerCapture(e.pointerId);
        svg.classList.add('dragging');
        apply({ ...box, x: box.x - (dx / r.width) * box.w, y: box.y - (dy / r.height) * box.h });
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    } else if (pts.size === 2) {
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      moved += 10;
      if (last) {
        const p = toSvg(mx, my);
        zoomAt(p.x, p.y, d / last.d);
        apply({ ...box, x: box.x - ((mx - last.mx) / r.width) * box.w, y: box.y - ((my - last.my) / r.height) * box.h });
      }
      last = { d, mx, my };
    }
  });
  let lastTap = { t: 0, x: 0, y: 0 };
  const up = (e: PointerEvent) => {
    pts.delete(e.pointerId); last = null;
    if (!pts.size) svg.classList.remove('dragging');
    // 손가락 두 번 톡톡 = 확대
    if (e.pointerType === 'touch' && moved < 6) {
      const now = performance.now();
      if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        const p = toSvg(e.clientX, e.clientY); zoomAt(p.x, p.y, 2, 320); lastTap.t = 0; moved = 99;
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  // 끌어서 옮긴 뒤에는 링크 클릭으로 치지 않음
  svg.addEventListener('click', (e) => { if (moved > 6) { e.preventDefault(); e.stopPropagation(); } }, true);

  apply(box);
  (svg as any).__zoom = api;
  return api;
}

export function initAllZoom() {
  document.querySelectorAll<SVGSVGElement>('svg[data-zoom]').forEach((s) => { if (!(s as any).__zoom) initZoom(s); });
}
