/**
 * @changelog
 * | 版本   | 变更说明                                                                   | 关联                                                          |
 * | v1.0.0 | 新增 CustomShadowMaterial 与 depth-only 材质，支持 GS 阴影双 pass 合成链路 | REQ: 20260519-light-shadow-phase2 TECH: phase-2 plan §3.3 |
 * /@changelog
 *
 * @author DannyCheung
 */

import * as THREE from 'three';

/**
 * CustomShadowMaterial — 解决原生 ShadowMaterial 在多 mesh 重叠时的多重阴影问题
 *
 * 渲染策略（两 pass：depth pass → color pass）：
 *   1. Avatar (renderOrder=0): 不透明，depthWrite=true, depthTest=true, 正常渲染
 *      高斯   (renderOrder=0): 透明，depthWrite=false, depthTest=true, 读 depth 被 Avatar 遮挡
 *   2. 影子 mesh depth pass (renderOrder=1): depthWrite=true, depthTest=true, colorWrite=false
 *      → 只写 depth，不画颜色 → depth buffer 中建立完整的 Avatar + 影子 mesh 深度
 *   3. 影子 mesh color pass (renderOrder=2): depthWrite=false, depthTest=true (LessEqual), colorWrite=true
 *      → 基于完整深度做 depth test，只有最近面的 mesh 通过 → 解决多重阴影
 *      → alpha blend 到已有的 Avatar+高斯画面上，底色正确
 *   4. Depth Clear Quad (renderOrder=3): depthWrite=true, depthTest=false, colorWrite=false
 *      → 清除影子 mesh 残留的 depth 信息，避免影响后续高斯渲染
 */

const vertexShader = /* glsl */ `
#include <common>
#include <batching_pars_vertex>
#include <fog_pars_vertex>
#include <morphtarget_pars_vertex>
#include <skinning_pars_vertex>
#include <logdepthbuf_pars_vertex>
#include <shadowmap_pars_vertex>

void main() {

  #include <batching_vertex>

  #include <beginnormal_vertex>
  #include <morphinstance_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>

  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  #include <project_vertex>
  #include <logdepthbuf_vertex>

  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  #include <fog_vertex>

}
`;

const fragmentShader = /* glsl */ `
uniform vec3 color;
uniform float opacity;
uniform float alphaThreshold;

#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <bsdfs>
#include <lights_pars_begin>
#include <logdepthbuf_pars_fragment>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>

void main() {

  #include <logdepthbuf_fragment>

  float shadowAlpha = opacity * ( 1.0 - getShadowMask() );

  // 所有像素都写 depth（不 discard）→ 近处 mesh 占住 depth，远处 mesh 同位置 depth test 失败
  // 无阴影像素 shadowAlpha≈0 → alpha blend 后对颜色几乎无影响
  // 有阴影像素 → 正常混合到底色上
  gl_FragColor = vec4( color, shadowAlpha );

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>

}
`;

export interface CustomShadowMaterialParameters {
  color?: THREE.ColorRepresentation;
  opacity?: number;
  side?: THREE.Side;
  fog?: boolean;
  /** discard 阈值，低于此值的像素被丢弃（默认 0.01） */
  alphaThreshold?: number;
}

export class CustomShadowMaterial extends THREE.ShaderMaterial {
  constructor(params: CustomShadowMaterialParameters = {}) {
    const shadowColor = new THREE.Color(params.color ?? 0x000000);

    super({
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.lights,
        THREE.UniformsLib.fog,
        {
          color: { value: shadowColor },
          opacity: { value: params.opacity ?? 0.3 },
          alphaThreshold: { value: params.alphaThreshold ?? 0.01 },
        },
      ]),
      vertexShader,
      fragmentShader,
      lights: true, // 必须：让 Three.js 注入灯光/阴影 uniform
      fog: params.fog ?? true,
      transparent: true,
      // color pass 写 depth + 严格 LessDepth：
      // - 单 chunk 内：自己的 depth proxy 通过 polygonOffset 被推远 1 unit，
      //   color mesh 自身 depth < depth proxy depth → LessDepth 通过 ✓
      // - 跨 chunk：先画的 color pass 写入 depth 后，后续 chunk 同位置的 color pass
      //   因 depth 相同 → LessDepth 严格 < 失败 → 不再重复 alpha blend，避免阴影叠加变深
      depthWrite: true,
      depthTest: true,
      depthFunc: THREE.LessDepth,
      side: params.side ?? THREE.FrontSide,
    });
  }

  /** 阴影颜色 */
  get color(): THREE.Color {
    return this.uniforms?.color?.value;
  }
  set color(v: THREE.Color) {
    if (this.uniforms?.color) this.uniforms.color.value = v;
  }

  /** 阴影不透明度 */
  get opacity(): number {
    return this.uniforms?.opacity?.value ?? 0;
  }
  set opacity(v: number) {
    if (this.uniforms?.opacity) this.uniforms.opacity.value = v;
  }

  /** discard 阈值 */
  get alphaThreshold(): number {
    return this.uniforms?.alphaThreshold?.value ?? 0.01;
  }
  set alphaThreshold(v: number) {
    if (this.uniforms?.alphaThreshold) this.uniforms.alphaThreshold.value = v;
  }

  clone(): this {
    const mat = new CustomShadowMaterial({
      color: this.color.clone(),
      opacity: this.opacity,
      side: this.side,
      fog: this.fog,
      alphaThreshold: this.alphaThreshold,
    });
    mat.colorWrite = this.colorWrite;
    mat.depthWrite = this.depthWrite;
    mat.depthTest = this.depthTest;
    mat.depthFunc = this.depthFunc;
    return mat as this;
  }
}

/**
 * 创建一个全屏 quad，用于清除影子 mesh 残留的 depth buffer
 *
 * 原理：用 NDC 坐标直接输出一个覆盖全屏的三角形，
 * gl_FragDepth 写入最远值（1.0），等效于 clearDepth，
 * colorWrite=false 不影响已画好的颜色。
 *
 * @param renderOrder 该 quad 的渲染顺序，应在阴影 color pass 之后
 */
export function createDepthClearQuad(renderOrder = 3): THREE.Mesh {
  const geometry = new THREE.BufferGeometry();
  const vertices = new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
  geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));

  const material = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      void main() {
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      void main() {
        gl_FragDepth = 1.0;
      }
    `,
    depthWrite: true,
    depthTest: false,
    colorWrite: false,
    transparent: true, // 进入透明队列
    side: THREE.DoubleSide,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = renderOrder;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * 创建 depth-only 材质，用于影子 mesh 的 depth pass (renderOrder=1)
 *
 * 只写 depth，不写颜色。让所有影子 mesh 的几何深度写入 depth buffer，
 * 近处 mesh 自然覆盖远处 mesh 的 depth（depth test 保证）。
 * 后续 color pass 基于这个完整的 depth buffer 做 depth test。
 */
export function createDepthOnlyMaterial(side: THREE.Side = THREE.FrontSide): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    colorWrite: false, // 不写颜色
    depthWrite: true, // 写 depth
    depthTest: true, // 正常 depth test
    transparent: true, // 关键：进入透明队列，避免在高斯之前渲染
    opacity: 0.5,
    side,
    // 把 depth proxy 写入的 depth 整体推远 1 unit，
    // 让同一 mesh 自己的 color pass (LessDepth) 严格小于 depth proxy 通过测试。
    // 同时跨 chunk 重叠区域，先画的 color pass 写完 depth 后，后续 chunk 的 color pass
    // 因 depth 相同/更远 → LessDepth 失败 → 避免重复 alpha blend 导致影子变深。
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 1,
  });
  return mat;
}
