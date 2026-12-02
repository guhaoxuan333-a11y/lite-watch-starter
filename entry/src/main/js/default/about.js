import router from '@system.router';

export default {
  data: { version: '0.1' },
  onInit: function () {},
  onReady: function () {},
  onShow: function () {},
  onDestroy: function () {},
  backMenu: function () {
    router.replace({ uri: 'pages/menu/menu' });
  }
};