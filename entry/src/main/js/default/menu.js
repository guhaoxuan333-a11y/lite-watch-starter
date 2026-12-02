import router from '@system.router';
import { PROV_NAMES } from '../../app.js';

export default {
  data: { wpCount: 0, navBtnText: '开始导航', provName: '江苏', gpsText: '开启', brightText: '开启', recText: '开启', bgText: '关闭' },
  onInit: function () { this.st = this.$app.$def.store; this.sync(); },
  onReady: function () {},
  onShow: function () { this.sync(); },
  onDestroy: function () {},
  sync: function () {
    this.wpCount = this.st.navLats.length;
    this.navBtnText = this.st.navActive ? '停止接力导航' : '开始接力导航';
    this.provName = PROV_NAMES[this.st.pIdx];
    this.gpsText = this.st.gpsSubscribed ? '开启' : '关闭';
    this.brightText = this.st.keepScreenOn ? '开启' : '关闭';
    this.recText = this.st.recording ? '开启' : '暂停';
    this.bgText = this.st.pureCanvas ? '开启' : '关闭';
  },
  backMap: function () { router.replace({ uri: 'pages/index/index' }); },
  enterPick: function () { this.st.pickMode = true; router.replace({ uri: 'pages/index/index' }); },
  toggleNav: function () { if (this.st.navLats.length > 0) { this.st.navActive = !this.st.navActive; if (this.st.navIdx >= this.st.navLats.length) this.st.navIdx = 0; this.sync(); } },
  skipWp: function () { if (this.st.navActive && this.st.navIdx < this.st.navLats.length - 1) { this.st.navIdx++; this.sync(); } },
  clearWp: function () { this.st.navLats = []; this.st.navLons = []; this.st.navIdx = 0; this.st.navActive = false; this.sync(); },
  openProv: function () { router.replace({ uri: 'pages/province/province' }); },
  toggleGps: function () { this.st.gpsSubscribed = !this.st.gpsSubscribed; this.sync(); },
  toggleBright: function () { this.st.keepScreenOn = !this.st.keepScreenOn; this.sync(); },
  toggleRec: function () { this.st.recording = !this.st.recording; this.sync(); },
  toggleCanvas: function () { this.st.pureCanvas = !this.st.pureCanvas; this.sync(); },
  recenter: function () { this.st.follow = true; this.st.viewLat = this.st.gpsLat; this.st.viewLon = this.st.gpsLon; router.replace({ uri: 'pages/index/index' }); },
  openAbout: function () { router.replace({ uri: 'pages/about/about' }); }
};