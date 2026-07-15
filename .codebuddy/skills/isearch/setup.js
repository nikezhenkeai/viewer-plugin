#!/usr/bin/env node
/**
 * iSearch CLI 跨平台安装脚本
 * 功能：检测操作系统和 CPU 架构，下载对应平台的 CLI 二进制文件
 *       支持版本检查：从制品库获取最新版本号，本地版本低于远程时自动更新
 *
 * 用法：node setup.js
 *
 * 无任何第三方依赖，仅使用 Node.js 内置模块。
 */

const os = require('os');
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// ==================== 配置 ====================
const SKILL_DIR = __dirname;
const BIN_DIR = path.join(SKILL_DIR, 'bin');
const BINARY_NAME = 'isearch';
const ARTIFACT_BASE_URL = 'https://mirrors.tencent.com/repository/generic/zyp-so/skill-cli/latest';

// ==================== 工具函数 ====================

function log(msg) {
  process.stdout.write(msg + '\n');
}

/**
 * HTTP(S) GET 请求，返回 Buffer
 * 自动跟随重定向（最多 5 次）
 */
function httpGet(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));

    const client = url.startsWith('https') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'isearch-setup/1.0' } }, (res) => {
      // 处理重定向
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        let redirectUrl = res.headers.location;
        if (redirectUrl.startsWith('/')) {
          const parsed = new URL(url);
          redirectUrl = `${parsed.protocol}//${parsed.host}${redirectUrl}`;
        }
        return resolve(httpGet(redirectUrl, maxRedirects - 1));
      }

      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode}`));
      }

      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(30000, () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });
  });
}

/**
 * 下载文件并保存到磁盘
 */
async function downloadFile(url, destPath) {
  const data = await httpGet(url);
  const dir = path.dirname(destPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(destPath, data);
  return data;
}

/**
 * 下载文本内容
 */
async function downloadText(url) {
  const data = await httpGet(url);
  return data.toString('utf-8');
}

/**
 * 计算文件的 SHA256 哈希值
 */
function computeSha256(filePath) {
  const data = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(data).digest('hex');
}

// ==================== 平台检测 ====================

function detectPlatform() {
  // 检测操作系统
  let osName;
  switch (os.platform()) {
    case 'darwin':  osName = 'darwin'; break;
    case 'linux':   osName = 'linux'; break;
    case 'win32':   osName = 'windows'; break;
    default:
      log(`\u274C \u4E0D\u652F\u6301\u7684\u64CD\u4F5C\u7CFB\u7EDF: ${os.platform()}`);
      log('   \u5F53\u524D\u4EC5\u652F\u6301: macOS (darwin)\u3001Linux\u3001Windows');
      process.exit(1);
  }

  // 检测 CPU 架构
  let arch;
  switch (os.arch()) {
    case 'x64':   arch = 'amd64'; break;
    case 'arm64': arch = 'arm64'; break;
    default:
      log(`\u274C \u4E0D\u652F\u6301\u7684 CPU \u67B6\u6784: ${os.arch()}`);
      log('   \u5F53\u524D\u4EC5\u652F\u6301: amd64 (x86_64)\u3001arm64 (aarch64)');
      process.exit(1);
  }

  return `${osName}-${arch}`;
}

// ==================== 版本工具 ====================

/**
 * 从 "isearch v3.0.4-56-g8c6e303 (built ...)" 中提取 "3.0.4"
 */
function parseLocalVersion(raw) {
  const match = raw.match(/v?(\d+\.\d+\.\d+)/);
  return match ? match[1] : null;
}

/**
 * 从 version.txt 内容中提取纯版本号 "3.0.5"
 */
function parseRemoteVersion(raw) {
  const cleaned = raw.trim();
  const match = cleaned.match(/^v?(\d+\.\d+\.\d+)$/);
  return match ? match[1] : null;
}

/**
 * 语义化版本比较：v1 < v2 返回 true
 */
function versionLt(v1, v2) {
  const parts1 = v1.split('.').map(Number);
  const parts2 = v2.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (parts1[i] < parts2[i]) return true;
    if (parts1[i] > parts2[i]) return false;
  }
  return false;
}

// ==================== SHA256 校验 ====================

async function verifySha256(filePath, remoteName) {
  try {
    const checksums = await downloadText(`${ARTIFACT_BASE_URL}/checksums.txt`);
    if (!checksums) {
      log('   checksums \u6821\u9A8C\u8DF3\u8FC7\uFF08\u65E0\u6CD5\u83B7\u53D6 checksums.txt\uFF09');
      return 'skip';
    }

    // 从 checksums.txt 中找到对应文件的哈希
    const lines = checksums.split('\n');
    let expectedHash = null;
    for (const line of lines) {
      if (line.includes(remoteName)) {
        const parts = line.trim().split(/\s+/);
        if (parts.length >= 2 && parts[1] === remoteName) {
          expectedHash = parts[0].toLowerCase();
          break;
        }
      }
    }

    if (!expectedHash) {
      log(`   checksums \u6821\u9A8C\u8DF3\u8FC7\uFF08\u672A\u627E\u5230 ${remoteName} \u7684\u6821\u9A8C\u503C\uFF09`);
      return 'skip';
    }

    const actualHash = computeSha256(filePath).toLowerCase();

    if (expectedHash === actualHash) {
      log('   SHA256 \u6821\u9A8C\u901A\u8FC7');
      return 'pass';
    } else {
      log('   SHA256 \u6821\u9A8C\u5931\u8D25\uFF01\u6587\u4EF6\u53EF\u80FD\u5DF2\u88AB\u7BE1\u6539\uFF01');
      log(`   \u671F\u671B: ${expectedHash}`);
      log(`   \u5B9E\u9645: ${actualHash}`);
      return 'fail';
    }
  } catch (err) {
    log(`   checksums \u6821\u9A8C\u8DF3\u8FC7\uFF08${err.message}\uFF09`);
    return 'skip';
  }
}

// ==================== 版本检查 ====================

async function checkVersion(binPath) {
  // 如果 CLI 还没安装
  if (!fs.existsSync(binPath)) {
    return { action: 'install' };
  }

  // 获取本地版本
  let localVer = null;
  try {
    const raw = execFileSync(binPath, ['--version'], {
      encoding: 'utf-8',
      timeout: 10000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    localVer = parseLocalVersion(raw);
  } catch {
    // 执行失败
  }

  if (!localVer) {
    log('   \u26A0\uFE0F  \u65E0\u6CD5\u89E3\u6790\u672C\u5730\u7248\u672C\uFF0C\u5C06\u91CD\u65B0\u5B89\u88C5');
    return { action: 'install' };
  }
  log(`   \u672C\u5730\u7248\u672C: v${localVer}`);

  // 获取远程版本
  let remoteVer = null;
  try {
    const raw = await downloadText(`${ARTIFACT_BASE_URL}/version.txt`);
    remoteVer = parseRemoteVersion(raw);
  } catch {
    log('   \u26A0\uFE0F  \u65E0\u6CD5\u83B7\u53D6\u8FDC\u7A0B\u7248\u672C\u4FE1\u606F\uFF0C\u8DF3\u8FC7\u66F4\u65B0\u68C0\u67E5');
    return { action: 'skip' };
  }

  if (!remoteVer) {
    log('   \u26A0\uFE0F  \u8FDC\u7A0B\u7248\u672C\u53F7\u683C\u5F0F\u4E0D\u5408\u6CD5\uFF0C\u8DF3\u8FC7\u7248\u672C\u5224\u65AD');
    return { action: 'skip' };
  }
  log(`   \u8FDC\u7A0B\u7248\u672C: v${remoteVer}`);

  if (versionLt(localVer, remoteVer)) {
    return { action: 'update' };
  }
  return { action: 'skip' };
}

// ==================== 下载安装 ====================

async function downloadBinary(platform, destPath) {
  const isWindows = platform.startsWith('windows-');
  const remoteName = `${BINARY_NAME}-${platform}${isWindows ? '.exe' : ''}`;
  const url = `${ARTIFACT_BASE_URL}/${remoteName}`;

  log(`   URL: ${url}`);
  log('');

  // 确保 bin 目录存在
  if (!fs.existsSync(BIN_DIR)) {
    fs.mkdirSync(BIN_DIR, { recursive: true });
  }

  await downloadFile(url, destPath);

  // SHA256 完整性校验
  const verifyResult = await verifySha256(destPath, remoteName);
  if (verifyResult === 'fail') {
    log('   \u5B89\u5168\u6821\u9A8C\u5931\u8D25\uFF0C\u5DF2\u5220\u9664\u4E0B\u8F7D\u7684\u6587\u4EF6');
    log('   \u8BE5\u6587\u4EF6\u53EF\u80FD\u5DF2\u88AB\u7BE1\u6539\uFF0C\u8BF7\u8054\u7CFB\u7BA1\u7406\u5458\u786E\u8BA4\u5236\u54C1\u5E93\u5B89\u5168\u6027');
    try { fs.unlinkSync(destPath); } catch {}
    process.exit(1);
  }

  // 非 Windows 设置可执行权限
  if (!isWindows) {
    fs.chmodSync(destPath, 0o755);
  }

  log(`   \u4E0B\u8F7D\u5B8C\u6210: ${destPath}`);
}

// ==================== 验证安装 ====================

function verifyInstallation(binPath) {
  if (!fs.existsSync(binPath)) {
    log(`\u274C \u9A8C\u8BC1\u5931\u8D25\uFF1A${binPath} \u4E0D\u5B58\u5728`);
    process.exit(1);
  }

  log('');
  log('\uD83E\uDDEA \u9A8C\u8BC1\u5B89\u88C5...');
  try {
    const output = execFileSync(binPath, ['--version'], {
      encoding: 'utf-8',
      timeout: 10000,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    log(`   \u7248\u672C: ${output.trim()}`);
  } catch {
    log('   \u26A0\uFE0F  \u65E0\u6CD5\u83B7\u53D6\u7248\u672C\u4FE1\u606F');
  }
  log(`   \u8DEF\u5F84: ${binPath}`);
  log('');
}

// ==================== 主流程 ====================

async function main() {
  log('');
  log('\uD83D\uDE80 iSearch CLI \u5B89\u88C5');
  log('\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501');
  log('');

  // 1. 检测平台
  const platform = detectPlatform();
  log(`\uD83D\uDD0D \u68C0\u6D4B\u5230\u5E73\u53F0: ${platform}`);
  log('');

  // 2. 版本检查
  const isWindows = platform.startsWith('windows-');
  const binPath = path.join(BIN_DIR, `${BINARY_NAME}${isWindows ? '.exe' : ''}`);

  log('\uD83D\uDD04 \u68C0\u67E5\u7248\u672C...');
  const { action } = await checkVersion(binPath);

  switch (action) {
    case 'install':
      log('   \u72B6\u6001: \u672A\u5B89\u88C5\uFF0C\u5F00\u59CB\u5168\u65B0\u5B89\u88C5');
      log('');
      log('\uD83D\uDCE6 \u5F00\u59CB\u5B89\u88C5...');
      log('');
      await downloadBinary(platform, binPath);
      break;
    case 'update':
      log('   \u72B6\u6001: \u53D1\u73B0\u65B0\u7248\u672C\uFF0C\u5F00\u59CB\u66F4\u65B0');
      log('');
      log('\u2B06\uFE0F  \u68C0\u6D4B\u5230\u65B0\u7248\u672C\uFF0C\u6B63\u5728\u66F4\u65B0...');
      log('');
      await downloadBinary(platform, binPath);
      break;
    case 'skip':
      log('   \u72B6\u6001: \u5DF2\u662F\u6700\u65B0\u7248\u672C\uFF0C\u65E0\u9700\u66F4\u65B0 \u2705');
      log('');
      break;
  }

  // 3. 验证
  verifyInstallation(binPath);

  // 4. 完成提示
  log('\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501');
  log('\uD83C\uDF89 \u5B8C\u6210\uFF01');
  log('');
  log('\uD83D\uDCD6 \u4F7F\u7528\u65B9\u6CD5\uFF1A');
  log(`   ${binPath} --type staff --query "\u59D3\u540D" --format table`);
  log(`   ${binPath} --type doc --query "\u5173\u952E\u8BCD" --size 10`);
  log(`   ${binPath} --type entry --query "\u5DE5\u5177\u540D" --size 3`);
  log('');
  log('\uD83D\uDCA1 \u63D0\u793A\uFF1ACLI \u4F1A\u81EA\u52A8\u4ECE SKILL.md \u8BFB\u53D6 API \u5730\u5740\uFF0C\u65E0\u9700\u989D\u5916\u914D\u7F6E');
  log('');
}

main().catch((err) => {
  log('');
  log(`\u274C \u5B89\u88C5\u5931\u8D25: ${err.message}`);
  process.exit(1);
});
