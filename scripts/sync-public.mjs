// 행안부 인허가 데이터를 지역(개방자치단체코드)별로 받아 data-cache/public/에 쌓는다.
// 서비스마다 하루 호출 한도가 있어서, 한 번에 다 못 받으면 상태를 남기고 다음 실행에서 이어 받는다.
// 받은 결과는 공개 데이터(공공데이터포털)라 public-data 브랜치에 커밋해도 된다. 전화번호는 저장하지 않는다.
import path from 'node:path';
import { LocalData, SERVICES, normalizeRow, isOpen, isClosed } from './lib/localdata.mjs';
import { CATEGORIES } from './lib/categories.mjs';
import { ROOT, readJson, writeJson, requireEnv, log } from './lib/util.mjs';
import { dongOf } from './lib/normalize.mjs';
import { toWgs84 } from './lib/geo.mjs';

const OUT = path.join(ROOT, process.env.PUBLIC_DIR || 'data-cache/public');
const BUDGET = Number(process.env.CALL_BUDGET || 900); // 서비스별 이번 실행 최대 호출 수
const MAX_AGE_DAYS = Number(process.env.MAX_AGE_DAYS || 6);
const STATUS_FILTER = process.env.STATUS_FILTER ?? '01'; // 빈 값이면 전체를 받고 여기서 거른다
const CLOSED_FOR = (process.env.CLOSED_FOR ?? 'clinics').split(',').filter(Boolean); // 폐업 기록도 받을 서비스
const DEADLINE = Date.now() + Number(process.env.MAX_MINUTES || 95) * 60000; // Actions 시간 제한 전에 멈추고 받은 만큼 저장
const ROWS = Number(process.env.ROWS || 100); // 2026-12-22 공지: *_v2는 numOfRows 최대 100(1,000은 응답 시간 초과)
const ONLY = (process.env.ONLY_SERVICES || '').split(',').filter(Boolean);

const L = new LocalData(requireEnv('DATA_GO_KR_KEY'));
const regionMap = await readJson(path.join(ROOT, 'data/region-map.json'));
const orgs = [...new Set(regionMap.regions.map((r) => r.openOrgCode))];
const statePath = path.join(OUT, 'state.json');
const state = await readJson(statePath, {});
const services = [...new Set(CATEGORIES.map((c) => c.service))].filter((s) => !ONLY.length || ONLY.includes(s));

function slim(raw) {
  const r = normalizeRow(raw);
  const ll = toWgs84(r.x, r.y);
  return {
    id: r.id, name: r.name, road: r.road, lot: r.lot, dong: dongOf(r.lot, r.road), ll,
    opened: r.opened, closed: r.closed, st: r.status, stn: r.statusName, kind: r.kind, subjects: r.subjects, biz: r.bizType,
  };
}

async function fetchAll(svc, org, statusCode, job) {
  const cond = { 'OPN_ATMY_GRP_CD::EQ': org };
  if (statusCode) cond['SALS_STTS_CD::EQ'] = statusCode;
  const rows = job.rows ?? [];
  let pageNo = job.nextPage ?? 1;
  for (;;) {
    if ((L.calls[svc] ?? 0) >= BUDGET || Date.now() > DEADLINE) return { partial: true, rows, nextPage: pageNo, total: job.total };
    const { items, total } = await L.page(svc, { pageNo, numOfRows: ROWS, cond });
    if (total !== null) job.total = total;
    rows.push(...items.map(slim));
    if (!items.length || items.length < ROWS || (job.total !== null && rows.length >= job.total)) return { partial: false, rows, total: job.total };
    pageNo++;
  }
}

let stoppedByLimit = false;
outer: for (const svc of services) {
  state[svc] ??= {};
  const kinds = [['open', STATUS_FILTER], ...(CLOSED_FOR.includes(svc) ? [['closed', '03']] : [])];
  for (const org of orgs) {
    for (const [kind, code] of kinds) {
      const key = `${org}:${kind}`;
      const job = state[svc][key] ?? {};
      const fresh = job.syncedAt && (Date.now() - Date.parse(job.syncedAt)) / 864e5 < MAX_AGE_DAYS;
      if (fresh && !job.partialFile) continue;
      if ((L.calls[svc] ?? 0) >= BUDGET) { log(`[${svc}] 이번 실행 예산 소진, 다음에 이어서`); continue outer; }
      const partialPath = path.join(OUT, svc, `${org}.${kind}.partial.json`);
      const prev = job.partialFile ? await readJson(partialPath, null) : null;
      try {
        const res = await fetchAll(svc, org, code, { rows: prev ?? [], nextPage: job.nextPage, total: job.total ?? null });
        if (res.partial) {
          await writeJson(partialPath, res.rows);
          state[svc][key] = { ...job, partialFile: true, nextPage: res.nextPage, total: res.total };
          log(`[${svc}] ${org} ${kind} ${res.rows.length}/${res.total} 받음(이어서 받을 예정)`);
        } else {
          let rows = res.rows;
          if (kind === 'open' && !code) rows = rows.filter((r) => isOpen({ status: r.st, statusName: r.stn }));
          if (kind === 'closed') rows = rows.filter((r) => isClosed({ status: r.st, statusName: r.stn }));
          await writeJson(path.join(OUT, svc, `${org}.${kind}.json`), rows);
          state[svc][key] = { syncedAt: new Date().toISOString(), count: rows.length, total: res.total };
          if (job.partialFile) await import('node:fs/promises').then((fs) => fs.rm(partialPath, { force: true }));
          log(`[${svc}] ${org} ${kind} ${rows.length}건 완료`);
        }
      } catch (e) {
        log(`[${svc}] ${org} ${kind} 실패: ${e.message}`);
        if (e.code === 'LIMIT') { stoppedByLimit = true; continue outer; }
        if (e.fatal) throw e;
      }
      await writeJson(statePath, state, true);
    }
  }
}
await writeJson(statePath, state, true);
const pending = services.flatMap((s) => Object.entries(state[s] ?? {}).filter(([, j]) => j.partialFile).map(([k]) => `${s}:${k}`));
const missing = services.flatMap((s) => orgs.filter((o) => !state[s]?.[`${o}:open`]?.syncedAt).map((o) => `${s}:${o}`));
log('호출 수:', JSON.stringify(L.calls), stoppedByLimit ? '(한도 도달)' : '');
log(`이어 받을 것 ${pending.length}개, 아직 없는 지역 ${missing.length}개`);
