/**
 * 按 Gothic Castle 区域切割碰撞体 GLB
 * 用法：node scripts/split-collision-gothic.mjs
 */

import { NodeIO } from '@gltf-transform/core';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INPUT = join(__dirname, '..', '..', '..', '..', 'collision (1).glb');
const OUTPUT_DIR = join(__dirname, '..', 'public', 'collision-chunks-gothic');
mkdirSync(OUTPUT_DIR, { recursive: true });

const REGIONS = [
  { name: "0_-3_0", position: [28.7, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-1_0", position: [68.7, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-2_0", position: [48.7, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-4_0", position: [8.7, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-5_0", position: [-11.3, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-6_0", position: [-31.3, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-7_0", position: [-51.3, -1.4, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-3_0", position: [28.7, -1.4, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-4_0", position: [8.7, -1.4, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-5_0", position: [-11.3, -1.4, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-6_0", position: [-31.3, -1.4, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "-1_-10_1", position: [-111.3, 20.6, 44.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "-1_-8_1", position: [-71.3, 20.6, 44.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "-1_-9_1", position: [-91.3, 20.6, 44.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-10_1", position: [-111.3, 20.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-11_1", position: [-131.3, 20.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-7_1", position: [-51.3, 20.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-8_1", position: [-71.3, 20.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-9_1", position: [-91.3, 20.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-10_1", position: [-111.3, 20.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-11_1", position: [-131.3, 20.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-7_1", position: [-51.3, 20.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-8_1", position: [-71.3, 20.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-9_1", position: [-91.3, 20.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "2_-12_1", position: [-151.3, 20.6, -16.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-12_2", position: [-151.3, 42.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-13_2", position: [-171.3, 42.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "0_-14_2", position: [-191.3, 42.6, 24.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-12_2", position: [-151.3, 42.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-13_2", position: [-171.3, 42.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "1_-14_2", position: [-191.3, 42.6, 4.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "2_-13_2", position: [-171.3, 42.6, -16.0], bounds: { x: 20, y: 22, z: 20 } },
  { name: "2_-14_2", position: [-191.3, 42.6, -16.0], bounds: { x: 20, y: 22, z: 20 } },
];

const REGION_OVERLAP = 0.5;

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
            v0: transformPoint(getVertex(posArray, indexArray[i]), worldMatrix),
            v1: transformPoint(getVertex(posArray, indexArray[i+1]), worldMatrix),
            v2: transformPoint(getVertex(posArray, indexArray[i+2]), worldMatrix),
          });
        }
      } else {
        for (let i = 0; i < posArray.length; i += 9) {
          triangles.push({
            v0: transformPoint([posArray[i], posArray[i+1], posArray[i+2]], worldMatrix),
            v1: transformPoint([posArray[i+3], posArray[i+4], posArray[i+5]], worldMatrix),
            v2: transformPoint([posArray[i+6], posArray[i+7], posArray[i+8]], worldMatrix),
          });
        }
      }
    }
  }
  return triangles;
}

function getVertex(arr, idx) { return [arr[idx*3], arr[idx*3+1], arr[idx*3+2]]; }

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
    mat[0]*p[0]+mat[4]*p[1]+mat[8]*p[2]+mat[12],
    mat[1]*p[0]+mat[5]*p[1]+mat[9]*p[2]+mat[13],
    mat[2]*p[0]+mat[6]*p[1]+mat[10]*p[2]+mat[14],
  ];
}

function isPointInRegion(point, region) {
  const [px, py, pz] = point;
  const [cx, cy, cz] = region.position;
  const { x: bx, y: by, z: bz } = region.bounds;
  const o = REGION_OVERLAP;
  return px >= cx-bx/2-o && px <= cx+bx/2+o && py >= cy-by/2-o && py <= cy+by/2+o && pz >= cz-bz/2-o && pz <= cz+bz/2+o;
}

function isTriangleInRegion(tri, region) {
  return isPointInRegion(tri.v0, region) || isPointInRegion(tri.v1, region) || isPointInRegion(tri.v2, region);
}

function findNearestRegion(point, regions) {
  let best = 0, bestD = Infinity;
  for (let i = 0; i < regions.length; i++) {
    const [cx,,cz] = regions[i].position;
    const d = (point[0]-cx)**2 + (point[2]-cz)**2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

function buildChunkGLB(triangles, name) {
  const positions = [], indices = [], vertexMap = new Map();
  for (const tri of triangles) {
    for (const v of [tri.v0, tri.v1, tri.v2]) {
      const key = `${v[0].toFixed(6)},${v[1].toFixed(6)},${v[2].toFixed(6)}`;
      let idx = vertexMap.get(key);
      if (idx === undefined) { idx = positions.length/3; positions.push(v[0],v[1],v[2]); vertexMap.set(key, idx); }
      indices.push(idx);
    }
  }
  const normals = new Array(positions.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const i0=indices[i], i1=indices[i+1], i2=indices[i+2];
    const ax=positions[i1*3]-positions[i0*3], ay=positions[i1*3+1]-positions[i0*3+1], az=positions[i1*3+2]-positions[i0*3+2];
    const bx=positions[i2*3]-positions[i0*3], by=positions[i2*3+1]-positions[i0*3+1], bz=positions[i2*3+2]-positions[i0*3+2];
    const nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx, len=Math.sqrt(nx*nx+ny*ny+nz*nz)||1;
    for (const idx of [i0,i1,i2]) { normals[idx*3]+=nx/len; normals[idx*3+1]+=ny/len; normals[idx*3+2]+=nz/len; }
  }
  for (let i = 0; i < normals.length; i+=3) { const l=Math.sqrt(normals[i]**2+normals[i+1]**2+normals[i+2]**2)||1; normals[i]/=l; normals[i+1]/=l; normals[i+2]/=l; }

  const posF32 = new Float32Array(positions), normF32 = new Float32Array(normals);
  const useU32 = positions.length/3 > 65535;
  const idxArr = useU32 ? new Uint32Array(indices) : new Uint16Array(indices);
  const idxType = useU32 ? 5125 : 5123;

  const parts = [], views = [], accs = [];
  let off = 0;
  const idxB = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);
  views.push({ buffer:0, byteOffset:off, byteLength:idxB.length, target:34963 }); parts.push(idxB); off+=idxB.length;
  const pad1=(4-off%4)%4; if(pad1){parts.push(Buffer.alloc(pad1));off+=pad1;}
  const posB = Buffer.from(posF32.buffer, posF32.byteOffset, posF32.byteLength);
  views.push({ buffer:0, byteOffset:off, byteLength:posB.length, target:34962 }); parts.push(posB); off+=posB.length;
  const normB = Buffer.from(normF32.buffer, normF32.byteOffset, normF32.byteLength);
  views.push({ buffer:0, byteOffset:off, byteLength:normB.length, target:34962 }); parts.push(normB); off+=normB.length;

  let minP=[Infinity,Infinity,Infinity], maxP=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<posF32.length;i+=3){minP[0]=Math.min(minP[0],posF32[i]);minP[1]=Math.min(minP[1],posF32[i+1]);minP[2]=Math.min(minP[2],posF32[i+2]);maxP[0]=Math.max(maxP[0],posF32[i]);maxP[1]=Math.max(maxP[1],posF32[i+1]);maxP[2]=Math.max(maxP[2],posF32[i+2]);}
  let maxIdx=0; for(let i=0;i<indices.length;i++){if(indices[i]>maxIdx)maxIdx=indices[i];}

  accs.push({bufferView:0,componentType:idxType,count:indices.length,type:'SCALAR',max:[maxIdx],min:[0]});
  accs.push({bufferView:1,componentType:5126,count:posF32.length/3,type:'VEC3',max:maxP,min:minP});
  accs.push({bufferView:2,componentType:5126,count:normF32.length/3,type:'VEC3',max:[1,1,1],min:[-1,-1,-1]});

  const gltf = {asset:{version:'2.0',generator:'split-gothic'},scene:0,scenes:[{nodes:[0]}],nodes:[{name,mesh:0}],meshes:[{name,primitives:[{attributes:{POSITION:1,NORMAL:2},indices:0}]}],accessors:accs,bufferViews:views,buffers:[{byteLength:off}]};
  const js = JSON.stringify(gltf), jp=(4-js.length%4)%4, jc=Buffer.from(js+' '.repeat(jp));
  const bc=Buffer.concat(parts), bp=(4-bc.length%4)%4, bcp=bp?Buffer.concat([bc,Buffer.alloc(bp)]):bc;
  const tot=12+8+jc.length+8+bcp.length, glb=Buffer.alloc(tot);
  let o2=0;
  glb.writeUInt32LE(0x46546C67,o2);o2+=4; glb.writeUInt32LE(2,o2);o2+=4; glb.writeUInt32LE(tot,o2);o2+=4;
  glb.writeUInt32LE(jc.length,o2);o2+=4; glb.writeUInt32LE(0x4E4F534A,o2);o2+=4; jc.copy(glb,o2);o2+=jc.length;
  glb.writeUInt32LE(bcp.length,o2);o2+=4; glb.writeUInt32LE(0x004E4942,o2);o2+=4; bcp.copy(glb,o2);
  return glb;
}

async function main() {
  console.log(`\n🔪 Gothic Castle 碰撞体切割`);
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
      if (isTriangleInRegion(tri, REGIONS[i])) { buckets[i].push(tri); hitAny = true; }
    }
    if (!hitAny) {
      const c = [(tri.v0[0]+tri.v1[0]+tri.v2[0])/3, (tri.v0[1]+tri.v1[1]+tri.v2[1])/3, (tri.v0[2]+tri.v1[2]+tri.v2[2])/3];
      buckets[findNearestRegion(c, REGIONS)].push(tri);
      unassigned++;
    }
  }

  console.log(`   分配完成: ${unassigned} 个三角形不在任何区域内（已归入最近块）\n`);

  const modules = [];
  for (let i = 0; i < REGIONS.length; i++) {
    const region = REGIONS[i], tris = buckets[i];
    if (tris.length === 0) { console.log(`   ⏭️  ${region.name}: 0 tris, 跳过`); continue; }
    const fileName = `${region.name}.glb`;
    const glb = buildChunkGLB(tris, region.name);
    writeFileSync(join(OUTPUT_DIR, fileName), glb);
    modules.push({
      id: region.name, file: fileName,
      center: region.position,
      size: [region.bounds.x, region.bounds.y, region.bounds.z],
      rotation: [0, 0, 0],
    });
    console.log(`   ✅ ${fileName} (${tris.length} tris, ${(glb.length/1024).toFixed(1)} KB)`);
  }

  const config = {
    name: "GothicCastle-ChunkedCollision",
    rendererScale: 1, debugger: true, meterScale: 1,
    gaussianSplatting: {
      gaussianComponentType: "spark",
      regionReplaceConfigPath: "https://mogs-1300354879.cos.ap-shanghai.myqcloud.com/mogs/nobody/gs-viewer/models/showcase/proj_gothic_castle/region_replace/region-replace-config.json",
      gaussianSplats3DOption: { sharedMemoryForWorkers:false, sphericalHarmonicsDegree:0, ignoreDevicePixelRatio:true, enableSIMDInSort:true, integerBasedSort:true, splatSortDistanceMapPrecision:32, halfPrecisionCovariancesOnGPU:true, dynamicScene:false, renderMode:0, antialiased:false },
      transform: { position:[0,0,0], rotation:[0,0,0], scale:[1,1,1] }
    },
    collision: {
      baseUrl: "/collision-chunks-gothic/",
      modules,
      loadConfig: { neighborDistance: 30, keepFootChunk: true, unloadDelay: 500 }
    },
    initial: {
      player: { position: { x: 28.7, y: 5, z: 24 }, rotation: { x: 0, y: 0, z: 0 } },
      camera: { position: [0,0,0], lookUp: [0,-1,0], lookAt: [0,0,-1] }
    }
  };

  const configPath = join(OUTPUT_DIR, '..', 'config', 'model.meta.chunked_collision_gothic.json');
  writeFileSync(configPath, JSON.stringify(config, null, 2));

  console.log(`\n✅ 切割完成！ 有效分块: ${modules.length}/${REGIONS.length}`);
  console.log(`   配置: ${configPath}`);
}

main().catch(err => { console.error('❌', err); process.exit(1); });
