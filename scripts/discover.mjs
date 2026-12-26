// 키가 들어간 뒤 처음 한 번 돌려 API 모양을 확인한다(업소 이름·전화번호는 찍지 않음).
// GENRANK_API_KEY 또는 DATA_GO_KR_KEY 중 있는 쪽만 확인한다.
import { GenRank } from './lib/genrank.mjs';
import { LocalData, SERVICES, normalizeRow } from './lib/localdata.mjs';
import { log } from './lib/util.mjs';

const count = (arr, f) => Object.entries(arr.reduce((m, x) => { const k = f(x) || '(빈값)'; m[k] = (m[k] ?? 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);

if (process.env.GENRANK_API_KEY) {
  const g = new GenRank(process.env.GENRANK_API_KEY.trim());
  const runs = await g.runs('regional', 4);
  log('GenRank regional runs:', runs.runs?.map((r) => `${r.week_start}:${r.status}`).join(', '));
  const reg = await g.regions();
  const sig = reg.regions.filter((r) => r.leaves?.length);
  log(`regions ${reg.regions.length}개, leaves 있는 지역 ${sig.length}개`);
  log('leaf keys:', count(sig.flatMap((r) => r.leaves.filter((l) => l.published)), (l) => l.key).map(([k, n]) => `${k}=${n}`).join(', '));
  log('levels:', count(reg.regions, (r) => r.level).map(([k, n]) => `${k}=${n}`).join(', '));
  log('slugs:', sig.map((r) => r.slug).join(' '));
  log('GenRank 쿼터 남음:', JSON.stringify(g.quota));
} else log('GENRANK_API_KEY 없음, 건너뜀');

if (process.env.DATA_GO_KR_KEY) {
  const L = new LocalData(process.env.DATA_GO_KR_KEY.trim());
  for (const svc of Object.keys(SERVICES)) {
    try {
      const all = await L.page(svc, { numOfRows: 100, cond: { 'OPN_ATMY_GRP_CD::EQ': '3220000' } });
      log(`[${svc}] 경로=${L.resolved[svc]} 강남구 전체 total=${all.total}`);
      if (all.items[0]) log(`[${svc}] 필드:`, Object.keys(all.items[0]).join(','));
      const rows = all.items.map(normalizeRow);
      log(`[${svc}] 영업상태:`, count(rows, (r) => `${r.status}/${r.statusName}`).map(([k, n]) => `${k}=${n}`).join(', '));
      if (svc === 'clinics') log(`[${svc}] 종별:`, count(rows, (r) => r.kind).map(([k, n]) => `${k}=${n}`).join(', '), '| 진료과목 예:', rows.slice(0, 5).map((r) => r.subjects).join(' / '));
      else log(`[${svc}] 업태:`, count(rows, (r) => r.bizType).map(([k, n]) => `${k}=${n}`).join(', '));
      log(`[${svc}] 좌표 있음 ${rows.filter((r) => r.x).length}/${rows.length}, 지번주소 있음 ${rows.filter((r) => r.lot).length}`);
      for (const st of ['01', '03']) {
        try {
          const f = await L.page(svc, { numOfRows: 1, cond: { 'OPN_ATMY_GRP_CD::EQ': '3220000', 'SALS_STTS_CD::EQ': st } });
          log(`[${svc}] 강남구 상태 ${st} total=${f.total}`);
        } catch (e) { log(`[${svc}] 상태 필터 실패: ${e.message}`); }
      }
      for (const org of ['3740000', '5780000', '4201000']) {
        const f = await L.page(svc, { numOfRows: 1, cond: { 'OPN_ATMY_GRP_CD::EQ': org, 'SALS_STTS_CD::EQ': '01' } }).catch((e) => ({ total: e.message }));
        log(`[${svc}] ${org} 영업 total=${f.total}`);
      }
      try {
        const big = await L.page(svc, { numOfRows: 1000, cond: { 'OPN_ATMY_GRP_CD::EQ': '3220000' } });
        log(`[${svc}] numOfRows=1000 요청 시 받은 행 ${big.items.length}`);
      } catch (e) { log(`[${svc}] numOfRows=1000 실패: ${e.message}`); }
    } catch (e) { log(`[${svc}] 실패: ${e.message}`); }
  }
  log('호출 수:', JSON.stringify(L.calls));
} else log('DATA_GO_KR_KEY 없음, 건너뜀');
