// GenRank 결과 × 인허가 데이터 → 사이트가 쓰는 계산 결과(src/generated/)
// 사이트와 공개 브랜치에는 계산 결과(숫자, 업소 이름, 출처 도메인)만 들어간다. GenRank 응답 원문은 넣지 않는다.
import fs from 'node:fs/promises';
import path from 'node:path';
import { CATEGORIES, byId } from './lib/categories.mjs';
import { buildIndex, matchName, normName, jaroWinkler, fullName } from './lib/normalize.mjs';
import { ROOT, readJson, writeJson, log } from './lib/util.mjs';

const GR = path.join(ROOT, 'data-cache/genrank');
const PUB = path.join(ROOT, process.env.PUBLIC_DIR || 'data-cache/public');
const OUT = path.join(ROOT, 'src/generated');
const PREV = path.join(ROOT, process.env.PREV_SNAPSHOT || 'data-cache/prev-snapshot.json');

const { week } = await readJson(path.join(GR, 'latest.json'));
const meta = await readJson(path.join(GR, week, 'meta.json'));
const regionsRaw = await readJson(path.join(GR, week, 'regions.json'));
const citationsCat = await readJson(path.join(GR, week, 'citations.json'), {});
const regionMap = await readJson(path.join(ROOT, 'data/region-map.json'));
const pubState = await readJson(path.join(PUB, 'state.json'), {});
const prev = await readJson(PREV, null);
const grRegion = Object.fromEntries(regionsRaw.regions.map((r) => [r.slug, r]));

await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(path.join(OUT, 'pages'), { recursive: true });

