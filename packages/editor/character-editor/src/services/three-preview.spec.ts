import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const parseMock = vi.fn();

vi.mock('three/examples/jsm/loaders/DRACOLoader.js', () => ({
  DRACOLoader: class MockDracoLoader {
    setDecoderPath() {
      return undefined;
    }

    dispose() {
      return undefined;
    }
  },
}));

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class MockGLTFLoader {
    setDRACOLoader() {
      return undefined;
    }

    parse(buffer: ArrayBuffer, path: string, onLoad: (gltf: unknown) => void, onError: (error: unknown) => void) {
      return parseMock(buffer, path, onLoad, onError);
    }
  },
}));

function createQuaternionTrack(nodeName: string): THREE.QuaternionKeyframeTrack {
  return new THREE.QuaternionKeyframeTrack(nodeName + '.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
}

function createQuaternionTrackWithPath(pathNodeName: string): THREE.QuaternionKeyframeTrack {
  return new THREE.QuaternionKeyframeTrack(pathNodeName + '.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
}

function createScaleTrack(nodeName: string): THREE.VectorKeyframeTrack {
  return new THREE.VectorKeyframeTrack(nodeName + '.scale', [0, 1], [1, 1, 1, 1.02, 0.98, 1]);
}


function buildSourceScene(nodeName: string): THREE.Group {

  const root = new THREE.Group();
  const node = new THREE.Bone();
  node.name = nodeName;
  root.add(node);
  return root;
}

function buildTargetSceneWithSkeleton(candidateNames: string[], preferredName: string): { root: THREE.Group; preferredBone: THREE.Bone } {
  const root = new THREE.Group();
  const bones = candidateNames.map((name) => {
    const bone = new THREE.Bone();
    bone.name = name;
    root.add(bone);
    return bone;
  });

  const preferredBone = bones.find((bone) => bone.name === preferredName) as THREE.Bone;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3));
  const skinnedMesh = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
  skinnedMesh.bind(new THREE.Skeleton([preferredBone]));
  root.add(skinnedMesh);

  return { root, preferredBone };
}

