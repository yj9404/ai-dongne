// 행정동 경계(vuski/admdongkor, 통계청 SGIS 기반, CC BY 4.0·공공누리 1유형)를 단순화해 data/geo/에 둔다.
// 한 번만 돌리면 되는 준비 작업이라 결과 파일을 저장소에 넣는다. 다시 만들 때:
//   curl -o /tmp/hjd.geojson https://raw.githubusercontent.com/vuski/admdongkor/master/ver20261001/HangJeongDong_ver20261001.geojson
//   npx mapshaper -i /tmp/hjd.geojson -filter-fields adm_nm,sgg,sggnm,sidonm -simplify 12% keep-shapes -o /tmp/dong.json format=geojson precision=0.0001
//   npx mapshaper -i /tmp/hjd.geojson -dissolve sido -simplify 1.5% keep-shapes -filter-islands min-area=20km2 -o /tmp/sido.json format=geojson precision=0.001
//   node scripts/make-geo.mjs /tmp/dong.json /tmp/sido.json
import path from 'node:path';
import { ROOT, readJson, writeJson, log } from './lib/util.mjs';

const [dongFile, sidoFile] = process.argv.slice(2);
const dong = await readJson(dongFile);
const sido = await readJson(sidoFile);
const regionMap = await readJson(path.join(ROOT, 'data/region-map.json'));
const nos = (s) => String(s || '').replace(/\s+/g, '');
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);

for (const reg of regionMap.regions) {
  const [sidoName, ...rest] = reg.admin.split(' ');
  const city = nos(rest.join(''));
  const feats = dong.features.filter((f) => {
    const p = f.properties;
    if (p.sidonm !== sidoName) return false;
    const sgg = nos(p.sggnm);
    if (!sgg.startsWith(city)) return false;
    return !reg.districts?.length || reg.districts.some((d) => sgg.includes(d));
  });
  if (!feats.length) { log(`경계 없음: ${reg.slug} (${reg.admin})`); continue; }
  const dongs = feats.map((f) => ({ name: f.properties.adm_nm.split(' ').pop(), rings: polys(f.geometry).map((poly) => poly[0]) }));
  let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
  for (const d of dongs) for (const r of d.rings) for (const [x, y] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  await writeJson(path.join(ROOT, 'data/geo/regions', `${reg.slug}.json`), { bbox: [x0, y0, x1, y1], dongs });
}
await writeJson(path.join(ROOT, 'data/geo/korea.json'), { sido: sido.features.map((f) => ({ rings: polys(f.geometry).map((p) => p[0]) })) });
log('경계 파일을 data/geo/에 만들었어요');
