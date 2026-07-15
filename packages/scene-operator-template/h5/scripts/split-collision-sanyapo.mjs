/**
 * 按三亚坡模块区域切割碰撞体 GLB
 *
 * 输入：
 *   - 顶点 GLB：scripts/sanyapo_model_outdoor.glb（顶点已经位于 transform.position 坐标系）
 *   - 模块配置：scripts/sanyapo.json（含 baseUrl/modules，每个 module 有 transform/bounds/gsInfo/...）
 * 输出：
 *   - public/collision-chunks-sanyapo/<module.name>.glb
 *   - public/config/model.meta.chunked_collision_sanyapo.json
 *
 * 用法：node scripts/split-collision-sanyapo.mjs
 *
 * 与 chinese / gothic 脚本的区别（来自 viewer-sdk）：
 *   - 三亚坡的 transform.position 是「渲染坐标系」中的中心点：基于 gsInfo.position 做了
 *     坐标系翻转 + worldOffset 偏移得到（见 region-replace-strategy.ts:1346-1355
 *     renderPosition = [gsInfo.x - offset.x, -gsInfo.y - offset.y, -gsInfo.z - offset.z]）。
 *   - 输入 GLB 的顶点已经处于 transform.position 坐标系（实测 GLB AABB 与
 *     transform.position 范围一致），因此切割时直接以 transform.position 作为
 *     区域中心、按 GLB 顶点 AABB 相交分配，无需额外的坐标变换。
 *
 * bounds 语义（与 region-replace-strategy.getModuleBounds 一致）：
 *   - bounds.x → X 长度（25m）
 *   - bounds.y → Z 深度（25m，注意字段名与含义错位，由 region-replace-strategy 历史决定）
 *   - bounds.z → Y 高度（200m，覆盖建筑高度）
 *   切割时按上述映射判定 AABB；输出 CollisionModule.size 时保持
 *   [bounds.x, bounds.y, bounds.z]（与 SceneManager.tryLoadRegionCollisionModules
 *   传值方式一致，SDK 内部该字段顺序被两条不同代码路径解读不一致是 SDK
 *   已有的历史 bug，本脚本仅保持与现状对齐）。
 */

import { NodeIO } from '@gltf-transform/core';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUT_GLB = join(__dirname, 'sanyapo_model_outdoor.glb');
const INPUT_CONFIG = join(__dirname, 'sanyapo.json');
const OUTPUT_DIR = join(__dirname, '..', 'public', 'collision-chunks-sanyapo');
const CONFIG_OUTPUT = join(__dirname, '..', 'public', 'config', 'model.meta.chunked_collision_sanyapo.json');
mkdirSync(OUTPUT_DIR, { recursive: true });
mkdirSync(dirname(CONFIG_OUTPUT), { recursive: true });

const REGION_OVERLAP = 0.5; // 区域边界扩展（米），防止接缝穿透
// 输入 GLB 中包含远超模块覆盖范围的远处地形（X 跨度 ~970m vs 模块 X 仅覆盖 ~350m）。
// true：未匹配三角形直接丢弃（推荐：避免边缘块被远处地形拖累成几百 KB）。
// false：fallback 归入重心最近的区域（与 chinese / gothic 脚本行为一致）。
const DROP_UNASSIGNED = true;

// ═══════════════════════════════════════════════════════════
// 读取模块配置（保留原 JSON 中除 collision_name 外的所有字段，
// 切割完成后用产物 GLB 路径回写 collision_name）
// ═══════════════════════════════════════════════════════════

const rawConfig = JSON.parse(readFileSync(INPUT_CONFIG, 'utf-8'));
const RAW_MODULES = rawConfig.modules || [];
if (RAW_MODULES.length === 0) {
  console.error('❌ sanyapo.json 中无 modules');
  process.exit(1);
}

/**
 * 将原配置转成切割用的 region：
 *   - center: 渲染坐标系中心 = transform.position
 *   - bounds: 切割用的 AABB 范围（直接用配置 bounds，按 region-replace-strategy 语义）
 */
