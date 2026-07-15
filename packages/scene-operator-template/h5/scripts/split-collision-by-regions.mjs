/**
 * 按自定义区域切割碰撞体 GLB
 *
 * 根据预定义的 modules（每个有 position + bounds 定义 AABB），
 * 将 GLB 中的三角形按重心分配到对应区域，输出分块 GLB + ChunkedCollision 配置。
 *
 * 用法：node scripts/split-collision-by-regions.mjs
 */

import { NodeIO } from '@gltf-transform/core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUT = join(__dirname, '..', '..', '..', '..', 'rome_navmesh_3.glb');
const OUTPUT_DIR = join(__dirname, '..', 'public', 'collision-chunks-rome');
mkdirSync(OUTPUT_DIR, { recursive: true });

// ═══════════════════════════════════════════════════════════
// 59 个区域定义
// ═══════════════════════════════════════════════════════════

const REGIONS = [
  { name: "rome_Nav1_500k", position: [5, 0, -40], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav2_500k", position: [20, 0, -40], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav3_500k", position: [32.5, 0, -60], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav4_500k", position: [6.5, 0, -82.5], bounds: { x: 50, y: 30, z: 20 } },
  { name: "rome_Nav5_500k", position: [-4.77, 0, -60], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav6_500k", position: [-15, 0, -43.5], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav7_500k", position: [-30.5, 0, -54.5], bounds: { x: 10, y: 40, z: 20 } },
  { name: "rome_Nav8_500k", position: [-27.5, 0, -81], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav9_500k", position: [-45.5, 0, -84], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav10_500k", position: [-58, 0, -64.5], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav11_500k", position: [-54.2, 0, -45.1], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav12_500k", position: [-54, 0, -25.5], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav13_500k", position: [-30.5, 0, -16.5], bounds: { x: 10, y: 40, z: 20 } },
  { name: "rome_Nav14_500k", position: [-43.5, 0, -6], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav15_500k", position: [-15, 0, 4], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav16_500k", position: [4, 0, -4], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav17_500k", position: [4, 0, -21], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav18_500k", position: [25, 0, -21], bounds: { x: 24, y: 20, z: 20 } },
  { name: "rome_Nav19_500k", position: [25, 0, -4], bounds: { x: 24, y: 20, z: 20 } },
  { name: "rome_Nav20_500k", position: [12.5, 0, 15.5], bounds: { x: 25, y: 20, z: 20 } },
  { name: "rome_Nav21_500k", position: [12.5, 0, 39], bounds: { x: 25, y: 30, z: 20 } },
  { name: "rome_Nav22_500k", position: [-60, 0, 4.3], bounds: { x: 30, y: 20, z: 20 } },
  { name: "rome_Nav23_500k", position: [-91.56, 0, 3.5], bounds: { x: 35, y: 15, z: 20 } },
  { name: "rome_Nav24_500k", position: [-102.61, 0, -8.63], bounds: { x: 15, y: 15, z: 20 } },
  { name: "rome_Nav25_500k", position: [-129.47, 0, -5.98], bounds: { x: 15, y: 15, z: 20 } },
  { name: "rome_Nav26_500k", position: [-125, 0, 8], bounds: { x: 35, y: 15, z: 20 } },
  { name: "rome_Nav27_500k", position: [-152, 0, 8.35], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav28_500k", position: [-171, 0, 11.13], bounds: { x: 20, y: 25, z: 20 } },
  { name: "rome_Nav29_500k", position: [-141.2, 0, 23.5], bounds: { x: 25, y: 15, z: 20 } },
  { name: "rome_Nav30_500k", position: [-58.01, 0, 24.36], bounds: { x: 30, y: 20, z: 20 } },
  { name: "rome_Nav31_500k", position: [-31.5, 0, 29.5], bounds: { x: 25, y: 14, z: 20 } },
  { name: "rome_Nav32_500k", position: [-41.5, 0, 50], bounds: { x: 14, y: 30, z: 20 } },
  { name: "rome_Nav33_500k", position: [-10.8, 0, 31.08], bounds: { x: 16, y: 38, z: 20 } },
  { name: "rome_Nav34_500k", position: [29.2, 0, 26.86], bounds: { x: 10, y: 42, z: 20 } },
  { name: "rome_Nav35_500k", position: [34.79, 0, 56.38], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav36_500k", position: [11.5, 0, 61.5], bounds: { x: 27.5, y: 15, z: 20 } },
  { name: "rome_Nav37_500k", position: [-7.4, 0, 59.4], bounds: { x: 10, y: 20, z: 20 } },
  { name: "rome_Nav38_500k", position: [-15, 0, 72.5], bounds: { x: 20, y: 10, z: 20 } },
  { name: "rome_Nav39_500k", position: [-36.74, 0, 70.1], bounds: { x: 25, y: 14.5, z: 20 } },
  { name: "rome_Nav40_500k", position: [-20.2, 0, 84.4], bounds: { x: 27, y: 14.5, z: 20 } },
  { name: "rome_Nav41_500k", position: [-32.71, 0, 103], bounds: { x: 27, y: 27, z: 20 } },
  { name: "rome_Nav42_500k", position: [-49.9, 0, 82.3], bounds: { x: 15, y: 25, z: 20 } },
  { name: "rome_Nav43_500k", position: [-60.37, 0, 94.7], bounds: { x: 17.5, y: 32.5, z: 20 } },
  { name: "rome_Nav44_500k", position: [49.93, 0, -54], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav45_500k", position: [47.56, 0, -35.3], bounds: { x: 22, y: 16, z: 20 } },
  { name: "rome_Nav46_500k", position: [65.54, 0, -19.72], bounds: { x: 20, y: 20, z: 20 } },
  { name: "rome_Nav47_500k", position: [60.4, 0, -2], bounds: { x: 20, y: 16, z: 20 } },
  { name: "rome_Nav48_500k", position: [80.2, 0, -19.7], bounds: { x: 10, y: 20, z: 20 } },
  { name: "rome_Nav49_500k", position: [75.2, 0, -41.92], bounds: { x: 10, y: 26, z: 20 } },
  { name: "rome_Nav50_500k", position: [65, 0, -42], bounds: { x: 16, y: 15, z: 20 } },
  { name: "rome_Nav51_500k", position: [89.69, 0, -52.3], bounds: { x: 20, y: 15, z: 20 } },
  { name: "rome_Nav52_500k", position: [108.6, 0, -60.59], bounds: { x: 20, y: 22, z: 20 } },
  { name: "rome_Nav53_500k", position: [125.28, 0, -60.51], bounds: { x: 20, y: 22, z: 20 } },
  { name: "rome_Nav54_500k", position: [125.28, 0, -40.82], bounds: { x: 20, y: 22, z: 20 } },
  { name: "rome_Nav55_500k", position: [138.6, 0, -56.3], bounds: { x: 12, y: 31, z: 20 } },
  { name: "rome_Nav56_500k", position: [62.28, 0, -68.98], bounds: { x: 20, y: 12, z: 20 } },
  { name: "rome_Nav57_500k", position: [62.28, 0, -80], bounds: { x: 20, y: 12, z: 20 } },
  { name: "rome_Nav58_500k", position: [85, 0, -80], bounds: { x: 26, y: 20, z: 20 } },
  { name: "rome_Nav59_500k", position: [89.13, 0, -95.7], bounds: { x: 20, y: 20, z: 20 } },
];

// ═══════════════════════════════════════════════════════════
// GLB 读取 + 三角形提取（与 split-collision-glb.mjs 相同）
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
          const v0 = transformPoint(getVertex(posArray, indexArray[i]), worldMatrix);
          const v1 = transformPoint(getVertex(posArray, indexArray[i + 1]), worldMatrix);
          const v2 = transformPoint(getVertex(posArray, indexArray[i + 2]), worldMatrix);
          triangles.push({ v0, v1, v2 });
        }
      } else {
        for (let i = 0; i < posArray.length; i += 9) {
          const v0 = transformPoint([posArray[i], posArray[i+1], posArray[i+2]], worldMatrix);
          const v1 = transformPoint([posArray[i+3], posArray[i+4], posArray[i+5]], worldMatrix);
          const v2 = transformPoint([posArray[i+6], posArray[i+7], posArray[i+8]], worldMatrix);
          triangles.push({ v0, v1, v2 });
        }
      }
    }
  }
  return triangles;
}

