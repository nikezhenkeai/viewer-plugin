#!/usr/bin/env node

/**
 * 发布脚本
 * 发布时移除 development 条件导出，发布完恢复
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const packageJsonPath = path.resolve(__dirname, '../package.json');

// 读取原始内容
const originalContent = fs.readFileSync(packageJsonPath, 'utf-8');
const pkg = JSON.parse(originalContent);

// 备份 development 字段
const exportsRoot = pkg.exports['.'];
const typesDevelopment = exportsRoot.types?.development;
const rootDevelopment = exportsRoot.development;

// 移除 development 字段
if (exportsRoot.types?.development) {
  delete exportsRoot.types.development;
}
if (exportsRoot.development) {
  delete exportsRoot.development;
}

// 写入修改后的 package.json
fs.writeFileSync(packageJsonPath, JSON.stringify(pkg, null, 2) + '\n', 'utf-8');
console.log('✓ 已移除 development 条件导出');

try {
  // 执行发布
  console.log('📦 开始pack...');
  execSync('npm run build && npm version patch && npm pack', {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
  });
  console.log('✓ pack成功');
} catch (error) {
  console.error('✗ pack失败:', error.message);
} finally {
  // 读取发布后的 package.json（包含新版本号）
  const publishedPkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
  const newVersion = publishedPkg.version;

  // 恢复原始配置，但保留新版本号
  const originalPkg = JSON.parse(originalContent);
  originalPkg.version = newVersion;

  // 写回
  fs.writeFileSync(packageJsonPath, JSON.stringify(originalPkg, null, 2) + '\n', 'utf-8');
  console.log(`✓ 已恢复 package.json（版本号: ${newVersion}）`);
}
