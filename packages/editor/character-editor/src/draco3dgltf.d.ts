/**
 * @changelog
 * - v1.0.0 新增：补充 draco3dgltf 模块类型声明
 * - 关联：REQ feat-character-editor，TECH stage-4-export
 * /@changelog
 *
 * @author DannyCheung
 */
declare module 'draco3dgltf' {
  export interface DracoModuleFactory {
    createEncoderModule(config?: Record<string, unknown>): Promise<unknown>;
    createDecoderModule(config?: Record<string, unknown>): Promise<unknown>;
  }

  const draco3d: DracoModuleFactory;
  export default draco3d;
}
