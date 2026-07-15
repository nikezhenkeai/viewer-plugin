/**
 * @changelog
 * | 版本   | 变更说明                                                                                           | 关联                                                                  |
 * | v1.0.0 | 初始骨架：ConfigValidationError 类型 + validateSceneConfig 空签名                                   | REQ: 20260422-splat-studio-scene-config-editor TECH: 04_design_tech-design.md §3.4.3 |
 * | v1.1.0 | 实现完整校验规则：sceneId/name/bounds + floor/prop 的 id 唯一性（floor∪prop 全局）+ 字段必填 + dimensions 范围（≥0.01 对齐 round2 精度）| REQ: 20260422-splat-studio-scene-config-editor TECH: 04_design_tech-design.md §3.4.3 |
 * /@changelog
 *
 * @author v_djlzhou
 *
 * 场景配置校验器 — 纯函数，无副作用。
 * 在导出前被 stores/scene.ts 的 `configValidationErrors` computed 调用。
 *
 * 校验规则（PRD §3.6 + CLARIFY 精化结论）:
 *   sceneId       : 必填 + ID_REGEX（首字符字母, ASCII 字母数字下划线）
 *   name          : 必填
 *   bounds        : minX < maxX && minZ < maxZ
 *   floor[i].id   : 必填 + ID_REGEX + 在 floor∪prop 中全局唯一
 *   floor[i].name : 必填
 *   floor[i].dim  : width ≥ 0.01 && depth ≥ 0.01
 *   prop[i].id    : 同 floor[i].id
 *   prop[i].name  : 必填
 *   prop[i].dim   : x ≥ 0.01 && y ≥ 0.01 && z ≥ 0.01
 *
 * rotation.y 无硬约束（store 已归一化到 [0, 360)）
 */

import type { SceneExportConfig } from '../types/scene-config'
import { ID_REGEX } from '../types/scene-config'

export type ConfigValidationErrorKind =
  | 'required'
  | 'duplicate-id'
  | 'invalid-id-format'
  | 'bounds-invalid'
  | 'dimensions-invalid'

export interface ConfigValidationError {
  path: string
  kind: ConfigValidationErrorKind
  message: string
}

/** 文案常量（统一中文，避免散落多处） */
const MSG_ID_FORMAT = 'id 仅支持英文、数字、下划线，且必须以字母开头'
const MSG_REQUIRED = (field: string) => `${field} 为必填项`
const MSG_DUPLICATE_ID = (id: string) => `id "${id}" 已存在`
const MSG_BOUNDS_INVALID = 'bounds 不合法：要求 minX < maxX 且 minZ < maxZ'
const MSG_FLOOR_DIM = 'dimensions.width 与 depth 必须 ≥ 0.01'
const MSG_PROP_DIM = 'dimensions.x / y / z 必须 ≥ 0.01'

/**
 * 校验 SceneExportConfig，返回错误列表（空数组 = 校验通过）。
 *
 * 性能目标: 100 floor + 100 prop 规模下 < 5ms（RISK-DA003 accepted）
 */
export function validateSceneConfig(
  config: SceneExportConfig,
): ConfigValidationError[] {
  const errs: ConfigValidationError[] = []

  // ---- sceneId ----
  if (!config.sceneId) {
    errs.push({ path: 'sceneId', kind: 'required', message: MSG_REQUIRED('sceneId') })
  } else if (!ID_REGEX.test(config.sceneId)) {
    errs.push({ path: 'sceneId', kind: 'invalid-id-format', message: MSG_ID_FORMAT })
  }

  // ---- name ----
  if (!config.name) {
    errs.push({ path: 'name', kind: 'required', message: MSG_REQUIRED('name') })
  }

  // ---- bounds ----
  if (
    config.bounds.minX >= config.bounds.maxX ||
    config.bounds.minZ >= config.bounds.maxZ
  ) {
    errs.push({ path: 'bounds', kind: 'bounds-invalid', message: MSG_BOUNDS_INVALID })
  }

  // ---- 全局 id 唯一性（floor + prop 统一命名空间）----
  const idToPaths = new Map<string, string[]>()
  config.floor.forEach((f, i) => {
    if (!f.id) return // 空 id 在下方 required 中单独报
    const p = `floor[${i}].id`
    if (!idToPaths.has(f.id)) idToPaths.set(f.id, [])
    idToPaths.get(f.id)!.push(p)
  })
  config.prop.forEach((p, i) => {
    if (!p.id) return
    const path = `prop[${i}].id`
    if (!idToPaths.has(p.id)) idToPaths.set(p.id, [])
    idToPaths.get(p.id)!.push(path)
  })
  for (const [id, paths] of idToPaths) {
    if (paths.length >= 2) {
      for (const p of paths) {
        errs.push({ path: p, kind: 'duplicate-id', message: MSG_DUPLICATE_ID(id) })
      }
    }
  }

  // ---- floor[i] 字段 ----
  config.floor.forEach((f, i) => {
    if (!f.id) {
      errs.push({ path: `floor[${i}].id`, kind: 'required', message: MSG_REQUIRED('id') })
    } else if (!ID_REGEX.test(f.id)) {
      errs.push({ path: `floor[${i}].id`, kind: 'invalid-id-format', message: MSG_ID_FORMAT })
    }
    if (!f.name) {
      errs.push({
        path: `floor[${i}].name`,
        kind: 'required',
        message: MSG_REQUIRED('name'),
      })
    }
    if (f.dimensions.width < 0.01 || f.dimensions.depth < 0.01) {
      errs.push({
        path: `floor[${i}].dimensions`,
        kind: 'dimensions-invalid',
        message: MSG_FLOOR_DIM,
      })
    }
  })

  // ---- prop[i] 字段 ----
  config.prop.forEach((p, i) => {
    if (!p.id) {
      errs.push({ path: `prop[${i}].id`, kind: 'required', message: MSG_REQUIRED('id') })
    } else if (!ID_REGEX.test(p.id)) {
      errs.push({ path: `prop[${i}].id`, kind: 'invalid-id-format', message: MSG_ID_FORMAT })
    }
    if (!p.name) {
      errs.push({
        path: `prop[${i}].name`,
        kind: 'required',
        message: MSG_REQUIRED('name'),
      })
    }
    const d = p.dimensions
    if (d.x < 0.01 || d.y < 0.01 || d.z < 0.01) {
      errs.push({
        path: `prop[${i}].dimensions`,
        kind: 'dimensions-invalid',
        message: MSG_PROP_DIM,
      })
    }
  })

  return errs
}
