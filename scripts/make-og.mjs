// 지역×업종 페이지마다 공유 이미지(1200×630)를 만든다: public/og/{cat}--{region}.png
import fs from 'node:fs/promises';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { ROOT, readJson, log } from './lib/util.mjs';

const FONT = path.join(ROOT, 'node_modules/pretendard/dist/public/static');
const fonts = [
  { name: 'P', data: await fs.readFile(path.join(FONT, 'Pretendard-Regular.otf')), weight: 400 },
  { name: 'P', data: await fs.readFile(path.join(FONT, 'Pretendard-ExtraBold.otf')), weight: 800 },
];
const OUT = path.join(ROOT, 'public/og');
await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(OUT, { recursive: true });
const index = await readJson(path.join(ROOT, 'src/generated/index.json'));
const pct = (r) => (r == null ? '–' : r * 100 > 0 && r * 100 < 1 ? `${(r * 100).toFixed(1)}%` : `${Math.round(r * 100)}%`);
const h = (type, style, children) => ({ type, props: { style: { display: 'flex', ...style }, children } });
const catKo = Object.fromEntries(index.categories.map((c) => [c.id, c.ko]));

let n = 0;
for (const p of index.pages) {
  const el = h('div', { width: '100%', height: '100%', background: '#fff', flexDirection: 'column', padding: '64px 72px', position: 'relative', fontFamily: 'P' }, [
    h('div', { position: 'absolute', left: 0, top: 0, width: 1200, height: 12, background: '#141414' }, ''),
    h('div', { fontSize: 34, color: '#555' }, `${p.label} ${catKo[p.cat]}`),
    h('div', { fontSize: 64, fontWeight: 800, color: '#141414', marginTop: 18, letterSpacing: -2 }, `${p.N.toLocaleString('ko-KR')}곳 중 AI가 아는 곳`),
    h('div', { fontSize: 190, fontWeight: 800, color: '#0b57d0', marginTop: 8, letterSpacing: -8, lineHeight: 1 }, pct(p.rate)),
    h('div', { position: 'absolute', left: 72, top: 540, width: 1056, flexDirection: 'row', justifyContent: 'space-between', fontSize: 26, color: '#141414' }, [
      h('div', {}, 'AI가 아는 우리 동네 · ai-dongne.0jin.app'),
      h('div', { fontWeight: 800 }, '출처: GenRank.com'),
    ]),
  ]);
  const svg = await satori(el, { width: 1200, height: 630, fonts });
  const png = new Resvg(svg).render().asPng();
  await fs.writeFile(path.join(OUT, `${p.cat}--${p.region}.png`), png);
  n++;
}
log(`공유 이미지 ${n}개`);
