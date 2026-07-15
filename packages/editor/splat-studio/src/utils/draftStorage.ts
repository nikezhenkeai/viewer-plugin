/**
 * draftStorage — 标注草稿 localStorage 读写工具（纯函数模块）
 *
 * 职责：将 sceneConfig 草稿读写逻辑与 Pinia store / 组件解耦，
 * 便于独立测试和未来存储层替换（如切换到 IndexedDB）。
 *
 * 存储设计：
 *   key:   "splat-studio:draft:<urlHash>"（按场景 URL 隔离，不同场景互不污染）
 *   value: DraftRecord（JSON 序列化）
 *   TTL:   24 小时（超期草稿大概率废弃，loadDraftStorage 时静默清除）
 *
 * 安全策略（RISK-DA007 延续）：
 *   · 所有读写均 try-catch，隐私模式 / 配额满时静默失败
 *   · 写失败不抛错，调用方检查 lastDraftSavedAt 是否更新来判断是否存档成功
 *
 * @changelog
 * | 版本   | 变更说明                                                         | 关联               |
 * | v1.0.0 | 初始实现：saveDraftStorage / loadDraftStorage / clearDraftStorage / formatSavedAt | REQ: 标注草稿自动存档 |
 * /@changelog
 *
 * @author v_djlzhou
 */
import type { SceneExportConfig } from '../types/scene-config'

/* ============================================================
 * 常量
 * ============================================================ */

const DRAFT_PREFIX = 'splat-studio:draft:'
/** 草稿有效期：24 小时 */
const DRAFT_TTL_MS = 24 * 60 * 60 * 1000
const SCHEMA_VERSION = 1 as const

/* ============================================================
 * DraftRecord 类型
 * ============================================================ */

export interface DraftRecord {
  /** 原始 URL（二次校验防 hash 碰撞） */
  sceneUrl: string
  /** 完整 SceneExportConfig（与导出 JSON 同构，可直接传 replaceSceneConfig） */
  sceneConfig: SceneExportConfig
  /** 写入时间戳（ms），用于有效期判断 + UI 显示 */
  savedAt: number
  /** 草稿 schema 版本，兼容未来字段变更 */
  schemaVersion: typeof SCHEMA_VERSION
}

/* ============================================================
 * 内部工具
 * ============================================================ */

/**
 * URL → localStorage key。
 *
 * 使用 btoa(encodeURIComponent(url)) Base64 编码，截取前 40 字符避免 key 超长。
 * 同一 URL 输出稳定，无需 crypto，无兼容性问题。
 * 理论 hash 碰撞风险极低，但 DraftRecord 内存储原始 URL 作为第二道校验。
 */
function urlToKey(url: string): string {
  try {
    const hash = btoa(encodeURIComponent(url)).replace(/[+/=]/g, '').slice(0, 40)
    return DRAFT_PREFIX + hash
  } catch {
    // encodeURIComponent 极少失败，但防御性兜底
    return DRAFT_PREFIX + url.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40)
  }
}

/* ============================================================
 * 公共 API
 * ============================================================ */

/**
 * 写入草稿。
 *
 * 失败时静默降级（隐私模式 / 配额满）：调用方通过 lastDraftSavedAt 是否更新来感知。
 * 每次调用都覆盖上一次草稿（不维护历史版本，只保留最新）。
 */
export function saveDraftStorage(url: string, config: SceneExportConfig): void {
  try {
    const record: DraftRecord = {
      sceneUrl: url,
      sceneConfig: config,
      savedAt: Date.now(),
      schemaVersion: SCHEMA_VERSION,
    }
    localStorage.setItem(urlToKey(url), JSON.stringify(record))
  } catch {
    // 配额满 / 隐身模式 / Safari ITP — 静默失败
  }
}

/**
 * 读取草稿。
 *
 * 返回 null 的情况：
 *   · 不存在该 URL 的草稿
 *   · 草稿超过 24 小时（静默清除）
 *   · URL 二次校验不通过（hash 碰撞，极罕见）
 *   · JSON 损坏（写了一半断电等）
 *
 * 所有异常情况均静默处理，不抛错。
 */
export function loadDraftStorage(url: string): DraftRecord | null {
  try {
    const key = urlToKey(url)
    const raw = localStorage.getItem(key)
    if (!raw) return null

    const record = JSON.parse(raw) as DraftRecord

    // schema 版本校验
    if (record.schemaVersion !== SCHEMA_VERSION) {
      localStorage.removeItem(key)
      return null
    }

    // URL 二次校验（防 hash 碰撞）
    if (record.sceneUrl !== url) {
      localStorage.removeItem(key)
      return null
    }

    // 有效期校验（超 24h 清除）
    if (Date.now() - record.savedAt > DRAFT_TTL_MS) {
      localStorage.removeItem(key)
      return null
    }

    // 基本字段完整性检查
    if (!record.sceneConfig || typeof record.sceneConfig !== 'object') {
      localStorage.removeItem(key)
      return null
    }

    return record
  } catch {
    // JSON 损坏等异常，静默清除
    try { localStorage.removeItem(urlToKey(url)) } catch { /* ignore */ }
    return null
  }
}

/**
 * 清除草稿。
 *
 * 调用时机：
 *   · 手动导出成功（有文件了，草稿使命终结）
 *   · 场景卸载 / 切换（旧场景草稿失效）
 *   · 用户点击"放弃"
 *   · 导入外部 JSON 成功（外部数据覆盖了草稿，旧草稿失效）
 */
export function clearDraftStorage(url: string): void {
  try {
    localStorage.removeItem(urlToKey(url))
  } catch {
    // 静默
  }
}

/**
 * 格式化存档时间为人类可读字符串。
 *
 * 今天：       "14:35"
 * 历史日期：   "5月20日 14:35"
 */
export function formatSavedAt(savedAt: number): string {
  const d = new Date(savedAt)
  const now = new Date()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const timeStr = `${hh}:${mm}`

  const isSameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()

  if (isSameDay) return timeStr
  return `${d.getMonth() + 1}月${d.getDate()}日 ${timeStr}`
}
