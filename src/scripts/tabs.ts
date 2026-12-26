// 홈 업종 탭: 까만 알약이 좌우로 미끄러지고, 지도 원은 이전 업종 크기·진하기에서 새 값으로 바뀐다.
import { countUp } from './motion';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initTabs() {
  const wrap = document.querySelector<HTMLElement>('.maptabs');
  if (!wrap) return;
  const tabs = wrap.querySelector<HTMLElement>('.tabs')!;
  const pill = document.createElement('span');
  pill.className = 'pill';
  tabs.prepend(pill);
  wrap.classList.add('has-pill');
  const radios = Array.from(wrap.querySelectorAll<HTMLInputElement>('input[name=mapcat]'));
  const panelOf = (r: HTMLInputElement) => wrap.querySelector<HTMLElement>(`.mp-${r.id.slice(3)}`)!;
  const place = (animate: boolean) => {
    const r = radios.find((x) => x.checked); if (!r) return;
    const lab = tabs.querySelector<HTMLElement>(`label[for=${r.id}]`)!;
    pill.style.transition = animate && !reduce ? '' : 'none';
    pill.style.width = `${lab.offsetWidth}px`; pill.style.height = `${lab.offsetHeight}px`;
    pill.style.transform = `translate(${lab.offsetLeft}px, ${lab.offsetTop}px)`;
  };
  place(false);
  addEventListener('resize', () => place(false));
  addEventListener('pageshow', () => place(false));
  let prev = radios.find((x) => x.checked)!;
  radios.forEach((r) => r.addEventListener('change', () => {
    if (!r.checked) return;
    place(true);
    const from = panelOf(prev), to = panelOf(r);
    prev = r;
    to.querySelectorAll<HTMLElement>('.countup').forEach((c) => countUp(c, 550));
    if (reduce) return;
    // 원 모핑: 같은 지역 원끼리 이전 r·색에서 새 값으로
    const fromSvg = from.querySelector('svg') as any, toSvg = to.querySelector('svg') as any;
    if (fromSvg?.__zoom && toSvg?.__zoom) toSvg.__zoom.setBox(fromSvg.__zoom.getBox());
    const old = new Map<string, { r: string; f: string }>();
    from.querySelectorAll('a[href] circle').forEach((c) => old.set((c.parentNode as Element).getAttribute('href')!, { r: c.getAttribute('r')!, f: c.getAttribute('fill')! }));
    to.classList.add('morph');
    to.querySelectorAll<SVGCircleElement>('a[href] circle').forEach((c) => {
      const o = old.get((c.parentNode as Element).getAttribute('href')!);
      if (!o) return;
      try { c.animate([{ r: `${o.r}px`, fill: o.f }, { r: `${c.getAttribute('r')}px`, fill: c.getAttribute('fill')! }] as any, { duration: 520, easing: 'cubic-bezier(.2,.8,.2,1)' }); } catch {}
    });
    setTimeout(() => to.classList.remove('morph'), 600);
  }));
}
