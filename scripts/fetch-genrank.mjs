// GenRank에서 최신 측정 주의 지역 질문 결과를 받아 data-cache/genrank/{week}/에 둔다.
// 원본 응답은 공개 저장소에 올리지 않는다(약관: 지수를 데이터베이스로 재배포 금지). Actions 캐시에만 둔다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { GenRank } from './lib/genrank.mjs';
import { CATEGORIES } from './lib/categories.mjs';
import { ROOT, readJson, writeJson, requireEnv, log } from './lib/util.mjs';

const DIR = path.join(ROOT, 'data-cache/genrank');
const g = new GenRank(requireEnv('GENRANK_API_KEY'));
const regionMap = await readJson(path.join(ROOT, 'data/region-map.json'));
const wanted = new Set(regionMap.regions.map((r) => r.slug));

const runs = await g.runs('regional', 4);
const done = (runs.runs ?? []).filter((r) => r.status === 'completed').sort((a, b) => b.week_start.localeCompare(a.week_start));
if (!done.length) throw new Error('완료된 지역 측정 주가 없습니다');
const week = done[0].week_start;
const wdir = path.join(DIR, week);
const force = process.env.FORCE === '1';
if (!force && (await readJson(path.join(wdir, 'meta.json'), null))?.complete) {
  log(`${week} 주는 이미 받아 두었어요. GenRank 호출 생략.`);
  await writeJson(path.join(DIR, 'latest.json'), { week });
  process.exit(0);
}

// 지난 주 결과로 빌드를 이어 간다(새 주를 못 받아도 배포는 멈추지 않게).
async function keepPrevious(why) {
  const prev = await readJson(path.join(DIR, 'latest.json'), null);
  if (!prev?.week) throw new Error(`${why}: 받아 둔 이전 주도 없습니다`);
  log(`${why}: ${week} 주는 다음에 받고, 받아 둔 ${prev.week} 주로 빌드합니다.`);
  process.exit(0);
}
// 일요일(KST)엔 개발 트랙 한도가 일 100으로 줄어 질문 390개를 다 못 받는다. 월요일 정기 빌드에 맡긴다.
const kstDay = new Date(Date.now() + 9 * 3600e3).getUTCDay();
if (!force && kstDay === 0) await keepPrevious('일요일(KST) 한도');

const reg = await g.regions();
await writeJson(path.join(wdir, 'regions.json'), reg);
const keys = {};
const slugs = [];
for (const r of reg.regions) {
  if (!wanted.has(r.slug)) continue;
  for (const leaf of r.leaves ?? []) {
    if (!leaf.published) continue;
    const cat = CATEGORIES.find((c) => c.keyPattern.test(leaf.key));
    if (!cat) continue;
    keys[cat.id] ??= leaf.key;
    slugs.push({ slug: `${leaf.key}--${r.slug}`, cat: cat.id, region: r.slug, regionId: r.id });
  }
}
const missingRegions = [...wanted].filter((s) => !reg.regions.some((r) => r.slug === s));
if (missingRegions.length) log('GenRank에 없는 지역:', missingRegions.join(', '));
log(`업종 키: ${JSON.stringify(keys)} / 질문 ${slugs.length}개`);

const results = {};
const missing = [];
for (let i = 0; i < slugs.length; i += 50) {
  const chunk = slugs.slice(i, i + 50);
  let res;
  try { res = await g.results(chunk.map((s) => s.slug)); }
  catch (e) { if (e.code === 'QUOTA_EXCEEDED') await keepPrevious('GenRank 쿼터 소진'); throw e; }
  for (const r of res.results ?? []) results[r.question?.slug] = r;
  missing.push(...(res.missing ?? []));
  log(`결과 ${Object.keys(results).length}/${slugs.length} (쿼터 남음 ${g.quota?.day})`);
}
// slug 규칙이 다른 질문이 있으면 카테고리 질문 목록에서 찾아 한 번 더 받는다.
const retry = [];
for (const m of missing) {
  const s = slugs.find((x) => x.slug === m);
  if (!s) continue;
  const key = keys[s.cat];
  try {
    const q = await g.categoryQuestions(key, s.regionId, 20);
    const alt = (q.questions ?? []).find((x) => x.status !== 'retired' && x.gate?.published !== false);
    if (alt && alt.slug !== m) { retry.push(alt.slug); s.slug = alt.slug; }
  } catch (e) { log(`질문 목록 실패 ${m}: ${e.message}`); }
}
for (let i = 0; i < retry.length; i += 50) {
  const res = await g.results(retry.slice(i, i + 50));
  for (const r of res.results ?? []) results[r.question?.slug] = r;
}
await fs.mkdir(path.join(wdir, 'results'), { recursive: true });
for (const s of slugs) if (results[s.slug]) await writeJson(path.join(wdir, 'results', `${s.cat}--${s.region}.json`), results[s.slug]);

const citations = {};
for (const [cat, key] of Object.entries(keys)) {
  try { citations[cat] = await g.citations(key); } catch (e) { log(`출처 ${key} 실패: ${e.message}`); }
}
await writeJson(path.join(wdir, 'citations.json'), citations);
await writeJson(path.join(wdir, 'meta.json'), {
  week, complete: true, fetchedAt: new Date().toISOString(), keys, questions: slugs.map(({ regionId, ...s }) => ({ ...s, ok: !!results[s.slug] })),
  stale: g.stale, calls: g.used, quota: g.quota,
});
await writeJson(path.join(DIR, 'latest.json'), { week });
log(`완료: ${week} 주, 결과 ${Object.keys(results).length}개, 호출 ${g.used}회, 쿼터 남음 ${JSON.stringify(g.quota)}`);
