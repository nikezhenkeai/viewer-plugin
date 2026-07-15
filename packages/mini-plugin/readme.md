# QQ 音乐

## 开发

typscript + less

微信小程序开发者工具导入根目录

# 账号
appid: wx7dd995a95de8b93d


## 目录结构

- miniapp-linker: 独立分包，存放hippy连接小程序功能（提供给第三方使用部分）
- components: 组件
- data-center: 基于 `rxjs` 的 `store`
- infrastructures: 基建
- libs: 第三方库
- pages: 页面
- static: 静态资源，包括字体图片音频等
- utils: 工具函数

## rxjs
由于微信/手Q不支持 `rxjs/operators` 这种形式的子目录导入，这里必须采用 `UMD` 包。

注意：调用时需要写明完整路径，例如 `rxjs/index.d.ts` ，微信/手Q无法识别 `**/*/index` 这种路径缩写。

注意：实测 RxJS@7 在小程序环境中存在种种诡异的错误（例如 `delay`、`concatMap` 等操作符会导致源提前完成），因此回滚到 RxJS@6。

使用到的文件（在 `node_modules/rxjs/dist/` 目录中）：

- `types/`
- `bundles/index.js`
- `bundles/index.js.map`
- 最近更新版本：rxjs@6.6.7
- 最近更新日期：2021-12-22