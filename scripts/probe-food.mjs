// 음식점 공공데이터를 쓸 수 있는지 점검: 인허가 일반음식점, 상가(상권)정보 반경 조회
const K = process.env.DATA_GO_KR_KEY; const key = K.includes('%') ? K : encodeURIComponent(K);
const hide = (s) => String(s).split(K).join('***').split(key).join('***').replace(/\s+/g, ' ');
const note = (t, b) => console.log(`::notice title=${t}::${hide(b).slice(0, 1500)}`);
const P = 'https://apis.data.go.kr/';
const T = {
  'general_restaurants_v2': `${P}1741000/general_restaurants_v2/info_v2?serviceKey=${key}&pageNo=1&numOfRows=2&type=json&cond%5BOPN_ATMY_GRP_CD%3A%3AEQ%5D=3220000&cond%5BSALS_STTS_CD%3A%3AEQ%5D=01`,
  'general_restaurants': `${P}1741000/general_restaurants/info?serviceKey=${key}&pageNo=1&numOfRows=2&type=json`,
  'rest_cafes_v2': `${P}1741000/rest_cafes_v2/info_v2?serviceKey=${key}&pageNo=1&numOfRows=1&type=json&cond%5BOPN_ATMY_GRP_CD%3A%3AEQ%5D=3220000`,
  'sdsc2-radius': `${P}B553077/api/open/sdsc2/storeListInRadius?serviceKey=${key}&pageNo=1&numOfRows=2&radius=500&cx=127.0250&cy=37.5046&indsLclsCd=I2&type=json`,
  'seoul-file': 'http://datafile.seoul.go.kr/bigfile/iot/inf/nio_download.do?infId=OA-16094&seqNo=&seq=1&infSeq=1',
  'localdata-file': 'https://file.localdata.go.kr/file/general_restaurants/info',
};
for (const [n, u] of Object.entries(T)) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(40000) }); const b = await r.text(); note(n, `HTTP ${r.status} ${r.headers.get('content-type')} ${b.length}자: ${b.slice(0, 900)}`); }
  catch (e) { note(n, `실패 ${e.message} ${e.cause?.code ?? ''}`); }
}
