// 키 없이 화면을 개발하려고 만드는 가짜 데이터(data-cache/). 실제 배포에는 쓰지 않는다.
import path from 'node:path';
import { ROOT, writeJson } from './lib/util.mjs';
import { CATEGORIES } from './lib/categories.mjs';

let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const week = '2026-12-20';
const regions = [
  { slug: 'seoul-gangnam', org: '3220000', c: [127.047, 37.5], dongs: ['역삼동', '논현동', '삼성동', '대치동', '신사동', '청담동', '압구정동', '도곡동', '개포동', '세곡동'], gu: '서울특별시 강남구' },
  { slug: 'gg-bundang', org: '3780000', c: [127.12, 37.37], dongs: ['정자동', '서현동', '수내동', '야탑동', '이매동', '판교동', '백현동', '구미동'], gu: '경기도 성남시 분당구' },
];
const roots = ['하늘', '바른', '연세', '서울', '미소', '온', '맑은', '봄날', '숲', '라온', '다온', '참', '새봄', '은행나무', '푸른', '해솔', '한결', '로운', '고운', '단비'];
const tails = { dental: '치과의원', derm: '피부과의원', oriental: '한의원', ortho: '정형외과의원', cafe: '', hair: '헤어' };
const kinds = { dental: '치과의원', derm: '의원', oriental: '한의원', ortho: '의원', cafe: '', hair: '' };
const subj = { derm: '피부과', ortho: '정형외과' };
const brandsCafe = ['스타벅스', '투썸플레이스', '메가MGC커피'];
const models = ['claude-haiku-5.5', 'gpt-6-luna', 'gemini-3.5-flash-lite', 'naver-ai-overview', 'google-ai-overview', 'naver-ai-mode'];
const domains = [['blog.naver.com', 'portal'], ['map.naver.com', 'directory'], ['place.naver.com', 'directory'], ['youtube.com', 'social'], ['modoodoc.com', 'directory'], ['instagram.com', 'social'], ['hira.or.kr', 'public']];

