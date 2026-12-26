// 업종 6개. genrankKey는 빌드 때 /regions의 leaves 키에서 패턴으로 찾는다.
export const CATEGORIES = [
  { id: 'dental', ko: '치과', keyPattern: /dental/, service: 'clinics', unit: '곳',
    test: (r) => /치과/.test(r.kind) || (!r.kind && /치과/.test(r.name)) },
  { id: 'derm', ko: '피부과', keyPattern: /derma|skin/, service: 'clinics', unit: '곳',
    test: (r) => isMedClinic(r) && (/피부/.test(r.name) || firstSubject(r) === '피부과') },
  { id: 'oriental', ko: '한의원', keyPattern: /oriental|korean-med|hanbang|kmed/, service: 'clinics', unit: '곳',
    test: (r) => /한의원|한방/.test(r.kind) || (!r.kind && /한의원/.test(r.name)) },
  { id: 'ortho', ko: '정형외과', keyPattern: /ortho/, service: 'clinics', unit: '곳',
    test: (r) => isMedClinic(r) && (/정형/.test(r.name) || firstSubject(r) === '정형외과') },
  { id: 'cafe', ko: '카페', keyPattern: /cafe|coffee/, service: 'rest_cafes', unit: '곳',
    test: (r) => !r.bizType || /커피|카페|까페/.test(r.bizType) || /카페|커피|coffee|cafe/i.test(r.name) },
  { id: 'hair', ko: '미용실', keyPattern: /hair|salon|beauty/, service: 'beauty_salons', unit: '곳',
    test: (r) => !r.bizType || /일반|헤어/.test(r.bizType) },
];

function isMedClinic(r) { return !r.kind || (/의원/.test(r.kind) && !/치과|한의/.test(r.kind)); }
function firstSubject(r) { return String(r.subjects || '').split(/[,\s/]+/).filter(Boolean)[0] || ''; }

export const byId = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