function getVertex(posArray, idx) {
  return [posArray[idx * 3], posArray[idx * 3 + 1], posArray[idx * 3 + 2]];
}

function getNodeWorldMatrix(node) {
  const t = node.getTranslation();
  const r = node.getRotation();
  const s = node.getScale();
  return mat4FromTRS(t, r, s);
}

function mat4FromTRS(t, r, s) {
  const [qx, qy, qz, qw] = r;
  const xx = qx*qx, yy = qy*qy, zz = qz*qz;
  const xy = qx*qy, xz = qx*qz, yz = qy*qz;
  const wx = qw*qx, wy = qw*qy, wz = qw*qz;
  const m = new Float64Array(16);
  m[0]=(1-2*(yy+zz))*s[0]; m[1]=2*(xy+wz)*s[0]; m[2]=2*(xz-wy)*s[0]; m[3]=0;
  m[4]=2*(xy-wz)*s[1]; m[5]=(1-2*(xx+zz))*s[1]; m[6]=2*(yz+wx)*s[1]; m[7]=0;
  m[8]=2*(xz+wy)*s[2]; m[9]=2*(yz-wx)*s[2]; m[10]=(1-2*(xx+yy))*s[2]; m[11]=0;
  m[12]=t[0]; m[13]=t[1]; m[14]=t[2]; m[15]=1;
  return m;
}

