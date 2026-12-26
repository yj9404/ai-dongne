import proj4 from 'proj4';
// 인허가 좌표: Bessel 중부원점TM(EPSG:5174)
proj4.defs('EPSG:5174', '+proj=tmerc +lat_0=38 +lon_0=127.0028902777778 +k=1 +x_0=200000 +y_0=500000 +ellps=bessel +units=m +no_defs +towgs84=-115.80,474.99,674.11,1.16,-2.31,-1.63,6.43');
export function toWgs84(x, y) {
  if (!x || !y) return null;
  const [lon, lat] = proj4('EPSG:5174', 'WGS84', [x, y]);
  if (!(lat > 32 && lat < 39.5 && lon > 124 && lon < 132)) return null;
  return [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5];
}