const REGIONS = RAW_MODULES.map((m) => ({
  name: m.name,
  position: m.transform.position, // [x, y, z]
  bounds: { x: m.bounds.x, y: m.bounds.y, z: m.bounds.z },
  raw: m,
}));

// ═══════════════════════════════════════════════════════════
// GLB 读取 + 三角形提取（顶点已在 transform.position 坐标系）
// ═══════════════════════════════════════════════════════════

function extractTriangles(document) {
  const triangles = [];
  const root = document.getRoot();
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const worldMatrix = getNodeWorldMatrix(node);
    for (const prim of mesh.listPrimitives()) {
      const posAccessor = prim.getAttribute('POSITION');
      if (!posAccessor) continue;
      const posArray = posAccessor.getArray();
      const indexAccessor = prim.getIndices();
      if (indexAccessor) {
        const indexArray = indexAccessor.getArray();
        for (let i = 0; i < indexArray.length; i += 3) {
          triangles.push({
            v0: transformPoint(getVertex(posArray, indexArray[i]),     worldMatrix),
            v1: transformPoint(getVertex(posArray, indexArray[i + 1]), worldMatrix),
            v2: transformPoint(getVertex(posArray, indexArray[i + 2]), worldMatrix),
          });
        }
      } else {
        for (let i = 0; i < posArray.length; i += 9) {
          triangles.push({
            v0: transformPoint([posArray[i],   posArray[i+1], posArray[i+2]], worldMatrix),
            v1: transformPoint([posArray[i+3], posArray[i+4], posArray[i+5]], worldMatrix),
            v2: transformPoint([posArray[i+6], posArray[i+7], posArray[i+8]], worldMatrix),
          });
        }
      }
    }
  }
  return triangles;
}

function getVertex(arr, idx) { return [arr[idx * 3], arr[idx * 3 + 1], arr[idx * 3 + 2]]; }

function getNodeWorldMatrix(node) {
  return mat4FromTRS(node.getTranslation(), node.getRotation(), node.getScale());
}

function mat4FromTRS(t, r, s) {
  const [qx, qy, qz, qw] = r;
  const xx=qx*qx, yy=qy*qy, zz=qz*qz, xy=qx*qy, xz=qx*qz, yz=qy*qz, wx=qw*qx, wy=qw*qy, wz=qw*qz;
  const m = new Float64Array(16);
  m[0]=(1-2*(yy+zz))*s[0]; m[1]=2*(xy+wz)*s[0]; m[2]=2*(xz-wy)*s[0];
  m[4]=2*(xy-wz)*s[1]; m[5]=(1-2*(xx+zz))*s[1]; m[6]=2*(yz+wx)*s[1];
  m[8]=2*(xz+wy)*s[2]; m[9]=2*(yz-wx)*s[2]; m[10]=(1-2*(xx+yy))*s[2];
  m[12]=t[0]; m[13]=t[1]; m[14]=t[2]; m[15]=1;
  return m;
}

function transformPoint(p, mat) {
  return [
    mat[0]*p[0] + mat[4]*p[1] + mat[8]*p[2]  + mat[12],
    mat[1]*p[0] + mat[5]*p[1] + mat[9]*p[2]  + mat[13],
    mat[2]*p[0] + mat[6]*p[1] + mat[10]*p[2] + mat[14],
  ];
}

// ═══════════════════════════════════════════════════════════
// 区域分配
//   bounds 字段名与实际维度错位（与 region-replace-strategy 一致）：
//   - bounds.x = X 长度（25m）
//   - bounds.y = Z 深度（25m）
//   - bounds.z = Y 高度（200m）
// ═══════════════════════════════════════════════════════════