const pub = { clinics: {}, rest_cafes: {}, beauty_salons: {} };
const questions = [];
for (const reg of regions) {
  for (const cat of CATEGORIES) {
    const n = 120 + Math.floor(rnd() * 200);
    const rows = pub[cat.service][reg.org] ??= [];
    const names = [];
    for (let i = 0; i < n; i++) {
      let name = `${pick(roots)}${pick(['', '드림', '플러스', '연합', '365', '스마일', '에이스'])}${tails[cat.id]}`;
      if (cat.id === 'cafe') name = rnd() < 0.15 ? `${pick(brandsCafe)} ${pick(reg.dongs).replace('동', '')}점` : `${pick(roots)}${pick(['로스터스', '커피', '카페', '베이커리카페', ''])}${i}`;
      if (cat.id === 'hair' && rnd() < 0.5) name = `${pick(roots)}${pick(['헤어', '헤어살롱', '미용실'])}${i}`;
      if (names.includes(name)) name = `${name.replace(tails[cat.id], '')}${i}${tails[cat.id]}`;
      names.push(name);
      const dong = pick(reg.dongs);
      const x = 200000 + (reg.c[0] - 127.0029) * 88000 + (rnd() - 0.5) * 6000, y = 500000 + (reg.c[1] - 38) * 111000 + (rnd() - 0.5) * 6000;
      rows.push({ id: `${reg.org}-${cat.id}-${i}`, name, road: `${reg.gu} 가상로 ${i} (${dong})`, lot: `${reg.gu} ${dong} ${i}-1`, dong, ll: [Math.round((127.0029 + (x - 200000) / 88000) * 1e5) / 1e5, Math.round((38 + (y - 500000) / 111000) * 1e5) / 1e5], opened: `${2000 + Math.floor(rnd() * 26)}0101`, closed: '', st: '01', stn: '영업/정상', kind: kinds[cat.id], subjects: subj[cat.id] ?? '', biz: cat.id === 'cafe' ? '커피숍' : cat.id === 'hair' ? '일반미용업' : '' });
    }
    // AI가 말한 이름: 일부는 공공데이터와 같고, 일부는 브랜드, 일부는 없는 이름
    const ents = [];
    const k = 8 + Math.floor(rnd() * 20);
    for (let i = 0; i < k; i++) ents.push(names[Math.floor(rnd() * names.length)].replace('의원', ''));
    if (cat.id === 'cafe') ents.push('스타벅스', '투썸플레이스');
    for (let i = 0; i < 6; i++) ents.push(`${pick(roots)}${pick(['메디', '클리닉', '스튜디오'])}${tails[cat.id] || ''}${i}`);
    const uniq = [...new Set(ents)].map((name, i) => ({ id: `e-${reg.slug}-${cat.id}-${i}`, slug: `${name.replace(/\s+/g, '')}-${reg.slug}`, name }));
    const cells = [];
    for (const e of uniq) for (const m of models) { const mentions = rnd() < 0.35 ? 1 + Math.floor(rnd() * 4) : 0; cells.push({ entity_id: e.id, model_id: m, trials: 4, mentions, mean_rank: mentions ? 1 + Math.floor(rnd() * 8) : null, cited: null }); }
    const responses = models.map((m) => ({ model_id: m, status: 'ok', entities: uniq.filter(() => rnd() < 0.3).map((e, r) => ({ ...e, rank: r + 1, role: 'recommended' })), citations: domains.filter(() => rnd() < 0.5).map(([d, t]) => ({ url: `https://${d}/x`, domain: d, title: '', type: t })) }));
    const key = { dental: 'services-health-dental', derm: 'services-health-dermatology', oriental: 'services-health-oriental', ortho: 'services-health-orthopedics', cafe: 'places-cafes', hair: 'services-beauty-hair' }[cat.id];
    const slug = `${key}--${reg.slug}`;
    const label = { 'seoul-gangnam': '강남', 'gg-bundang': '분당' }[reg.slug];
    await writeJson(path.join(ROOT, 'data-cache/genrank', week, 'results', `${cat.id}--${reg.slug}.json`), {
      question: { slug, text: `${label} ${cat.ko} 추천해 줘` }, week_start: week,
      models: models.map((m) => ({ model_id: m, name: m, provider: m.split('-')[0] })), responses,
      cells_4w: { from_week: '2026-11-29', to_week: week, cells }, entities: uniq,
    });
    questions.push({ slug, cat: cat.id, region: reg.slug, ok: true });
  }
}
for (const [svc, byOrg] of Object.entries(pub)) for (const [org, rows] of Object.entries(byOrg)) await writeJson(path.join(ROOT, 'data-cache/public', svc, `${org}.open.json`), rows);
await writeJson(path.join(ROOT, 'data-cache/public/clinics/3220000.closed.json'), [{ id: 'c1', name: '예전하늘치과의원', road: '서울특별시 강남구 가상로 99 (역삼동)', lot: '', dong: '역삼동', ll: null, opened: '20100101', closed: '20240630', st: '03', stn: '폐업', kind: '치과의원' }]);
await writeJson(path.join(ROOT, 'data-cache/genrank', week, 'regions.json'), { regions: [{ slug: 'seoul-gangnam', name_ko: '강남구' }, { slug: 'gg-bundang', name_ko: '분당' }] });
await writeJson(path.join(ROOT, 'data-cache/genrank', week, 'citations.json'), { dental: { week_start: week, types: [{ type: 'portal', responses: 7 }, { type: 'directory', responses: 7 }, { type: 'other', responses: 22 }, { type: 'public', responses: 4 }] } });
await writeJson(path.join(ROOT, 'data-cache/genrank', week, 'meta.json'), { week, complete: true, sample: true, keys: {}, questions });
await writeJson(path.join(ROOT, 'data-cache/genrank/latest.json'), { week });
console.log('가짜 데이터를 data-cache/에 만들었어요(배포용 아님).');
