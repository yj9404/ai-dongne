import fs from 'node:fs';
import path from 'node:path';

const GEN = path.join(process.cwd(), 'src/generated');
export const index = JSON.parse(fs.readFileSync(path.join(GEN, 'index.json'), 'utf8'));
export const places: any[] = JSON.parse(fs.readFileSync(path.join(GEN, 'places.json'), 'utf8'));
export const loadPage = (cat: string, region: string) => JSON.parse(fs.readFileSync(path.join(GEN, 'pages', `${cat}--${region}.json`), 'utf8'));

export const catById: Record<string, any> = Object.fromEntries(index.categories.map((c: any) => [c.id, c]));
export const regionBySlug: Record<string, any> = Object.fromEntries(index.regions.map((r: any) => [r.slug, r]));

export function pct(rate: number | null | undefined) {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return '–';
  const p = rate * 100;
  if (p > 0 && p < 1) return `${p.toFixed(1)}%`;
  return `${Math.round(p)}%`;
}
export const num = (n: number) => (n ?? 0).toLocaleString('ko-KR');
export function weekLabel(w: string) { return w ? `${w} 주 측정` : ''; }

// GenRank 공개 페이지 주소 (방 msg365에서 실제 페이지로 확인한 형식)
const GR = 'https://www.genrank.com/ko-kr';
export const grCategory = (key: string) => `${GR}/c/${key}`;
export const grQuestion = (slug: string) => `${GR}/q/${slug}`;
export const grEntity = (slug: string) => `${GR}/e/${encodeURIComponent(slug)}`;

export const TYPE_KO: Record<string, string> = {
  portal: '포털', social: 'SNS', community: '커뮤니티', directory: '지도·예약', shopping: '쇼핑', media: '언론', reference: '백과·참고', public: '공공기관', other: '기타 사이트',
};
export const MODEL_KO: Record<string, string> = {
  'naver-ai-overview': '네이버 AI 브리핑', 'naver-ai-mode': '네이버 AI 모드', 'google-ai-overview': '구글 AI 개요',
};
export const modelName = (id: string, models: any[] = []) => MODEL_KO[id] ?? models.find((m) => m.id === id)?.name ?? id;
export const placeHref = (slug: string) => `/place/${encodeURIComponent(slug)}`;
