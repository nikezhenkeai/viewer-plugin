/**
 * @changelog
 * | 版本   | 变更说明                                                | 关联                                                                  |
 * | v1.0.0 | 初始骨架：safeFilename + exportSceneConfigAsFile 签名    | REQ: 20260422-splat-studio-scene-config-editor TECH: 04_design_tech-design.md §3.4.4 |
 * | v1.1.0 | 实现 Blob + URL.createObjectURL 下载逻辑；safeFilename 使用 ID_REGEX fallback（ADR-006）| REQ: 20260422-splat-studio-scene-config-editor TECH: 04_design_tech-design.md §3.4.4 |
 * /@changelog
 *
 * @author v_djlzhou
 *
 * 场景配置导出器 — 触发浏览器下载 scene-config.json。
 *
 * 调用前提: validator 已通过（configValidationErrors.length === 0）。
 * 调用方负责校验前置，exporter 本身不做 validation（职责分离）。
 */

import type { SceneExportConfig } from '../types/scene-config'
import { ID_REGEX } from '../types/scene-config'

const DEFAULT_FILENAME = 'scene-config'

/**
 * 从 sceneId 得到一个合法的文件名基础（不含扩展名）。
 * - sceneId 匹配 ID_REGEX → 返回 sceneId
 * - 否则 → 返回 'scene-config'
 *
 * 注：validator 已保证 sceneId 合法；此 fallback 仅为运行期防御（ADR-006）。
 */
export function safeFilename(sceneId: string): string {
  return sceneId && ID_REGEX.test(sceneId) ? sceneId : DEFAULT_FILENAME
}

/**
 * 将 SceneExportConfig 序列化为 JSON 并触发浏览器下载。
 *
 * 实现要点:
 * - 使用 `JSON.stringify(config, null, 2)` 保证可读性
 * - Blob type `application/json;charset=utf-8` 声明编码
 * - 临时 `<a>` 元素模拟点击，随后立即移除并 revoke object URL（避免内存泄漏）
 *
 * 浏览器兼容性: Chrome/Edge/Firefox 现代版本均支持（RISK-DA007 resolved）
 */
export function exportSceneConfigAsFile(config: SceneExportConfig): void {
  const json = JSON.stringify(config, null, 2)
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = `${safeFilename(config.sceneId)}.json`
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } finally {
    // 立刻 revoke 避免内存泄漏（非 async 路径也能安全回收）
    URL.revokeObjectURL(url)
  }
}
