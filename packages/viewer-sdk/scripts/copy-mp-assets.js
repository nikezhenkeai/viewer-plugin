const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const srcMpDir = path.join(rootDir, 'src', 'mp');

// 1. 把 src/mp 的静态资源复制到 dist/cjs/mp 和 dist/esm/mp（保持原文件名）
const distTargets = [
  path.join(rootDir, 'dist', 'cjs', 'mp'),
  path.join(rootDir, 'dist', 'esm', 'mp'),
];
const mpStaticFiles = ['component.json', 'component.wxml', 'component.wxss'];

for (const targetDir of distTargets) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const file of mpStaticFiles) {
    const src = path.join(srcMpDir, file);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, path.join(targetDir, file));
    }
  }
}

// 2. 把 src/mp/component.* 同步到 miniprogram_dist/index.*（改名为 index）
//    webpack 只输出 index.js，wxml/wxss/json 需要手动同步
const miniprogramDistDir = path.join(rootDir, 'miniprogram_dist');
fs.mkdirSync(miniprogramDistDir, { recursive: true });

const staticFileMap = [
  { src: 'component.wxml', dest: 'index.wxml' },
  { src: 'component.wxss', dest: 'index.wxss' },
  { src: 'component.json', dest: 'index.json' },
];

for (const { src, dest } of staticFileMap) {
  const srcFile = path.join(srcMpDir, src);
  if (fs.existsSync(srcFile)) {
    fs.copyFileSync(srcFile, path.join(miniprogramDistDir, dest));
  }
}

console.log('[copy-mp-assets] done');