describe('three-preview', () => {
  beforeEach(() => {
    parseMock.mockReset();
  });

  it('load 在未 mount 时也能解析 clips 与统计信息', async () => {
    parseMock.mockImplementation((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
      const scene = new THREE.Group();
      onLoad({
        scene,
        scenes: [scene],
        animations: [new THREE.AnimationClip('idle', 1.25, [])],
      });
    });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    const result = await preview.load(new ArrayBuffer(16), 'file-1');

    expect(result.clips).toEqual([{ name: 'idle', duration: 1.25 }]);
    expect(result.availableMorphTargets).toEqual([]);
    expect(result.stats.animationCount).toBe(1);

    preview.dispose();
  });

  it('mergeClipToFile 会按归一化节点名重定向轨道到目标骨架', async () => {
    parseMock
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const sourceRoot = buildSourceScene('Hips.001');
        onLoad({
          scene: sourceRoot,
          scenes: [sourceRoot],
          animations: [new THREE.AnimationClip('run', 1, [createQuaternionTrack('Hips.001')])],
        });
      })
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const { root } = buildTargetSceneWithSkeleton(['Hips'], 'Hips');
        onLoad({
          scene: root,
          scenes: [root],
          animations: [new THREE.AnimationClip('idle', 1, [])],
        });
      });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    await preview.load(new ArrayBuffer(8), 'source');
    await preview.load(new ArrayBuffer(8), 'target');

    const result = preview.mergeClipToFile('source', 'run', 'target', 'Running');
    expect(result.ok).toBe(true);


    const loadedFiles = (preview as unknown as { loadedFiles: Map<string, { root: THREE.Object3D; clipsByName: Map<string, THREE.AnimationClip> }> }).loadedFiles;
    const targetLoaded = loadedFiles.get('target');
    const mergedClip = targetLoaded?.clipsByName.get('Running');
    const hipsNode = THREE.PropertyBinding.findNode(targetLoaded?.root as THREE.Object3D, 'Hips') as THREE.Object3D;

    expect(mergedClip).toBeTruthy();
    expect(mergedClip?.tracks[0]?.name.startsWith(hipsNode.uuid)).toBe(true);

    preview.dispose();
  });

  it('mergeClipToFile 支持层级路径轨道名并映射到目标骨架', async () => {
    parseMock
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const sourceRoot = buildSourceScene('Hips.001');
        onLoad({
          scene: sourceRoot,
          scenes: [sourceRoot],
          animations: [new THREE.AnimationClip('run_path', 1, [createQuaternionTrackWithPath('Armature/Hips.001')])],
        });
      })
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const { root } = buildTargetSceneWithSkeleton(['Hips'], 'Hips');
        onLoad({
          scene: root,
          scenes: [root],
          animations: [new THREE.AnimationClip('idle', 1, [])],
        });
      });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    await preview.load(new ArrayBuffer(8), 'source');
    await preview.load(new ArrayBuffer(8), 'target');

    const result = preview.mergeClipToFile('source', 'run_path', 'target', 'RunningPath');
    expect(result.ok).toBe(true);


    const loadedFiles = (preview as unknown as { loadedFiles: Map<string, { root: THREE.Object3D; clipsByName: Map<string, THREE.AnimationClip> }> }).loadedFiles;
    const targetLoaded = loadedFiles.get('target');
    const mergedClip = targetLoaded?.clipsByName.get('RunningPath');

    expect(mergedClip).toBeTruthy();
    expect(mergedClip?.tracks.length).toBe(1);

    preview.dispose();
  });

  it('mergeClipToFile 在重名节点中优先选择骨架关节节点', async () => {

    parseMock
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const sourceRoot = buildSourceScene('Arm.002');
        onLoad({
          scene: sourceRoot,
          scenes: [sourceRoot],
          animations: [new THREE.AnimationClip('attack', 1, [createQuaternionTrack('Arm.002')])],
        });
      })
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const { root, preferredBone } = buildTargetSceneWithSkeleton(['Arm', 'Arm.001'], 'Arm.001');
        onLoad({
          scene: root,
          scenes: [root],
          animations: [new THREE.AnimationClip('idle', 1, [])],
          __preferredBone: preferredBone,
        });
      });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    await preview.load(new ArrayBuffer(8), 'source');
    await preview.load(new ArrayBuffer(8), 'target');

    const result = preview.mergeClipToFile('source', 'attack', 'target', 'AttackMerged');
    expect(result.ok).toBe(true);


    const loadedFiles = (preview as unknown as { loadedFiles: Map<string, { root: THREE.Object3D; clipsByName: Map<string, THREE.AnimationClip> }> }).loadedFiles;
    const targetLoaded = loadedFiles.get('target');
    const mergedClip = targetLoaded?.clipsByName.get('AttackMerged');
    const preferredNode = Array.from((targetLoaded?.root as THREE.Object3D).children).find((node) => node.name === 'Arm.001') as THREE.Object3D;

    expect(mergedClip).toBeTruthy();
    expect(mergedClip?.tracks[0]?.name.startsWith(preferredNode.uuid)).toBe(true);

    preview.dispose();
  });

  it('mergeClipToFile 会保留骨骼 scale 轨道（与 py 脚本对齐）', async () => {
    parseMock
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const sourceRoot = buildSourceScene('Hips.001');
        onLoad({
          scene: sourceRoot,
          scenes: [sourceRoot],
          animations: [new THREE.AnimationClip('scale_anim', 1, [createScaleTrack('Hips.001')])],
        });
      })
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const { root } = buildTargetSceneWithSkeleton(['Hips'], 'Hips');
        onLoad({
          scene: root,
          scenes: [root],
          animations: [new THREE.AnimationClip('idle', 1, [])],
        });
      });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    await preview.load(new ArrayBuffer(8), 'source');
    await preview.load(new ArrayBuffer(8), 'target');

    const result = preview.mergeClipToFile('source', 'scale_anim', 'target', 'ScaleMerged');
    expect(result.ok).toBe(true);
    expect(result.droppedBoneScaleTrackCount).toBe(0);
    expect(result.mergedTrackCount).toBe(1);

    const loadedFiles = (preview as unknown as { loadedFiles: Map<string, { clipsByName: Map<string, THREE.AnimationClip> }> }).loadedFiles;
    const targetLoaded = loadedFiles.get('target');
    expect(targetLoaded?.clipsByName.get('ScaleMerged')?.tracks.length).toBe(1);

    preview.dispose();
  });

  it('mergeClipToFile 强制模式会丢弃无法映射轨道并保留可用轨道', async () => {

    parseMock
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const sourceRoot = new THREE.Group();
        const hips = new THREE.Bone();
        hips.name = 'Hips.001';
        const spine = new THREE.Bone();
        spine.name = 'Spine.001';
        sourceRoot.add(hips, spine);
        onLoad({
          scene: sourceRoot,
          scenes: [sourceRoot],
          animations: [
            new THREE.AnimationClip('mixed', 1, [
              createQuaternionTrack('Hips.001'),
              createQuaternionTrack('Spine.001'),
            ]),
          ],
        });
      })
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const { root } = buildTargetSceneWithSkeleton(['Hips'], 'Hips');
        onLoad({
          scene: root,
          scenes: [root],
          animations: [new THREE.AnimationClip('idle', 1, [])],
        });
      });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    await preview.load(new ArrayBuffer(8), 'source');
    await preview.load(new ArrayBuffer(8), 'target');

    const result = preview.mergeClipToFile('source', 'mixed', 'target', 'MixedForced', { force: true });
    expect(result.ok).toBe(true);
    expect(result.missingNodeMappings).toContain('Spine');
    expect(result.mergedTrackCount).toBe(1);

    const loadedFiles = (preview as unknown as { loadedFiles: Map<string, { clipsByName: Map<string, THREE.AnimationClip> }> }).loadedFiles;
    const targetLoaded = loadedFiles.get('target');
    expect(targetLoaded?.clipsByName.has('MixedForced')).toBe(true);

    preview.dispose();
  });

  it('mergeClipToFile 缺失节点映射时会严格失败', async () => {

    parseMock
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const sourceRoot = buildSourceScene('Spine.001');
        onLoad({
          scene: sourceRoot,
          scenes: [sourceRoot],
          animations: [new THREE.AnimationClip('jump', 1, [createQuaternionTrack('Spine.001')])],
        });
      })
      .mockImplementationOnce((_buffer: ArrayBuffer, _path: string, onLoad: (gltf: unknown) => void) => {
        const { root } = buildTargetSceneWithSkeleton(['Hips'], 'Hips');
        onLoad({
          scene: root,
          scenes: [root],
          animations: [new THREE.AnimationClip('idle', 1, [])],
        });
      });

    const { ThreePreview } = await import('./three-preview');
    const preview = new ThreePreview();

    await preview.load(new ArrayBuffer(8), 'source');
    await preview.load(new ArrayBuffer(8), 'target');

    const result = preview.mergeClipToFile('source', 'jump', 'target', 'JumpMerged');
    expect(result.ok).toBe(false);
    expect(result.code).toBe('strict_node_mapping_failed');


    const loadedFiles = (preview as unknown as { loadedFiles: Map<string, { clipsByName: Map<string, THREE.AnimationClip> }> }).loadedFiles;
    const targetLoaded = loadedFiles.get('target');
    expect(targetLoaded?.clipsByName.has('JumpMerged')).toBe(false);

    preview.dispose();
  });
});