function isPointInRegion(point, region) {
  const [px, py, pz] = point;
  const [cx, cy, cz] = region.position;
  const { x: bx, y: bz, z: by } = region.bounds; // 字段名→维度的实际映射
  const o = REGION_OVERLAP;
  return (
    px >= cx - bx/2 - o && px <= cx + bx/2 + o &&
    py >= cy - by/2 - o && py <= cy + by/2 + o &&
    pz >= cz - bz/2 - o && pz <= cz + bz/2 + o
  );
}

function isTriangleInRegion(tri, region) {
  return isPointInRegion(tri.v0, region) || isPointInRegion(tri.v1, region) || isPointInRegion(tri.v2, region);
}

function findNearestRegion(point, regions) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < regions.length; i++) {
    const [cx, , cz] = regions[i].position;
    const d = (point[0] - cx) ** 2 + (point[2] - cz) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

// ═══════════════════════════════════════════════════════════
// GLB 输出
// ═══════════════════════════════════════════════════════════

function buildChunkGLB(triangles, name) {
  const positions = [], indices = [], vertexMap = new Map();
  for (const tri of triangles) {
    for (const v of [tri.v0, tri.v1, tri.v2]) {
      const key = `${v[0].toFixed(6)},${v[1].toFixed(6)},${v[2].toFixed(6)}`;
      let idx = vertexMap.get(key);
      if (idx === undefined) { idx = positions.length / 3; positions.push(v[0], v[1], v[2]); vertexMap.set(key, idx); }
      indices.push(idx);
    }
  }
  const normals = new Array(positions.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const i0=indices[i], i1=indices[i+1], i2=indices[i+2];
    const ax=positions[i1*3]-positions[i0*3], ay=positions[i1*3+1]-positions[i0*3+1], az=positions[i1*3+2]-positions[i0*3+2];
    const bx=positions[i2*3]-positions[i0*3], by=positions[i2*3+1]-positions[i0*3+1], bz=positions[i2*3+2]-positions[i0*3+2];
    const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx, len=Math.sqrt(nx*nx+ny*ny+nz*nz) || 1;
    for (const idx of [i0,i1,i2]) { normals[idx*3]+=nx/len; normals[idx*3+1]+=ny/len; normals[idx*3+2]+=nz/len; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.sqrt(normals[i]**2 + normals[i+1]**2 + normals[i+2]**2) || 1;
    normals[i]/=l; normals[i+1]/=l; normals[i+2]/=l;
  }

  const posF32 = new Float32Array(positions);
  const normF32 = new Float32Array(normals);
  const useU32 = positions.length / 3 > 65535;
  const idxArr = useU32 ? new Uint32Array(indices) : new Uint16Array(indices);
  const idxType = useU32 ? 5125 : 5123;

  const parts = [], views = [], accs = [];
  let off = 0;
  const idxB = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);
  views.push({ buffer: 0, byteOffset: off, byteLength: idxB.length, target: 34963 });
  parts.push(idxB); off += idxB.length;
  const pad1 = (4 - off % 4) % 4; if (pad1) { parts.push(Buffer.alloc(pad1)); off += pad1; }
  const posB = Buffer.from(posF32.buffer, posF32.byteOffset, posF32.byteLength);
  views.push({ buffer: 0, byteOffset: off, byteLength: posB.length, target: 34962 });
  parts.push(posB); off += posB.length;
  const normB = Buffer.from(normF32.buffer, normF32.byteOffset, normF32.byteLength);
  views.push({ buffer: 0, byteOffset: off, byteLength: normB.length, target: 34962 });
  parts.push(normB); off += normB.length;

  let minP = [Infinity, Infinity, Infinity], maxP = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < posF32.length; i += 3) {
    minP[0] = Math.min(minP[0], posF32[i]);   minP[1] = Math.min(minP[1], posF32[i+1]); minP[2] = Math.min(minP[2], posF32[i+2]);
    maxP[0] = Math.max(maxP[0], posF32[i]);   maxP[1] = Math.max(maxP[1], posF32[i+1]); maxP[2] = Math.max(maxP[2], posF32[i+2]);
  }
  let maxIdx = 0; for (let i = 0; i < indices.length; i++) { if (indices[i] > maxIdx) maxIdx = indices[i]; }

  accs.push({ bufferView: 0, componentType: idxType, count: indices.length,     type: 'SCALAR', max: [maxIdx], min: [0] });
  accs.push({ bufferView: 1, componentType: 5126,    count: posF32.length / 3,  type: 'VEC3',   max: maxP,     min: minP });
  accs.push({ bufferView: 2, componentType: 5126,    count: normF32.length / 3, type: 'VEC3',   max: [1,1,1],  min: [-1,-1,-1] });

  const gltf = {
    asset: { version: '2.0', generator: 'split-collision-sanyapo' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0 }] }],
    accessors: accs, bufferViews: views, buffers: [{ byteLength: off }],
  };
  const js = JSON.stringify(gltf), jp = (4 - js.length % 4) % 4, jc = Buffer.from(js + ' '.repeat(jp));
  const bc = Buffer.concat(parts), bp = (4 - bc.length % 4) % 4, bcp = bp ? Buffer.concat([bc, Buffer.alloc(bp)]) : bc;
  const tot = 12 + 8 + jc.length + 8 + bcp.length, glb = Buffer.alloc(tot);
  let o2 = 0;
  glb.writeUInt32LE(0x46546C67, o2); o2 += 4;
  glb.writeUInt32LE(2,           o2); o2 += 4;
  glb.writeUInt32LE(tot,         o2); o2 += 4;
  glb.writeUInt32LE(jc.length,   o2); o2 += 4;
  glb.writeUInt32LE(0x4E4F534A,  o2); o2 += 4;
  jc.copy(glb, o2); o2 += jc.length;
  glb.writeUInt32LE(bcp.length,  o2); o2 += 4;
  glb.writeUInt32LE(0x004E4942,  o2); o2 += 4;
  bcp.copy(glb, o2);
  return glb;
}

