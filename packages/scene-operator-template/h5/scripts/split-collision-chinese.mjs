/**
 * 按 Chinese Garden 区域切割碰撞体 GLB
 *
 * 输入：scripts/chinese.glb
 * 输出：public/collision-chunks-chinese/<region.name>.glb
 * 配置：public/config/model.meta.chunked_collision_chinese.json
 *
 * 用法：node scripts/split-collision-chinese.mjs
 */

import { NodeIO } from '@gltf-transform/core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUT = join(__dirname, 'chinese.glb');
const OUTPUT_DIR = join(__dirname, '..', 'public', 'collision-chunks-chinese');
mkdirSync(OUTPUT_DIR, { recursive: true });

// ═══════════════════════════════════════════════════════════
// 7 个区域定义（来源：用户指定 modules 配置）
// 文件命名直接使用 region.name
// ═══════════════════════════════════════════════════════════

const REGIONS = [
  { name: '-1_0_0_morton', position: [  0.0, 10.0,   9.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '-1_0_0_morton' },
  { name: '-1_-1_0',       position: [-24.0, 10.0,   9.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '-1_-1_0' },
  { name: '-1_-2_0',       position: [-48.0, 10.0,   9.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '-1_-2_0' },
  { name: '-2_0_0',        position: [  0.0, 10.0,  31.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '-2_0_0' },
  { name: '0_0_0',         position: [  0.0, 10.0, -13.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '0_0_0' },
  { name: '0_-1_0',        position: [-24.0, 10.0, -13.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '0_-1_0' },
  { name: '0_-2_0',        position: [-48.0, 10.0, -13.0], bounds: { x: 24.0, y: 20.0, z: 22.0 }, ply_name: '0_-2_0' },
];

const REGION_OVERLAP = 0.5; // 区域边界扩展（米），防止接缝穿透

// ═══════════════════════════════════════════════════════════
// 世界变换烘焙
// ═══════════════════════════════════════════════════════════
// 原配置中 collision.transform.rotation = [0, 90, 0]，运行时由 SDK 对整个
// GLB 施加 Y 轴 90° 旋转。切割后我们将"块"分散加载、且每块 rotation=[0,0,0]，
// 所以必须在脚本里把同样的旋转烘焙进顶点，使产物 GLB 的几何已经位于场景
// 世界空间。这样 AABB 相交测试和 SDK 加载都能直接用 REGIONS 里的世界坐标。
//
// Ry(90°)：x' = cos*x + sin*z；z' = -sin*x + cos*z；y 不变。
const WORLD_ROTATION_Y_DEG = 90;
const _WRY = WORLD_ROTATION_Y_DEG * Math.PI / 180;
const _WRY_COS = Math.cos(_WRY);
const _WRY_SIN = Math.sin(_WRY);

function applyWorldRotation(p) {
  return [
    _WRY_COS * p[0] + _WRY_SIN * p[2],
    p[1],
   -_WRY_SIN * p[0] + _WRY_COS * p[2],
  ];
}

// ═══════════════════════════════════════════════════════════
// GLB 读取 + 三角形提取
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
            v0: applyWorldRotation(transformPoint(getVertex(posArray, indexArray[i]),     worldMatrix)),
            v1: applyWorldRotation(transformPoint(getVertex(posArray, indexArray[i + 1]), worldMatrix)),
            v2: applyWorldRotation(transformPoint(getVertex(posArray, indexArray[i + 2]), worldMatrix)),
          });
        }
      } else {
        for (let i = 0; i < posArray.length; i += 9) {
          triangles.push({
            v0: applyWorldRotation(transformPoint([posArray[i],   posArray[i+1], posArray[i+2]], worldMatrix)),
            v1: applyWorldRotation(transformPoint([posArray[i+3], posArray[i+4], posArray[i+5]], worldMatrix)),
            v2: applyWorldRotation(transformPoint([posArray[i+6], posArray[i+7], posArray[i+8]], worldMatrix)),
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
// ═══════════════════════════════════════════════════════════

function isPointInRegion(point, region) {
  const [px, py, pz] = point;
  const [cx, cy, cz] = region.position;
  const { x: bx, y: by, z: bz } = region.bounds;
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
    const d = (point[0]-cx)**2 + (point[2]-cz)**2;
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

  // 计算法线
  const normals = new Array(positions.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i], i1 = indices[i + 1], i2 = indices[i + 2];
    const ax = positions[i1*3]   - positions[i0*3],   ay = positions[i1*3+1] - positions[i0*3+1], az = positions[i1*3+2] - positions[i0*3+2];
    const bx = positions[i2*3]   - positions[i0*3],   by = positions[i2*3+1] - positions[i0*3+1], bz = positions[i2*3+2] - positions[i0*3+2];
    const nx = ay*bz - az*by, ny = az*bx - ax*bz, nz = ax*by - ay*bx;
    const len = Math.sqrt(nx*nx + ny*ny + nz*nz) || 1;
    for (const idx of [i0, i1, i2]) {
      normals[idx*3]     += nx/len;
      normals[idx*3 + 1] += ny/len;
      normals[idx*3 + 2] += nz/len;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.sqrt(normals[i]**2 + normals[i+1]**2 + normals[i+2]**2) || 1;
    normals[i] /= l; normals[i+1] /= l; normals[i+2] /= l;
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

  accs.push({ bufferView: 0, componentType: idxType, count: indices.length,       type: 'SCALAR', max: [maxIdx], min: [0] });
  accs.push({ bufferView: 1, componentType: 5126,    count: posF32.length / 3,    type: 'VEC3',   max: maxP,     min: minP });
  accs.push({ bufferView: 2, componentType: 5126,    count: normF32.length / 3,   type: 'VEC3',   max: [1,1,1],  min: [-1,-1,-1] });

  const gltf = {
    asset: { version: '2.0', generator: 'split-collision-chinese' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0 }] }],
    accessors: accs, bufferViews: views, buffers: [{ byteLength: off }],
  };

  const js = JSON.stringify(gltf), jp = (4 - js.length % 4) % 4, jc = Buffer.from(js + ' '.repeat(jp));
  const bc = Buffer.concat(parts), bp = (4 - bc.length % 4) % 4, bcp = bp ? Buffer.concat([bc, Buffer.alloc(bp)]) : bc;
  const tot = 12 + 8 + jc.length + 8 + bcp.length;
  const glb = Buffer.alloc(tot);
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
  console.log(`\n🔪 Chinese Garden 碰撞体切割`);
  console.log(`   输入: ${INPUT}`);
  console.log(`   区域数: ${REGIONS.length}`);
  console.log(`   输出: ${OUTPUT_DIR}\n`);

  const io = new NodeIO();
  const document = await io.read(INPUT);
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
      const c = [
        (tri.v0[0] + tri.v1[0] + tri.v2[0]) / 3,
        (tri.v0[1] + tri.v1[1] + tri.v2[1]) / 3,
        (tri.v0[2] + tri.v1[2] + tri.v2[2]) / 3,
      ];
      buckets[findNearestRegion(c, REGIONS)].push(tri);
      unassigned++;
    }
  }

  console.log(`   分配完成: ${unassigned} 个三角形不在任何区域内（已归入最近块）\n`);

  // 用户指定的 modules 格式：{ name, transform, bounds, collision_name, ply_name }
  const modules = [];
  // SDK 期望的扁平 modules 格式：{ id, file, center, size, rotation }
  const sdkModules = [];

  for (let i = 0; i < REGIONS.length; i++) {
    const region = REGIONS[i];
    const tris = buckets[i];
    if (tris.length === 0) {
      console.log(`   ⏭️  ${region.name}: 0 tris, 跳过`);
      continue;
    }
    const fileName = `${region.name}.glb`;
    const glb = buildChunkGLB(tris, region.name);
    writeFileSync(join(OUTPUT_DIR, fileName), glb);

    modules.push({
      name: region.name,
      transform: {
        position: region.position,
        rotation: [1, 0, 0, 0],
        scale: [1, 1, 1],
      },
      bounds: { x: region.bounds.x, y: region.bounds.y, z: region.bounds.z },
      collision_name: [fileName],
      ply_name: [region.ply_name],
    });

    sdkModules.push({
      id: region.name,
      file: fileName,
      center: region.position,
      size: [region.bounds.x, region.bounds.y, region.bounds.z],
      rotation: [0, 0, 0],
    });

    console.log(`   ✅ ${fileName} (${tris.length} tris, ${(glb.length / 1024).toFixed(1)} KB)`);
  }

  // ───── 生成 ChunkedCollision 配置（与 SDK CollisionManager 兼容） ─────
  const config = {
    name: 'ChineseGarden-ChunkedCollision',
    rendererScale: 1,
    debugger: true,
    meterScale: 1,
    gaussianSplatting: {
      gaussianComponentType: 'spark',
      regionReplaceConfigPath:
        'https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/nobody/gs-viewer/models/showcase/proj_chinese_garden/region_replace/region-replace-config_no_sky_ue_relight.json',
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
      transform: { position: [0, 0, 0], rotation: [0, 0, 180], scale: [1, 1, 1] },
    },
    collision: {
      baseUrl: '/collision-chunks-chinese/',
      modules: sdkModules,
      // 原始用户配置（供后续工具/PLY 替换链路参考）
      modulesRaw: modules,
      loadConfig: {
        neighborDistance: 30,
        keepFootChunk: true,
        unloadDelay: 500,
      },
    },
    initial: {
      player: {
        position: { x: -8.06, y: 1.14, z: 0 },
        rotation: { x: 0, y: 20, z: 0 },
      },
      camera: { position: [0, 0, 0], lookUp: [0, -1, 0], lookAt: [0, 0, -1] },
    },
  };

  const configPath = join(OUTPUT_DIR, '..', 'config', 'model.meta.chunked_collision_chinese.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));

  console.log(`\n✅ 切割完成！ 有效分块: ${sdkModules.length}/${REGIONS.length}`);
  console.log(`   配置: ${configPath}`);
}

main().catch((err) => {
  console.error('❌ 切割失败:', err);
  process.exit(1);
});
