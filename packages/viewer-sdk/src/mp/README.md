# @tencent/viewer-sdk/mp

## 微信小程序组件用法

在小程序页面或组件的 json 中注册：

```json
{
  "usingComponents": {
    "glb-viewer-mp": "@tencent/viewer-sdk/mp/component-entry"
  }
}
```

然后在模板中直接使用：

```xml
<glb-viewer-mp
  model-url="{{modelUrl}}"
  width="375"
  height="520"
  bind:load="onViewerLoad"
  bind:error="onViewerError"
/>
```

支持属性：
- `modelUrl`
- `width`
- `height`
- `pixelRatio`
- `type`
- `enableZoom`
- `autoRotate`
- `autoRotateSpeed`
- `shadows`
- `groundOpacity`
