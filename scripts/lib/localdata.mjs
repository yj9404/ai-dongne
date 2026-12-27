// 행정안전부 지방행정 인허가 데이터 조회서비스 (apis.data.go.kr/1741000/{service}/info)
import { sleep, log, redact } from './util.mjs';

const BASE = 'https://apis.data.go.kr/1741000';

// 같은 서비스의 다른 경로 이름(개편 전후)을 차례로 시도한다.
export const SERVICES = {
  // 2026-12-26 공공데이터포털 표기(피클 확인): {서비스}_v2/info_v2, 서비스별 하루 1,000회
  clinics: { paths: ['clinics_v2/info_v2', 'clinics/info'], label: '행정안전부 건강_의원 조회서비스' },
  rest_cafes: { paths: ['rest_cafes_v2/info_v2', 'rest_cafes/info'], label: '행정안전부 식품_휴게음식점 조회서비스' },
  beauty_salons: { paths: ['beauty_salons_v2/info_v2', 'beauty_salons/info'], label: '행정안전부 생활_미용업 조회서비스' },
};

function itemsOf(json) {
  const body = json?.response?.body ?? json?.body ?? json;
  let items = body?.items?.item ?? body?.items ?? body?.data ?? [];
  if (!Array.isArray(items)) items = items ? [items] : [];
  const total = Number(body?.totalCount ?? json?.totalCount ?? NaN);
  const code = json?.response?.header?.resultCode ?? json?.header?.resultCode;
  const msg = json?.response?.header?.resultMsg ?? json?.header?.resultMsg;
  return { items, total: Number.isFinite(total) ? total : null, code, msg };
}

export class LocalData {
  constructor(key, { minGapMs = 150 } = {}) {
    this.key = key; this.minGapMs = minGapMs; this.last = 0; this.calls = {}; this.resolved = {};
  }

  async page(service, { pageNo = 1, numOfRows = 100, cond = {} } = {}) {
    const spec = SERVICES[service];
    const paths = this.resolved[service] ? [this.resolved[service]] : spec.paths;
    let lastErr;
    for (const p of paths) {
      const url = new URL(`${BASE}/${p}`);
      // 공공데이터포털 키는 이미 인코딩된 값일 수 있어 그대로 붙인다.
      const qs = [`serviceKey=${this.key.includes('%') ? this.key : encodeURIComponent(this.key)}`,
        `pageNo=${pageNo}`, `numOfRows=${numOfRows}`, 'type=json',
        ...Object.entries(cond).map(([k, v]) => `${encodeURIComponent(`cond[${k}]`)}=${encodeURIComponent(v)}`)];
      const full = `${url}?${qs.join('&')}`;
      try {
        const json = await this.#fetch(full, service);
        const out = itemsOf(json);
        if (out.code && !['00', '000', '0', 0].includes(out.code)) throw new Error(`resultCode ${out.code} ${out.msg ?? ''}`);
        this.resolved[service] = p;
        return out;
      } catch (e) { lastErr = e; if (e.code === 'LIMIT') throw e; }
    }
    throw lastErr;
  }

  async #fetch(url, service) {
    for (let attempt = 1; attempt <= 4; attempt++) {
      const wait = this.last + this.minGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      this.last = Date.now();
      this.calls[service] = (this.calls[service] ?? 0) + 1;
      let res, text;
      try {
        res = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
        text = await res.text();
      } catch (e) {
        if (attempt === 4) throw new Error(`인허가 API 연결 실패: ${redact(`${e.message} ${e.cause?.code ?? e.cause?.message ?? e.name ?? ''}`, this.key)}`);
        await sleep(2000 * attempt); continue;
      }
      if (res.status === 429 || res.status >= 500) { log(`인허가 API ${res.status}, 재시도`); await sleep(3000 * attempt); continue; }
      if (/LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS|일일.*초과/.test(text)) throw Object.assign(new Error(`인허가 API 일일 호출 한도 초과 (HTTP ${res.status}, 응답: ${redact(text.slice(0, 300), this.key).replace(/\s+/g, ' ')})`), { code: 'LIMIT', fatal: true });
      if (/SERVICE_KEY_IS_NOT_REGISTERED|SERVICE_KEY_IS_NULL|Unauthorized|Forbidden/.test(text) || res.status === 401 || res.status === 403) throw Object.assign(new Error(`인허가 API 키 오류(${res.status}): 활용신청 승인 여부를 확인하세요. 응답: ${redact(text.slice(0, 160), this.key).replace(/\s+/g, ' ')}`), { fatal: true });
      if (!res.ok) throw new Error(`인허가 API ${res.status}: ${redact(text.slice(0, 200), this.key)}`);
      try { return JSON.parse(text); }
      catch { throw new Error(`JSON이 아닌 응답: ${redact(text.slice(0, 200), this.key)}`); }
    }
    throw new Error('인허가 API 재시도 초과');
  }
}

// 필드 이름이 바뀌어도 버티도록 후보를 차례로 본다.
const pick = (row, keys) => { for (const k of keys) { const v = row[k]; if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim(); } return ''; };

export function normalizeRow(row) {
  return {
    id: pick(row, ['MNG_NO', 'mgtNo', '관리번호']),
    name: pick(row, ['BPLC_NM', 'bplcNm', '사업장명']),
    status: pick(row, ['SALS_STTS_CD', 'trdStateGbn', '영업상태코드']),
    statusName: pick(row, ['SALS_STTS_NM', 'DTL_SALS_STTS_NM', 'trdStateNm', '영업상태명']),
    road: pick(row, ['ROAD_NM_ADDR', 'rdnWhlAddr', '도로명주소']),
    lot: pick(row, ['LOTNO_ADDR', 'siteWhlAddr', '지번주소']),
    x: Number(pick(row, ['CRD_INFO_X', 'x', '좌표정보X'])) || null,
    y: Number(pick(row, ['CRD_INFO_Y', 'y', '좌표정보Y'])) || null,
    opened: pick(row, ['LCPMT_YMD', 'apvPermYmd', '인허가일자']),
    closed: pick(row, ['CLSBIZ_YMD', 'dcbYmd', '폐업일자']),
    org: pick(row, ['OPN_ATMY_GRP_CD', 'opnSfTeamCode', '개방자치단체코드']),
    kind: pick(row, ['MDLCR_INST_BTP_NM', '의료기관종별명']),
    subjects: pick(row, ['MDEXM_SBJCT_CN_NM', 'MDEXM_SBJCT_CN', '진료과목내용명']),
    bizType: pick(row, ['BZSTAT_SE_NM', 'SNTTN_BZSTAT_NM', 'uptaeNm', '업태구분명', '위생업태명']),
  };
}

export const isOpen = (r) => r.status ? /^0?1$/.test(r.status) || /영업|정상/.test(r.statusName) : !/폐업|취소|말소|휴업/.test(r.statusName);
export const isClosed = (r) => /^0?3$/.test(r.status) || /폐업/.test(r.statusName);