function transformPoint(p, mat) {
  const x = p[0], y = p[1], z = p[2];
  return [
    mat[0]*x + mat[4]*y + mat[8]*z + mat[12],
    mat[1]*x + mat[5]*y + mat[9]*z + mat[13],
    mat[2]*x + mat[6]*y + mat[10]*z + mat[14],
  ];
}

// ═══════════════════════════════════════════════════════════
// 区域分配
// ═══════════════════════════════════════════════════════════

const REGION_OVERLAP = 0.5; // 区域边界扩展（米），防止接缝穿透

function isPointInRegion(point, region) {
  const [px, py, pz] = point;
  const [cx, cy, cz] = region.position;
  const { x: bx, y: by, z: bz } = region.bounds;
  const ox = REGION_OVERLAP, oy = REGION_OVERLAP, oz = REGION_OVERLAP;
  return (
    px >= cx - bx/2 - ox && px <= cx + bx/2 + ox &&
    py >= cy - by/2 - oy && py <= cy + by/2 + oy &&
    pz >= cz - bz/2 - oz && pz <= cz + bz/2 + oz
  );
}

/** 三角形是否与区域相交（任一顶点在区域内） */
function isTriangleInRegion(tri, region) {
  return isPointInRegion(tri.v0, region) ||
         isPointInRegion(tri.v1, region) ||
         isPointInRegion(tri.v2, region);
}

function findNearestRegion(point, regions) {
  let bestIdx = 0, bestDist = Infinity;
  for (let i = 0; i < regions.length; i++) {
    const [cx, , cz] = regions[i].position;
    const dx = point[0] - cx, dz = point[2] - cz;
    const dist = dx*dx + dz*dz;
    if (dist < bestDist) { bestDist = dist; bestIdx = i; }
  }
  return bestIdx;
}

// ═══════════════════════════════════════════════════════════
// GLB 输出
// ═══════════════════════════════════════════════════════════

