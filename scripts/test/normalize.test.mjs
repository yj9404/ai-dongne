import test from 'node:test';
import assert from 'node:assert/strict';
import { normName, buildIndex, matchName, dongOf, stripRegionSuffix } from '../lib/normalize.mjs';

test('normName strips tails and branches', () => {
  assert.deepEqual(normName('투데이치과의원'), { core: '투데이', branch: '' });
  assert.deepEqual(normName('투데이치과'), { core: '투데이', branch: '' });
  assert.deepEqual(normName('미니쉬치과의원 강남점'), { core: '미니쉬', branch: '강남' });
  assert.deepEqual(normName('스타벅스 강남역점'), { core: '스타벅스', branch: '강남역' });
  assert.equal(normName('(주)준오헤어 압구정점').core, '준오');
});

test('matchName exact, brand, estimated', () => {
  const rows = [
    { name: '투데이치과의원' }, { name: '스타벅스 강남역점' }, { name: '스타벅스 역삼점' }, { name: '서울바른정형외과의원' },
  ];
  const idx = buildIndex(rows);
  assert.equal(matchName('투데이치과', idx).kind, 'exact');
  assert.equal(matchName('스타벅스', idx).kind, 'brand');
  assert.equal(matchName('스타벅스 강남역점', idx).row.name, '스타벅스 강남역점');
  assert.equal(matchName('서울바른정형외과', idx).kind, 'exact');
  assert.equal(matchName('서울바른정형외과의원', idx).kind, 'exact');
  assert.equal(matchName('없는치과', idx).kind, 'none');
});

test('dongOf', () => {
  assert.equal(dongOf('서울특별시 강남구 역삼동 823-1', ''), '역삼동');
  assert.equal(dongOf('', '서울특별시 강남구 테헤란로 1 (역삼동, 빌딩)'), '역삼동');
  assert.equal(dongOf('경기도 성남시 분당구 정자동 1', ''), '정자동');
  assert.equal(dongOf('서울특별시 종로구 종로1가 1', ''), '종로1가');
});

test('stripRegionSuffix', () => {
  assert.equal(stripRegionSuffix('투데이치과-seoul-gangnam', 'seoul-gangnam'), '투데이치과');
});
