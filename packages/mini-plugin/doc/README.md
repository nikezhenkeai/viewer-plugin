# 插件文档标题

### 1、在app.json 文件中引用插件

```json
"plugins": {
    "transfer-plugin": {
      "version": "1.0.0",
      "provider": "wx1aec1d10700eb10c"
    }
  }
```

### 2、在 js 文件中引用

```js
const plugin = requirePlugin('transfer-plugin')
// 提供事件处理函数供插件调用宿主小程序接口
wx.pluginEventHandler = (api: string, data: Record<string, any>) => {
  console.log('pluginEventHandler', api, data);
  switch (api) {
    case 'login':
      return login(data.url, data.params);
    case 'createOrder':
      return createOrder(data.url, data.params);
    case 'ImageActive':
      authStore.setIsImageActive(data.params);
      return;
    default:
      return null;
  }
};
// 初始话
plugin.init(wx);
// 获取webview的src数据地址
const url = plugin.getWebFullUrl('https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/timi-activity/gs-viewer/models/showcase/acg_street/700k/acg.json');
```