function buildChunkGLB(triangles, name) {
  const positions = [];
  const indices = [];
  const vertexMap = new Map();

  for (const tri of triangles) {
    for (const v of [tri.v0, tri.v1, tri.v2]) {
      const key = `${v[0].toFixed(6)},${v[1].toFixed(6)},${v[2].toFixed(6)}`;
      let idx = vertexMap.get(key);
      if (idx === undefined) {
        idx = positions.length / 3;
        positions.push(v[0], v[1], v[2]);
        vertexMap.set(key, idx);
      }
      indices.push(idx);
    }
  }

  // 计算法线
  const normals = new Array(positions.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i], i1 = indices[i+1], i2 = indices[i+2];
    const ax = positions[i1*3]-positions[i0*3], ay = positions[i1*3+1]-positions[i0*3+1], az = positions[i1*3+2]-positions[i0*3+2];
    const bx = positions[i2*3]-positions[i0*3], by = positions[i2*3+1]-positions[i0*3+1], bz = positions[i2*3+2]-positions[i0*3+2];
    const nx = ay*bz-az*by, ny = az*bx-ax*bz, nz = ax*by-ay*bx;
    const len = Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
    for (const idx of [i0, i1, i2]) {
      normals[idx*3]+=nx/len; normals[idx*3+1]+=ny/len; normals[idx*3+2]+=nz/len;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.sqrt(normals[i]**2+normals[i+1]**2+normals[i+2]**2)||1;
    normals[i]/=len; normals[i+1]/=len; normals[i+2]/=len;
  }

  const posF32 = new Float32Array(positions);
  const normF32 = new Float32Array(normals);
  const useU32 = positions.length/3 > 65535;
  const idxArr = useU32 ? new Uint32Array(indices) : new Uint16Array(indices);
  const idxComponentType = useU32 ? 5125 : 5123;

  const bufferParts = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  // indices
  const idxBytes = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);
  bufferViews.push({ buffer: 0, byteOffset, byteLength: idxBytes.length, target: 34963 });
  bufferParts.push(idxBytes);
  byteOffset += idxBytes.length;
  const pad1 = (4 - byteOffset%4)%4;
  if (pad1) { bufferParts.push(Buffer.alloc(pad1)); byteOffset += pad1; }

  // positions
  const posBytes = Buffer.from(posF32.buffer, posF32.byteOffset, posF32.byteLength);
  bufferViews.push({ buffer: 0, byteOffset, byteLength: posBytes.length, target: 34962 });
  bufferParts.push(posBytes);
  byteOffset += posBytes.length;

  // normals
  const normBytes = Buffer.from(normF32.buffer, normF32.byteOffset, normF32.byteLength);
  bufferViews.push({ buffer: 0, byteOffset, byteLength: normBytes.length, target: 34962 });
  bufferParts.push(normBytes);
  byteOffset += normBytes.length;

  // AABB
  let minPos = [Infinity,Infinity,Infinity], maxPos = [-Infinity,-Infinity,-Infinity];
  for (let i = 0; i < posF32.length; i += 3) {
    minPos[0]=Math.min(minPos[0],posF32[i]); minPos[1]=Math.min(minPos[1],posF32[i+1]); minPos[2]=Math.min(minPos[2],posF32[i+2]);
    maxPos[0]=Math.max(maxPos[0],posF32[i]); maxPos[1]=Math.max(maxPos[1],posF32[i+1]); maxPos[2]=Math.max(maxPos[2],posF32[i+2]);
  }

  let maxIndex = 0;
  for (let i = 0; i < indices.length; i++) { if (indices[i] > maxIndex) maxIndex = indices[i]; }

  accessors.push({ bufferView: 0, componentType: idxComponentType, count: indices.length, type: 'SCALAR', max: [maxIndex], min: [0] });
  accessors.push({ bufferView: 1, componentType: 5126, count: posF32.length/3, type: 'VEC3', max: maxPos, min: minPos });
  accessors.push({ bufferView: 2, componentType: 5126, count: normF32.length/3, type: 'VEC3', max: [1,1,1], min: [-1,-1,-1] });

  const gltf = {
    asset: { version: '2.0', generator: 'split-collision-by-regions' },
    scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives: [{ attributes: { POSITION: 1, NORMAL: 2 }, indices: 0 }] }],
    accessors, bufferViews, buffers: [{ byteLength: byteOffset }],
  };

  const jsonStr = JSON.stringify(gltf);
  const jsonPad = (4-jsonStr.length%4)%4;
  const jsonChunk = Buffer.from(jsonStr + ' '.repeat(jsonPad));
  const binChunk = Buffer.concat(bufferParts);
  const binPad = (4-binChunk.length%4)%4;
  const binPadded = binPad ? Buffer.concat([binChunk, Buffer.alloc(binPad)]) : binChunk;

  const total = 12+8+jsonChunk.length+8+binPadded.length;
  const glb = Buffer.alloc(total);
  let off = 0;
  glb.writeUInt32LE(0x46546C67, off); off+=4;
  glb.writeUInt32LE(2, off); off+=4;
  glb.writeUInt32LE(total, off); off+=4;
  glb.writeUInt32LE(jsonChunk.length, off); off+=4;
  glb.writeUInt32LE(0x4E4F534A, off); off+=4;
  jsonChunk.copy(glb, off); off+=jsonChunk.length;
  glb.writeUInt32LE(binPadded.length, off); off+=4;
  glb.writeUInt32LE(0x004E4942, off); off+=4;
  binPadded.copy(glb, off);
  return glb;
}

// ═══════════════════════════════════════════════════════════
// 主流程
// ═══════════════════════════════════════════════════════════

