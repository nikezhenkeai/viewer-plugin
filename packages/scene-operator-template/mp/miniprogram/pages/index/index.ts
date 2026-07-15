Page({
  baseUrl: 'https://res.cymini.qq.com/team6-base/gs-viewer2/index.html',
  data: {
    url: '',
  },

  onLoad(options) {
    console.log('onLoad', options);
    const { sceneUrl } = options;
    let url = this.baseUrl;
    if (sceneUrl) {
      url += `#/viewer2?sceneUrl=${sceneUrl}`;
    }
    console.log('url==', url);
    this.setData({
      url,
    });
  },
  onShow() {},
});