const pubCache = new Map();
async function publicRows(service, org, kind = 'open') {
  const k = `${service}:${org}:${kind}`;
  if (!pubCache.has(k)) pubCache.set(k, await readJson(path.join(PUB, service, `${org}.${kind}.json`), null));
  return pubCache.get(k);
}
function inRegion(row, reg) {
  if (!reg.districts?.length) return true;
  const a = `${row.road} ${row.lot}`;
  return reg.districts.some((d) => a.includes(d));
}
const ymd = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d.length >= 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}` : ''; };
const year = (v) => (v && /^\d{4}/.test(v) ? v.slice(0, 4) : '');
const GENRANK_SELF = /(^|\.)genrank\.com$/;

function aggregateEntities(result) {
  // 최근 4주 cells: entity × model. 한 번이라도 언급된 entity가 "AI가 이름 댄 곳".
  const ents = new Map((result.entities ?? []).map((e) => [e.id, { id: e.id, slug: e.slug, name: e.name, models: new Set(), mentions: 0, trials: 0 }]));
  for (const c of result.cells_4w?.cells ?? []) {
    const e = ents.get(c.entity_id);
    if (!e) continue;
    e.trials += c.trials ?? 0;
    if ((c.mentions ?? 0) > 0) { e.models.add(c.model_id); e.mentions += c.mentions; }
  }
  // cells가 비어 있으면 이번 주 응답 entities로 대신 센다.
  if (![...ents.values()].some((e) => e.mentions)) {
    for (const r of result.responses ?? []) for (const x of r.entities ?? []) {
      if (!ents.has(x.id)) ents.set(x.id, { id: x.id, slug: x.slug, name: x.name, models: new Set(), mentions: 0, trials: 0 });
      const e = ents.get(x.id); e.models.add(r.model_id); e.mentions++;
    }
  }
  return [...ents.values()].filter((e) => e.mentions > 0).map((e) => ({ ...e, models: e.models.size }));
}

function pageCitations(result) {
  const m = new Map();
  let answers = 0;
  for (const r of result.responses ?? []) {
    if (r.status && r.status !== 'ok') continue;
    answers++;
    const seen = new Set();
    for (const c of r.citations ?? []) {
      const d = String(c.domain || '').replace(/^www\./, '');
      if (!d || GENRANK_SELF.test(d) || seen.has(d)) continue;
      seen.add(d);
      const x = m.get(d) ?? { domain: d, type: c.type || 'other', answers: 0 };
      x.answers++; m.set(d, x);
    }
  }
  return { answers, top: [...m.values()].sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain)).slice(0, 3) };
}

// 지도 투영: 행정동 경계 범위(data/geo/regions)에 맞춘다. 경계가 없으면 업소 좌표 1~99% 범위.
function project(rows, geo) {
  const pts = rows.filter((r) => r.ll);
  let x0, x1, y0, y1;
  if (geo) [x0, y0, x1, y1] = geo.bbox;
  else {
    if (!pts.length) return { w: 0, h: 0, paths: [] };
    const lons = pts.map((r) => r.ll[0]).sort((a, b) => a - b), lats = pts.map((r) => r.ll[1]).sort((a, b) => a - b);
    const q = (a, p) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * p)))];
    x0 = q(lons, 0.01); x1 = q(lons, 0.99); y0 = q(lats, 0.01); y1 = q(lats, 0.99);
  }
  const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180);
  const wspan = Math.max((x1 - x0) * k, 1e-4), hspan = Math.max(y1 - y0, 1e-4);
  const W = 1000, H = Math.round(Math.min(1300, Math.max(450, (W * hspan) / wspan)));
  const sx = (lon) => Math.round((((lon - x0) * k) / wspan) * (W - 20) + 10);
  const sy = (lat) => Math.round(((y1 - lat) / hspan) * (H - 20) + 10);
  for (const r of pts) {
    const x = sx(r.ll[0]), y = sy(r.ll[1]);
    if (x < 0 || x > W || y < 0 || y > H) continue; // 경계 밖(주소 오류 등)은 지도에서 뺀다
    r._x = x; r._y = y;
  }
  const paths = (geo?.dongs ?? []).map((d) => ({
    name: d.name,
    d: d.rings.map((ring) => {
      let out = '', px = null, py = null;
      for (const [lon, lat] of ring) { const x = sx(lon), y = sy(lat); if (x === px && y === py) continue; out += `${out ? 'L' : 'M'}${x} ${y}`; px = x; py = y; }
      return out + 'Z';
    }).join(''),
  }));
  return { w: W, h: H, paths };
}

const pages = [];
const places = new Map();
// 매칭 점검용(AUDIT_REGIONS=서울강남,전주 처럼 지역 slug): 저장소에 넣지 않고 Actions 산출물로만 받는다.
const AUDIT = new Set((process.env.AUDIT_REGIONS || '').split(',').filter(Boolean));
const audit = [];
const snapshot = { week, pages: {} };

for (const q of meta.questions) {
  const cat = byId[q.cat];
  const reg = regionMap.regions.find((r) => r.slug === q.region);
  if (!cat || !reg || !q.ok) continue;
  const result = await readJson(path.join(GR, week, 'results', `${q.cat}--${q.region}.json`));
  const open = await publicRows(cat.service, reg.openOrgCode, 'open');
  if (!open) { log(`공공데이터 없음: ${cat.service} ${reg.openOrgCode} (${q.region}), 페이지 건너뜀`); continue; }
  const rows = open.filter((r) => inRegion(r, reg) && cat.test({ kind: r.kind, name: r.name, subjects: r.subjects, bizType: r.biz })).map((r) => ({ ...r }));
  const closedAll = (await publicRows(cat.service, reg.openOrgCode, 'closed')) ?? [];
  const closedRows = closedAll.filter((r) => inRegion(r, reg) && cat.test({ kind: r.kind, name: r.name, subjects: r.subjects, bizType: r.biz })).map((r) => ({ ...r }));
  const idx = buildIndex(rows);
  const closedIdx = closedRows.length ? buildIndex(closedRows) : null;

  const ai = aggregateEntities(result);
  const known = [], brands = [], unmatched = [], closedSaid = [];
  const matchedIds = new Set();
  for (const e of ai) {
    const m = matchName(e.name, idx);
    const base = { name: e.name, slug: e.slug, models: e.models, mentions: e.mentions };
    if ((m.kind === 'exact' || m.kind === 'estimated') && !matchedIds.has(m.row.id + m.row.name)) {
      matchedIds.add(m.row.id + m.row.name);
      m.row._flag = m.kind === 'exact' ? 1 : 2;
      known.push({ ...base, est: m.kind === 'estimated', pub: m.row.name, dong: m.row.dong, opened: year(m.row.opened), addr: m.row.road || m.row.lot });
    } else if (m.kind === 'brand') {
      brands.push({ ...base, stores: m.count });
    } else {
      // 치과병원·한방병원 같은 '병원'은 의원 데이터에 없어서, 병원 이름을 폐업한 같은 이름 의원과 맞추면 틀린 '폐업' 표시가 된다.
      const c = closedIdx && !/병원/.test(e.name) ? matchName(e.name, closedIdx, { minScore: 2 }) : { kind: 'none' };
      // 폐업 표시는 이름이 꼬리까지 똑같을 때만('여름의원'과 폐업한 '여름피부과의원'은 다른 곳일 수 있다).
      if (c.kind === 'exact' && fullName(e.name) === fullName(c.row.name)) closedSaid.push({ ...base, pub: c.row.name, closed: ymd(c.row.closed), addr: c.row.road || c.row.lot });
      else unmatched.push(base);
    }
  }
  if (AUDIT.has(q.region)) {
    const near = (nm) => {
      const a = normName(nm).core;
      return rows.map((r) => ({ n: r.name, s: jaroWinkler(a, normName(r.name).core), a: r.road || r.lot }))
        .sort((x, y) => y.s - x.s).slice(0, 3).map((x) => `${x.n} (${x.s.toFixed(2)}) ${x.a ?? ''}`);
    };
    audit.push({ cat: q.cat, region: q.region, N: rows.length,
      known: known.map((k) => ({ ai: k.name, pub: k.pub, est: k.est, addr: k.addr, models: k.models })),
      brands: brands.map((b) => ({ ai: b.name, stores: b.stores })),
      closed: closedSaid.map((c) => ({ ai: c.name, pub: c.pub, closed: c.closed, addr: c.addr })),
      unmatched: unmatched.map((u) => ({ ai: u.name, models: u.models, near: near(u.name) })) });
  }
  const N = rows.length, K = known.length, KX = known.filter((k) => !k.est).length;
  const byDong = new Map();
  for (const r of rows) {
    const d = r.dong || '(동 정보 없음)';
    const x = byDong.get(d) ?? { dong: d, n: 0, k: 0 };
    x.n++; if (r._flag) x.k++; byDong.set(d, x);
  }
  const geo = await readJson(path.join(ROOT, 'data/geo/regions', `${reg.slug}.json`), null);
  const box = project(rows, geo);
  const list = rows.map((r) => [r.name, r.dong || '', r._flag ?? 0, r._x ?? -1, r._y ?? -1, year(r.opened)]);
  const cit = pageCitations(result);
  const sortAi = (a, b) => b.models - a.models || b.mentions - a.mentions || a.name.localeCompare(b.name, 'ko');
  known.sort(sortAi); brands.sort(sortAi); unmatched.sort(sortAi);

  const aiSlugs = ai.map((e) => e.slug);
  const prevPage = prev?.pages?.[`${q.cat}--${q.region}`];
  const changes = prevPage ? {
    since: prev.week,
    added: ai.filter((e) => !prevPage.ai.includes(e.slug)).sort(sortAi).slice(0, 12).map((e) => e.name),
    removed: prevPage.aiNames ? prevPage.ai.filter((s) => !aiSlugs.includes(s)).slice(0, 12).map((s) => prevPage.aiNames[s] ?? s) : [],
    prevK: prevPage.K, prevN: prevPage.N,
  } : null;
  snapshot.pages[`${q.cat}--${q.region}`] = { N, K, ai: aiSlugs, aiNames: Object.fromEntries(ai.map((e) => [e.slug, e.name])) };

  const responses = (result.responses ?? []).map((r) => ({
    model: r.model_id, status: r.status ?? 'ok',
    names: (r.entities ?? []).slice().sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).map((x) => x.name),
    domains: [...new Set((r.citations ?? []).map((c) => String(c.domain || '').replace(/^www\./, '')).filter((d) => d && !GENRANK_SELF.test(d)))],
  }));
  const models = (result.models ?? []).map((m) => ({ id: m.model_id, name: m.name, provider: m.provider }));

  const page = {
    cat: q.cat, region: q.region, label: reg.label, note: reg.note ?? null, catKo: cat.ko,
    question: { slug: result.question?.slug ?? q.slug, text: result.question?.text ?? '' },
    week: result.week_start ?? week, from: result.cells_4w?.from_week ?? null, to: result.cells_4w?.to_week ?? null,
    N, K, KX, rate: N ? K / N : null, aiCount: ai.length,
    known, brands, unmatched: unmatched.slice(0, 40), unmatchedCount: unmatched.length, closedSaid,
    dongs: [...byDong.values()].sort((a, b) => b.n - a.n || a.dong.localeCompare(b.dong, 'ko')),
    map: box, list, citations: cit, changes, responses, models,
    publicAsOf: pubState[cat.service]?.[`${reg.openOrgCode}:open`]?.syncedAt ?? null,
  };
  await writeJson(path.join(OUT, 'pages', `${q.cat}--${q.region}.json`), page);
  pages.push({ cat: q.cat, region: q.region, label: reg.label, N, K, rate: page.rate, aiCount: ai.length, closed: closedSaid.length, q: page.question.slug });

  for (const k of known.concat(unmatched, brands)) {
    if (k.models < 2) continue;
    const p = places.get(k.slug) ?? { slug: k.slug, name: k.name, seen: [] };
    p.seen.push({ cat: q.cat, region: q.region, label: reg.label, models: k.models, mentions: k.mentions, pub: k.pub ?? null, addr: k.addr ?? null, opened: k.opened ?? null, dong: k.dong ?? null, brand: !!k.stores, q: page.question.slug, domains: responses.filter((r) => r.names.includes(k.name)).flatMap((r) => r.domains).slice(0, 8) });
    places.set(k.slug, p);
  }
}

// 업종별 합계와 지역 위치(업소 좌표 평균)
const cats = CATEGORIES.map((c) => {
  const ps = pages.filter((p) => p.cat === c.id);
  const N = ps.reduce((s, p) => s + p.N, 0), K = ps.reduce((s, p) => s + p.K, 0);
  const ct = citationsCat[c.id];
  const types = (ct?.types ?? []).map((t) => ({ type: t.type, n: t.responses ?? t.count ?? t.answers ?? 0 })).filter((t) => t.n > 0);
  return { id: c.id, ko: c.ko, key: meta.keys?.[c.id] ?? null, pages: ps.length, N, K, rate: N ? K / N : null, citationTypes: types, citationWeek: ct?.week_start ?? null };
});
const regions = [];
for (const reg of regionMap.regions) {
  const ps = pages.filter((p) => p.region === reg.slug);
  if (!ps.length) continue;
  let lon = 0, lat = 0, n = 0;
  for (const svc of ['clinics', 'rest_cafes', 'beauty_salons']) {
    for (const r of (await publicRows(svc, reg.openOrgCode, 'open')) ?? []) if (r.ll && inRegion(r, reg)) { lon += r.ll[0]; lat += r.ll[1]; n++; }
  }
  regions.push({ slug: reg.slug, label: reg.label, nameKo: grRegion[reg.slug]?.name_ko ?? reg.label, note: reg.note ?? null, ll: n ? [lon / n, lat / n] : null, cats: ps.map((p) => p.cat) });
}

const placeList = [...places.values()].map((p) => ({ ...p, models: Math.max(...p.seen.map((s) => s.models)) }));
await writeJson(path.join(OUT, 'places.json'), placeList);
await writeJson(path.join(OUT, 'index.json'), {
  week, builtAt: new Date().toISOString(), stale: !!meta.stale, sample: !!meta.sample, from: null,
  categories: cats, regions, pages, totals: { N: pages.reduce((s, p) => s + p.N, 0), K: pages.reduce((s, p) => s + p.K, 0), pages: pages.length, places: placeList.length },
});
await writeJson(path.join(ROOT, 'data-cache/snapshot.json'), snapshot);
log(`페이지 ${pages.length}개, 업소 페이지 ${placeList.length}개 (측정 주 ${week})`);

if (AUDIT.size) await writeJson(path.join(ROOT, 'data-cache', 'audit.json'), audit);