// ═══════════════════════════════════════════════════════════
// 主流程
// ═══════════════════════════════════════════════════════════

async function main() {
  console.log(`\n🔪 三亚坡碰撞体切割`);
  console.log(`   GLB 输入:    ${INPUT_GLB}`);
  console.log(`   模块配置:    ${INPUT_CONFIG}`);
  console.log(`   区域数:      ${REGIONS.length}`);
  console.log(`   产物目录:    ${OUTPUT_DIR}`);
  console.log(`   配置输出:    ${CONFIG_OUTPUT}\n`);

  const io = new NodeIO();
  const document = await io.read(INPUT_GLB);
  console.log('   ✅ GLB 读取完成');

  const triangles = extractTriangles(document);
  console.log(`   ✅ 提取三角形: ${triangles.length} 个\n`);

  const buckets = REGIONS.map(() => []);
  let unassigned = 0;

  for (const tri of triangles) {
    let hitAny = false;
    for (let i = 0; i < REGIONS.length; i++) {
      if (isTriangleInRegion(tri, REGIONS[i])) {
        buckets[i].push(tri);
        hitAny = true;
      }
    }
    if (!hitAny) {
      unassigned++;
      if (DROP_UNASSIGNED) continue;
      const c = [
        (tri.v0[0] + tri.v1[0] + tri.v2[0]) / 3,
        (tri.v0[1] + tri.v1[1] + tri.v2[1]) / 3,
        (tri.v0[2] + tri.v1[2] + tri.v2[2]) / 3,
      ];
      buckets[findNearestRegion(c, REGIONS)].push(tri);
    }
  }

  const droppedNote = DROP_UNASSIGNED ? '已丢弃' : '已归入最近块';
  console.log(`   分配完成: ${unassigned} 个三角形不在任何区域内（${droppedNote}）\n`);

  // ───── 写出 GLB 分块 + 收集模块元信息 ─────
  // modulesRaw：保留原 sanyapo.json 中所有字段（gsInfo/ply_name/reachableNeighbors/...），
  //             仅用产物 GLB 路径替换 collision_name —— region-replace-strategy 期望该格式。
  // sdkModules：扁平 CollisionModule[] 兼容 CollisionManager（{id, file, center, size, rotation}）
  const modulesRaw = [];
  const sdkModules = [];
  let skipped = 0;

  for (let i = 0; i < REGIONS.length; i++) {
    const region = REGIONS[i];
    const tris = buckets[i];
    if (tris.length === 0) {
      console.log(`   ⏭️  ${region.name}: 0 tris, 跳过`);
      // 仍保留原模块（让 GS 部分能正常显示，仅碰撞缺失），但 collision_name 置空
      modulesRaw.push({ ...region.raw, collision_name: [] });
      skipped++;
      continue;
    }
    const fileName = `${region.name}.glb`;
    const glb = buildChunkGLB(tris, region.name);
    writeFileSync(join(OUTPUT_DIR, fileName), glb);

    modulesRaw.push({
      ...region.raw,
      collision_name: [fileName],
    });

    sdkModules.push({
      id: region.name,
      file: fileName,
      // center 用 transform.position（已在渲染坐标系，与 GLB 顶点同坐标系）
      center: region.position,
      // CollisionManager.isPositionInOBB 按 [X, Y, Z] 解读 size，
      // 我们的 bounds 语义是 {x:X长, y:Y高, z:Z宽}，因此重排到 [bounds.x, bounds.y, bounds.z]
      // 与 SceneManager.tryLoadRegionCollisionModules 一致（保持 SDK 内部兼容）。
      size: [region.bounds.x, region.bounds.y, region.bounds.z],
      rotation: [0, 0, 0],
    });

    console.log(`   ✅ ${fileName} (${tris.length} tris, ${(glb.length / 1024).toFixed(1)} KB)`);
  }

  // ───── 生成 ChunkedCollision 配置 ─────
  const config = {
    name: 'Sanyapo-ChunkedCollision',
    rendererScale: 1,
    debugger: true,
    meterScale: 1,
    gaussianSplatting: {
      gaussianComponentType: 'spark',
      // 占位：实际部署时请改成三亚坡的 region-replace-config 路径
      regionReplaceConfigPath: 'TODO: replace with sanyapo region-replace-config.json url',
      gaussianSplats3DOption: {
        sharedMemoryForWorkers: false,
        sphericalHarmonicsDegree: 0,
        ignoreDevicePixelRatio: true,
        enableSIMDInSort: true,
        integerBasedSort: true,
        splatSortDistanceMapPrecision: 32,
        halfPrecisionCovariancesOnGPU: true,
        dynamicScene: true,
        renderMode: 0,
        antialiased: false,
      },
      transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    },
    collision: {
      baseUrl: '/collision-chunks-sanyapo/',
      modules: sdkModules,
      // 保留 region-replace 原始结构（与 sanyapo.json 同 schema，可作为下游 PLY 替换链路输入）
      modulesRaw,
      loadConfig: {
        neighborDistance: 30,
        keepFootChunk: true,
        unloadDelay: 500,
      },
    },
    initial: {
      // 起点取第一个非空块的中心，方便快速进入
      player: (() => {
        const first = sdkModules[0];
        return first
          ? { position: { x: first.center[0], y: 5, z: first.center[2] }, rotation: { x: 0, y: 0, z: 0 } }
          : { position: { x: 0, y: 5, z: 0 }, rotation: { x: 0, y: 0, z: 0 } };
      })(),
      camera: { position: [0, 0, 0], lookUp: [0, -1, 0], lookAt: [0, 0, -1] },
    },
  };

  writeFileSync(CONFIG_OUTPUT, JSON.stringify(config, null, 2));

  console.log(`\n✅ 切割完成！`);
  console.log(`   有效分块: ${sdkModules.length}/${REGIONS.length}（跳过 ${skipped} 个空块）`);
  console.log(`   配置:     ${CONFIG_OUTPUT}`);
}

main().catch((err) => {
  console.error('❌ 切割失败:', err);
  process.exit(1);
});
