// 업소 이름 정규화와 매칭 도구. GenRank entity에는 주소가 없어서 "같은 지역 + 정규화한 이름"으로 맞춘다.

const TAILS = [
  '치과병원', '치과의원', '치과', '한방병원', '한의원', '피부과의원', '피부과', '피부클리닉', '정형외과의원',
  '정형외과', '재활의학과', '통증의학과', '의원', '클리닉', '병원',
  '카페', '커피', 'coffee', 'cafe', '헤어살롱', '헤어샵', '헤어', 'hair', '미용실', '살롱', 'salon',
];
const LEGAL = /(주식회사|\(주\)|㈜|유한회사|의료법인|재단법인|사단법인)/g;

export function splitBranch(raw) {
  // "미니쉬치과의원 강남점" → core "미니쉬치과의원", branch "강남"
  const s = String(raw ?? '').replace(LEGAL, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(/^(.*?\S)(?:\s+|\s*[\(\[]\s*)([가-힣A-Za-z0-9]{1,12})점\s*[\)\]]?$/);
  if (m && m[1].length >= 2) return { core: m[1], branch: m[2] };
  return { core: s, branch: '' };
}

export function normCore(raw) {
  let s = String(raw ?? '').toLowerCase().replace(LEGAL, '');
  s = s.replace(/[\s·・.,'"`’‘“”!?&+\-_/\\()\[\]{}<>|:;~@#*^%$]/g, '');
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of TAILS) {
      if (s.length > t.length + 1 && s.endsWith(t)) { s = s.slice(0, -t.length); changed = true; }
    }
  }
  return s;
}

export function normName(raw) {
  const { core, branch } = splitBranch(raw);
  return { core: normCore(core), branch: normCore(branch) };
}

// GenRank entity slug 끝의 지역 꼬리 제거: "투데이치과-seoul-gangnam" → "투데이치과"
export function stripRegionSuffix(slug, regionSlug) {
  if (!slug) return '';
  const tail = '-' + regionSlug;
  return slug.endsWith(tail) ? slug.slice(0, -tail.length) : slug;
}

export function jaroWinkler(a, b) {
  if (a === b) return 1;
  const la = a.length, lb = b.length;
  if (!la || !lb) return 0;
  const range = Math.max(0, Math.floor(Math.max(la, lb) / 2) - 1);
  const ma = new Array(la).fill(false), mb = new Array(lb).fill(false);
  let m = 0;
  for (let i = 0; i < la; i++) {
    for (let j = Math.max(0, i - range); j < Math.min(lb, i + range + 1); j++) {
      if (!mb[j] && a[i] === b[j]) { ma[i] = mb[j] = true; m++; break; }
    }
  }
  if (!m) return 0;
  let t = 0, k = 0;
  for (let i = 0; i < la; i++) if (ma[i]) { while (!mb[k]) k++; if (a[i] !== b[k]) t++; k++; }
  const jaro = (m / la + m / lb + (m - t / 2) / m) / 3;
  let p = 0;
  while (p < Math.min(4, la, lb) && a[p] === b[p]) p++;
  return jaro + p * 0.1 * (1 - jaro);
}

// 공공데이터 업소 목록으로 색인을 만든다.
export function buildIndex(rows) {
  const byCore = new Map();
  for (const r of rows) {
    const { core, branch } = normName(r.name);
    if (!core) continue;
    r._core = core; r._branch = branch;
    if (!byCore.has(core)) byCore.set(core, []);
    byCore.get(core).push(r);
  }
  return { byCore, cores: [...byCore.keys()] };
}

// 이름에 붙은 진료과·기관 표시. 꼬리를 떼고 맞추다 보니 '그랜드한의원'과 '그랜드치과의원'이 같아지는 일을 막는다.
const SPEC = [['dental', /치과/], ['oriental', /한의|한방/], ['derm', /피부/], ['ortho', /정형/]];
function marks(name) {
  const s = String(name ?? '');
  return { spec: SPEC.filter(([, re]) => re.test(s)).map(([k]) => k), hosp: /병원/.test(s) };
}
// AI 이름과 공공데이터 이름이 같은 종류의 업소를 가리킬 수 있는지.
export function compatible(aiName, pubName) {
  const a = marks(aiName), b = marks(pubName);
  if (a.spec.length && b.spec.length && !a.spec.some((k) => b.spec.includes(k))) return false;
  if (a.hosp !== b.hosp) return false; // 병원과 의원은 다른 기관
  return true;
}
// 꼬리를 떼지 않은 이름(지점만 뺌). 폐업 표시처럼 틀리면 곤란한 곳에 쓴다.
export function fullName(raw) {
  return splitBranch(raw).core.toLowerCase().replace(/[\s·・.,'"`’‘“”!?&+\-_/\\()\[\]{}<>|:;~@#*^%$]/g, '');
}

/**
 * AI가 말한 이름 하나를 공공데이터와 맞춘다.
 * 결과 kind: 'exact' | 'estimated' | 'brand'(체인 이름만 말함) | 'ambiguous' | 'none'
 */
export function matchName(name, index, { minScore = 0.96 } = {}) {
  const { core, branch } = normName(name);
  if (!core || core.length < 2) return { kind: 'none' };
  let cands = index.byCore.get(core)?.filter((r) => compatible(name, r.name));
  if (cands?.length) {
    if (branch) {
      const same = cands.filter((r) => r._branch === branch || (r._branch && (r._branch.includes(branch) || branch.includes(r._branch))));
      if (same.length === 1) return { kind: 'exact', row: same[0] };
      if (same.length > 1) return { kind: 'ambiguous', count: same.length };
      if (cands.length === 1 && !cands[0]._branch) return { kind: 'exact', row: cands[0] };
      return { kind: 'none' };
    }
    if (cands.length === 1) return { kind: 'exact', row: cands[0] };
    return { kind: 'brand', count: cands.length };
  }
  if (core.length < 3) return { kind: 'none' };
  let best = null, second = 0;
  for (const c of index.cores) {
    if (c.length !== core.length) continue; // 글자 수가 다르면 다른 곳일 가능성이 커서 추정하지 않는다
    const s = jaroWinkler(core, c);
    if (!best || s > best.s) { second = best ? best.s : second; best = { c, s }; } else if (s > second) second = s;
  }
  if (best && best.s >= minScore && second < minScore) {
    const rows = index.byCore.get(best.c).filter((r) => compatible(name, r.name));
    if (rows.length === 1) return { kind: 'estimated', row: rows[0], score: best.s };
  }
  return { kind: 'none' };
}

// 주소에서 동(읍·면·가) 이름을 뽑는다. 지번주소 우선, 없으면 도로명주소 괄호 안.
export function dongOf(lotAddr, roadAddr) {
  const lot = String(lotAddr ?? '');
  const toks = lot.split(/\s+/);
  for (let i = 1; i < toks.length; i++) {
    const t = toks[i];
    if (/^[가-힣0-9]+(동|가|읍|면)$/.test(t) && !/^[0-9]/.test(t)) return t.replace(/[0-9]+가$/, (x) => x);
  }
  const m = String(roadAddr ?? '').match(/\(([가-힣0-9]+(동|가|읍|면))[,\s)]/);
  return m ? m[1] : '';
}
