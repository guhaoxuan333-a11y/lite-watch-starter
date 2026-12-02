import router from '@system.router';
import { PROV_CODES, PROV_NAMES, PROV_BOUNDS } from '../../app.js';

export default {
  data: { names: [] },
  onInit: function () {
    var arr = [];
    for (var i = 0; i < PROV_NAMES.length; i++) {
      arr.push(PROV_CODES[i] === 'HL' ? '黑龙江 (<=45.80N)' : PROV_NAMES[i]);
    }
    this.names = arr;
  },
  onReady: function () {},
  onShow: function () {},
  onDestroy: function () {},
  backMenu: function () { router.replace({ uri: 'pages/menu/menu' }); },
  pick: function (idx) {
    var st = this.$app.$def.store;
    var cLat = PROV_BOUNDS[idx * 6 + 4], cLon = PROV_BOUNDS[idx * 6 + 5];
    st.pIdx = idx; st.viewLat = cLat; st.viewLon = cLon;
    st.gpsLat = cLat; st.gpsLon = cLon; st.follow = true;
    st.lats = [cLat]; st.lons = [cLon]; st.meters = 0;
    st.navLats = []; st.navLons = []; st.navIdx = 0; st.navActive = false;
    router.replace({ uri: 'pages/index/index' });
  }
};