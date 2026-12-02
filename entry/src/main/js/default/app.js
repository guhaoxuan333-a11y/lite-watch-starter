// 华为 Lite Wearable API 6 全局扁平状态仓 (50KB 堆内存红线)
var DEG2RAD = Math.PI / 180;
var EARTH_R = 6378137;
var MAX_PTS = 250;
var DIST_FILTER = 8;

export var MAX_NORTH_LAT = 45.80;
export var MAX_WP = 20;
export var PROV_CODES = ["BJ","TJ","HE","SX","LN","JL","HL","SH","JS","ZJ","AH","FJ","JX","SD","HA","HB","HN","GD","GX","HI","CQ","SC","GZ","YN","SN","GS"];
export var PROV_NAMES = ["北京","天津","河北","山西","辽宁","吉林","黑龙江","上海","江苏","浙江","安徽","福建","江西","山东","河南","湖北","湖南","广东","广西","海南","重庆","四川","贵州","云南","陕西","甘肃"];
export var PROV_BOUNDS = [39.44,41.06,115.42,117.51,39.9042,116.4074,38.56,40.25,116.71,118.06,39.0842,117.2009,36.05,42.62,113.45,119.85,38.0428,114.5149,34.58,40.74,110.24,114.55,37.8706,112.5489,38.72,43.49,118.88,125.79,41.8057,123.4315,40.86,45.8,121.63,131.31,43.8171,125.3235,43.42,45.8,123.5,133.5,45.75,126.63,30.67,31.88,120.85,122.12,31.2304,121.4737,30.75,35.13,116.36,121.95,32.0415,118.7841,27.04,31.18,118.02,123.15,30.2741,120.1551,29.39,34.65,114.88,119.65,31.8206,117.2272,23.54,28.31,115.84,120.72,26.0745,119.2965,24.48,30.08,113.57,118.48,28.6829,115.8582,34.38,38.4,114.79,122.71,36.6512,117.1201,31.38,36.37,110.36,116.65,34.7466,113.6254,29.03,33.27,108.36,116.13,30.5928,114.3055,24.64,30.13,108.78,114.26,28.2282,112.9388,20.22,25.52,109.66,117.31,23.1291,113.2644,20.9,26.39,104.45,112.06,22.817,108.3665,18.15,20.16,108.61,111.05,20.0174,110.3492,28.16,32.2,105.28,110.19,29.563,106.5516,26.05,34.31,97.35,108.55,30.5728,104.0668,24.62,29.22,103.6,109.59,26.647,106.6302,21.14,29.25,97.53,106.19,25.0389,102.7183,31.7,39.59,105.49,111.24,34.3416,108.9398,32.59,42.79,92.34,108.71,36.0611,103.8343];

function outChina(lat, lon) {
  return lon < 72.004 || lon > 137.8347 || lat < 0.8293 || lat > 55.8271;
}
export function wgs84ToGcj02(lat, lon) {
  if (outChina(lat, lon)) return [lat, lon];
  var a = 6378245.0, ee = 0.00669342162296594323, x = lon - 105.0, y = lat - 35.0;
  var dLat = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  dLat += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
  dLat += (20 * Math.sin(y * Math.PI) + 40 * Math.sin(y / 3 * Math.PI)) * 2 / 3;
  dLat += (160 * Math.sin(y / 12 * Math.PI) + 320 * Math.sin(y * Math.PI / 30)) * 2 / 3;
  var dLon = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  dLon += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
  dLon += (20 * Math.sin(x * Math.PI) + 40 * Math.sin(x / 3 * Math.PI)) * 2 / 3;
  dLon += (150 * Math.sin(x / 12 * Math.PI) + 300 * Math.sin(x / 30 * Math.PI)) * 2 / 3;
  var rl = lat * DEG2RAD, mg = Math.sin(rl); mg = 1 - ee * mg * mg;
  var sq = Math.sqrt(mg);
  dLat = (dLat * 180) / ((a * (1 - ee)) / (mg * sq) * Math.PI);
  dLon = (dLon * 180) / (a / sq * Math.cos(rl) * Math.PI);
  return [lat + dLat, lon + dLon];
}
export function distMeters(lat1, lon1, lat2, lon2) {
  var dLat = (lat2 - lat1) * DEG2RAD, dLon = (lon2 - lon1) * DEG2RAD;
  var k = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
          Math.cos(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) *
          Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_R * Math.atan2(Math.sqrt(k), Math.sqrt(1 - k));
}
export function bearingDeg(lat1, lon1, lat2, lon2) {
  var y = Math.sin((lon2 - lon1) * DEG2RAD) * Math.cos(lat2 * DEG2RAD);
  var x = Math.cos(lat1 * DEG2RAD) * Math.sin(lat2 * DEG2RAD) -
          Math.sin(lat1 * DEG2RAD) * Math.cos(lat2 * DEG2RAD) * Math.cos((lon2 - lon1) * DEG2RAD);
  return (Math.atan2(y, x) / DEG2RAD + 360) % 360;
}

export default {
  store: {
    pIdx: 8, zoom: 10, gpsSubscribed: true, keepScreenOn: true,
    recording: true, pureCanvas: false, follow: true,
    viewLat: PROV_BOUNDS[8 * 6 + 4], viewLon: PROV_BOUNDS[8 * 6 + 5],
    gpsLat: PROV_BOUNDS[8 * 6 + 4], gpsLon: PROV_BOUNDS[8 * 6 + 5],
    lats: [PROV_BOUNDS[8 * 6 + 4]], lons: [PROV_BOUNDS[8 * 6 + 5]], meters: 0,
    navLats: [], navLons: [], navIdx: 0, navActive: false, pickMode: false, arriveDist: 25
  },
  pushTrackPoint: function (lat, lon) {
    var st = this.store, n = st.lats.length;
    var d = distMeters(st.lats[n - 1], st.lons[n - 1], lat, lon);
    if (d < DIST_FILTER) return false;
    st.lats.push(lat); st.lons.push(lon); st.meters += d;
    if (st.lats.length > MAX_PTS) {
      var h = Math.floor(st.lats.length / 2), nl = [], nlo = [];
      for (var i = 0; i < st.lats.length; i++) {
        if (i >= h || i % 2 === 0) { nl.push(st.lats[i]); nlo.push(st.lons[i]); }
      }
      st.lats = nl; st.lons = nlo;
    }
    return true;
  },
  onCreate: function () {},
  onDestroy: function () {}
};