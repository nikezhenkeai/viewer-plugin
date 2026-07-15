```shell
# 使用方法

npm i @tencent/viewer-sdk@latest

import { ViewerSDK } from "@tencent/viewer-sdk";

const viewerSDK = new ViewerSDK();

await viewerSDK.init({
    container: containerRef.value,
    sceneUrl: urlParams.sceneUrl,
    characterInfo,
    defaultOperationMode: 'dual',
    enableCliffDetection: true,
    cliffDetectionMode: 'slide',
    cliffDetectionConfig: {
      enabled: true,
      checkDistance: 1.2,
      maxFallDistance: 3.0,
      safetyMargin: 0.3,
    },
  });

```