async function main() {
  console.log(`\n🔪 按自定义区域切割碰撞体`);
  console.log(`   输入: ${INPUT}`);
  console.log(`   区域数: ${REGIONS.length}`);
  console.log(`   输出: ${OUTPUT_DIR}\n`);

  const io = new NodeIO();
  const document = await io.read(INPUT);
  console.log('   ✅ GLB 读取完成');

  const triangles = extractTriangles(document);
  console.log(`   ✅ 提取三角形: ${triangles.length} 个\n`);

  // 初始化桶
  const buckets = REGIONS.map(() => []);
  let unassigned = 0;

  // 分配三角形：任一顶点在区域内即归入（一个三角形可归入多个区域，消除边界间隙）
  for (const tri of triangles) {
    let hitAny = false;
    for (let i = 0; i < REGIONS.length; i++) {
      if (isTriangleInRegion(tri, REGIONS[i])) {
        buckets[i].push(tri);
        hitAny = true;
      }
    }

    if (!hitAny) {
      // 不在任何区域内，归入重心最近的区域
      const centroid = [
        (tri.v0[0]+tri.v1[0]+tri.v2[0])/3,
        (tri.v0[1]+tri.v1[1]+tri.v2[1])/3,
        (tri.v0[2]+tri.v1[2]+tri.v2[2])/3,
      ];
      const nearIdx = findNearestRegion(centroid, REGIONS);
      buckets[nearIdx].push(tri);
      unassigned++;
    }
  }

  console.log(`   分配完成: ${unassigned} 个三角形不在任何区域内（已归入最近块）\n`);

  // 输出 GLB + 配置
  const modules = [];

  for (let i = 0; i < REGIONS.length; i++) {
    const region = REGIONS[i];
    const tris = buckets[i];

    if (tris.length === 0) {
      console.log(`   ⏭️  ${region.name}: 0 三角形，跳过`);
      continue;
    }

    const fileName = `${region.name}.glb`;

    // 顶点保持世界坐标（不做本地化，position=[0,0,0]）
    const glb = buildChunkGLB(tris, region.name);
    writeFileSync(join(OUTPUT_DIR, fileName), glb);

    modules.push({
      id: region.name,
      file: fileName,
      center: region.position,
      size: [region.bounds.x, region.bounds.y, region.bounds.z],
      rotation: [0, 0, 0],
    });

    console.log(`   ✅ ${fileName} (${tris.length} tris, ${(glb.length/1024).toFixed(1)} KB)`);
  }

  // 生成 ChunkedCollision 配置
  const config = {
    name: "Rome-ChunkedCollision",
    rendererScale: 1,
    debugger: true,
    meterScale: 1,
    gaussianSplatting: {
      gaussianComponentType: "spark",
      regionReplaceConfigPath: "https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/timi-activity/gs-viewer/models/showcase/proj_rome/region_replace/region-replace-config.json",
      gaussianSplats3DOption: {
        sharedMemoryForWorkers: false,
        sphericalHarmonicsDegree: 0,
        ignoreDevicePixelRatio: true,
        enableSIMDInSort: true,
        integerBasedSort: true,
        splatSortDistanceMapPrecision: 32,
        halfPrecisionCovariancesOnGPU: true,
        dynamicScene: false,
        renderMode: 0,
        antialiased: false
      },
      transform: { position: [0, 0, 0], rotation: [0, 0, 180], scale: [1, 1, 1] }
    },
    collision: {
      baseUrl: "/collision-chunks-rome/",
      modules,
      loadConfig: {
        neighborDistance: 30,
        keepFootChunk: true,
        unloadDelay: 500
      }
    },
    initial: {
      player: {
        position: { x: 4, y: 5, z: -4 },
        rotation: { x: 0, y: 0, z: 0 }
      },
      camera: {
        position: [0, 0, 0],
        lookUp: [0, -1, 0],
        lookAt: [0, 0, -1]
      }
    }
  };

  const configPath = join(OUTPUT_DIR, '..', 'config', 'model.meta.chunked_collision_rome.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));

  console.log(`\n✅ 切割完成！`);
  console.log(`   有效分块: ${modules.length}/${REGIONS.length}`);
  console.log(`   配置文件: ${configPath}`);
}

main().catch(err => {
  console.error('❌ 切割失败:', err);
  process.exit(1);
});
