import router from '@system.router';
import geolocation from '@system.geolocation';
import brightness from '@system.brightness';
import vibrator from '@system.vibrator';
import { MAX_NORTH_LAT, MAX_WP, PROV_NAMES, wgs84ToGcj02, distMeters, bearingDeg } from '../../app.js';

var TILE_SIZE = 160, HALF = 233, DEG2RAD = Math.PI / 180;
var ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];

function toPx(lat, lon, z) {
  var sc = Math.pow(2, z) * TILE_SIZE;
  var x = ((lon + 180) / 360) * sc;
  var s = Math.sin(lat * DEG2RAD);
  var y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * sc;
  return [x, y];
}
function drawDashedLine(ctx, x1, y1, x2, y2, dashLen, gapLen) {
  var dx = x2 - x1, dy = y2 - y1, total = Math.sqrt(dx * dx + dy * dy);
  if (total < 1) return;
  var ux = dx / total, uy = dy / total, pos = 0;
  ctx.beginPath();
  while (pos < total) {
    var end = pos + dashLen;
    if (end > total) end = total;
    ctx.moveTo(x1 + ux * pos, y1 + uy * pos);
    ctx.lineTo(x1 + ux * end, y1 + uy * end);
    pos += dashLen + gapLen;
  }
  ctx.stroke();
}

