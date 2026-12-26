// 도착 모션: 본문 블록이 아래→위로 순차 등장(화면 밖은 스크롤로 들어올 때 한 번만),
// .countup 숫자는 0부터 올라가고, 지도 점은 CSS로 순차 팝인. 모션 줄이기 설정이면 아무것도 안 한다.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function countUp(el: HTMLElement, ms = 650) {
  const target = el.dataset.final ?? el.textContent ?? '';
  el.dataset.final = target;
  const m = target.match(/^([^\d]*)([\d,]*\.?\d+)(.*)$/s);
  if (!m || reduce) { el.textContent = target; return; }
  const [, pre, numStr, post] = m;
  const end = Number(numStr.replace(/,/g, ''));
  const dec = (numStr.split('.')[1] || '').length;
  const comma = numStr.includes(',');
  const fmt = (v: number) => { const s = v.toFixed(dec); return comma ? Number(s).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : s; };
  const t0 = performance.now();
  const step = (now: number) => {
    const t = Math.max(0, Math.min(1, (now - t0) / ms)), e = 1 - Math.pow(1 - t, 3);
    el.textContent = pre + fmt(end * e) + post;
    if (t < 1) requestAnimationFrame(step); else el.textContent = target;
  };
  el.textContent = pre + fmt(0) + post;
  requestAnimationFrame(step);
}

export function initMotion() {
  const root = document.documentElement;
  (window as any).__rv = true;
  if (reduce || !root.classList.contains('rv')) return;
  const base = (window as any).__vt ? 220 : 40; // 페이지 전환 중이면 전환이 끝나갈 때쯤 시작
  const blocks = Array.from(document.querySelectorAll<HTMLElement>('main.wrap > :not(h1):not(.dotmap):not(link):not(script):not(style)'));
  const show = (el: HTMLElement, delay: number) => {
    el.style.transitionDelay = `${delay}ms`;
    el.classList.add('in');
    el.querySelectorAll<HTMLElement>('.countup').forEach((c) => setTimeout(() => countUp(c), delay + 80));
  };
  let i = 0;
  const io = new IntersectionObserver((ents) => {
    let j = 0;
    for (const e of ents) if (e.isIntersecting) { io.unobserve(e.target); show(e.target as HTMLElement, 60 * j++); }
  }, { rootMargin: '0px 0px -8% 0px' });
  for (const el of blocks) {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight * 0.95) show(el, base + 55 * Math.min(i++, 8));
    else io.observe(el);
  }
  document.querySelectorAll<HTMLElement>('main.wrap > h1 .countup').forEach((c) => setTimeout(() => countUp(c), base));
}