export default {
  data: {
    showTiles: true, hudVisible: true, pickMode: false, navBanner: false,
    arcText: '江苏 · Z10', navLine1: '', navLine2: '', pickAddText: '+航点(0)',
    tiles: [
      { src: '', x: 0, y: 0, s: 160 }, { src: '', x: 0, y: 0, s: 160 }, { src: '', x: 0, y: 0, s: 160 },
      { src: '', x: 0, y: 0, s: 160 }, { src: '', x: 0, y: 0, s: 160 }, { src: '', x: 0, y: 0, s: 160 },
      { src: '', x: 0, y: 0, s: 160 }, { src: '', x: 0, y: 0, s: 160 }, { src: '', x: 0, y: 0, s: 160 }
    ]
  },
  onInit: function () { this.st = this.$app.$def.store; this.lx = 0; this.ly = 0; this.moved = false; },
  onReady: function () {
    this.ctx = this.$refs.trackCanvas.getContext('2d');
    brightness.setKeepScreenOn({ keepScreenOn: this.st.keepScreenOn && this.st.gpsSubscribed });
    if (this.st.gpsSubscribed) this.startGps();
    this.render();
  },
  onShow: function () { this.$element('rootStack').focus(); this.render(); },
  onDestroy: function () {
    geolocation.unsubscribe();
    brightness.setKeepScreenOn({ keepScreenOn: false });
  },
  startGps: function () {
    var that = this;
    geolocation.subscribe({
      coordType: 'wgs84',
      success: function (data) {
        var g = wgs84ToGcj02(data.latitude, data.longitude);
        that.st.gpsLat = g[0] > MAX_NORTH_LAT ? MAX_NORTH_LAT : g[0];
        that.st.gpsLon = g[1];
        if (that.st.recording) that.$app.$def.pushTrackPoint(that.st.gpsLat, that.st.gpsLon);
        if (that.st.follow) { that.st.viewLat = that.st.gpsLat; that.st.viewLon = that.st.gpsLon; }
        that.checkRelayArrival();
        that.render();
      },
      fail: function () {}
    });
  },
  checkRelayArrival: function () {
    var st = this.st;
    if (!st.navActive || st.navIdx >= st.navLats.length) return;
    var d = distMeters(st.gpsLat, st.gpsLon, st.navLats[st.navIdx], st.navLons[st.navIdx]);
    if (d <= st.arriveDist) {
      if (st.navIdx < st.navLats.length - 1) {
        st.navIdx++;
        vibrator.vibrate({ mode: 'short' });
      } else {
        st.navIdx = st.navLats.length;
        st.navActive = false;
        vibrator.vibrate({ mode: 'long' });
      }
    }
  },
  onRotate: function (e) {
    var nz = this.st.zoom + (e.value > 0 ? 1 : -1);
    if (nz < 10) nz = 10; if (nz > 15) nz = 15;
    this.st.zoom = nz; this.render();
  },
  addWp: function () {
    var st = this.st;
    if (st.navLats.length >= MAX_WP) return;
    st.navLats.push(st.viewLat > MAX_NORTH_LAT ? MAX_NORTH_LAT : st.viewLat);
    st.navLons.push(st.viewLon);
    this.render();
  },
  undoWp: function () {
    if (this.st.navLats.length > 0) { this.st.navLats.pop(); this.st.navLons.pop(); this.render(); }
  },
  finishPick: function () {
    this.st.pickMode = false;
    if (this.st.navLats.length > 0) { this.st.navIdx = 0; this.st.navActive = true; this.st.follow = true; }
    this.render();
  },
  render: function () {
    var st = this.st;
    this.showTiles = !st.pureCanvas;
    this.pickMode = st.pickMode;
    this.pickAddText = '+航点(' + st.navLats.length + ')';
    this.navBanner = st.navActive && !st.pickMode && st.navIdx < st.navLats.length;
    this.arcText = PROV_NAMES[st.pIdx] + ' · Z' + st.zoom;
    if (this.navBanner) {
      var dn = distMeters(st.gpsLat, st.gpsLon, st.navLats[st.navIdx], st.navLons[st.navIdx]);
      var br = bearingDeg(st.gpsLat, st.gpsLon, st.navLats[st.navIdx], st.navLons[st.navIdx]);
      var rem = dn;
      for (var r = st.navIdx; r < st.navLats.length - 1; r++) {
        rem += distMeters(st.navLats[r], st.navLons[r], st.navLats[r + 1], st.navLons[r + 1]);
      }
      this.navLine1 = ARROWS[Math.round(br / 45) % 8] + ' ' + Math.round(dn) + 'm · WP ' + (st.navIdx + 1) + '/' + st.navLats.length;
      this.navLine2 = '总余 ' + (rem >= 1000 ? (rem / 1000).toFixed(2) + 'km' : Math.round(rem) + 'm');
    }
    var cp = toPx(st.viewLat, st.viewLon, st.zoom), cx = cp[0], cy = cp[1];
    if (this.showTiles) {
      var drawPx = TILE_SIZE * Math.pow(2, st.zoom - 10);
      var tx0 = Math.floor(cx / drawPx), ty0 = Math.floor(cy / drawPx);
      var bl = HALF - (cx - tx0 * drawPx), bt = HALF - (cy - ty0 * drawPx), k = 0;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          this.tiles[k].s = drawPx;
          this.tiles[k].x = Math.round(bl + dx * drawPx);
          this.tiles[k].y = Math.round(bt + dy * drawPx);
          this.tiles[k].src = 'common/t/' + (tx0 + dx) + '/' + (ty0 + dy) + '.png';
          k++;
        }
      }
    }
    if (!this.ctx) return;
    this.ctx.clearRect(0, 0, 466, 466);
    if (st.navLats.length > 1) {
      this.ctx.strokeStyle = '#fbbf24'; this.ctx.lineWidth = 4; this.ctx.beginPath();
      for (var w = 0; w < st.navLats.length; w++) {
        var wp = toPx(st.navLats[w], st.navLons[w], st.zoom);
        if (w === 0) this.ctx.moveTo(HALF + wp[0] - cx, HALF + wp[1] - cy);
        else this.ctx.lineTo(HALF + wp[0] - cx, HALF + wp[1] - cy);
      }
      this.ctx.stroke();
    }
    if (st.navActive && st.navIdx < st.navLats.length) {
      var gp = toPx(st.gpsLat, st.gpsLon, st.zoom), tp = toPx(st.navLats[st.navIdx], st.navLons[st.navIdx], st.zoom);
      this.ctx.strokeStyle = '#22d3ee'; this.ctx.lineWidth = 3;
      drawDashedLine(this.ctx, HALF + gp[0] - cx, HALF + gp[1] - cy, HALF + tp[0] - cx, HALF + tp[1] - cy, 8, 6);
    }
    if (st.lats.length > 1) {
      this.ctx.strokeStyle = '#60a5fa'; this.ctx.lineWidth = 4; this.ctx.beginPath();
      for (var i = 0; i < st.lats.length; i++) {
        var pt = toPx(st.lats[i], st.lons[i], st.zoom);
        if (i === 0) this.ctx.moveTo(HALF + pt[0] - cx, HALF + pt[1] - cy);
        else this.ctx.lineTo(HALF + pt[0] - cx, HALF + pt[1] - cy);
      }
      this.ctx.stroke();
    }
    if (st.pickMode) {
      this.ctx.strokeStyle = '#22d3ee'; this.ctx.lineWidth = 2; this.ctx.beginPath();
      this.ctx.moveTo(HALF - 22, HALF); this.ctx.lineTo(HALF + 22, HALF);
      this.ctx.moveTo(HALF, HALF - 22); this.ctx.lineTo(HALF, HALF + 22);
      this.ctx.stroke();
    }
  },
  onTouchStart: function (e) { this.lx = e.touches[0].globalX; this.ly = e.touches[0].globalY; this.moved = false; },
  onTouchMove: function (e) {
    var dx = e.touches[0].globalX - this.lx, dy = e.touches[0].globalY - this.ly;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) this.moved = true;
    if (!this.moved) return;
    this.lx = e.touches[0].globalX; this.ly = e.touches[0].globalY; this.st.follow = false;
    var sc = Math.pow(2, this.st.zoom) * TILE_SIZE;
    this.st.viewLon -= (dx / sc) * 360;
    this.st.viewLat += (dy / sc) * 360 * Math.cos(this.st.viewLat * DEG2RAD);
    this.render();
  },
  onTouchEnd: function () { if (!this.moved && !this.st.pickMode) this.hudVisible = !this.hudVisible; },
  openMenu: function () { router.replace({ uri: 'pages/menu/menu' }); }
};