<template>
  <div v-if="showDebugPanel" class="debug-panel">
    <div class="debug-header">
      <h3>🔧 Debug Panel</h3>
      <button class="close-btn" @click="togglePanel">×</button>
    </div>

    <div class="debug-content">
      <!-- 分享 / 小程序透传：仅在 OpenID 验证通过时显示，与 metaverse debug-panel 对齐 -->
      <div v-if="enableSecondShareVisible" class="debug-section">
        <h4>📤 分享</h4>
        <div class="debug-controls">
          <label class="debug-checkbox">
            <input v-model="enableSecondShare" type="checkbox" @change="onEnableSecondShareChange" />
            <span>允许二次分享</span>
          </label>
        </div>
      </div>

      <!-- 可视化控制 -->
      <div class="debug-section">
        <h4>🎨 可视化</h4>
        <div class="debug-controls">
          <label class="debug-checkbox">
            <input v-model="debugConfig.showColliders" type="checkbox" @change="onColliderVisualToggle('showColliders')" />
            <span>显示碰撞体线框</span>
          </label>

          <label class="debug-checkbox">
            <input v-model="debugConfig.showColliderSolid" type="checkbox" @change="onColliderVisualToggle('showColliderSolid')" />
            <span>显示碰撞体面</span>
          </label>

          <label class="debug-checkbox">
            <input v-model="debugConfig.showCharacterController" type="checkbox" @change="onConfigChange" />
            <span>显示角色控制器</span>
          </label>

          <label class="debug-checkbox">
            <input v-model="debugConfig.wireframeMode" type="checkbox" @change="onConfigChange" />
            <span>线框模式</span>
          </label>

          <label class="debug-checkbox">
            <input v-model="debugConfig.showTerrain" type="checkbox" @change="onConfigChange" />
            <span>显示地形碰撞</span>
          </label>

          <label class="debug-checkbox">
            <input v-model="debugConfig.showCliffDetection" type="checkbox" @change="onConfigChange" />
            <span>显示悬崖检测</span>
          </label>

          <label class="debug-checkbox">
            <input v-model="debugConfig.showGaussianBounds" type="checkbox" @change="onConfigChange" />
            <span>显示高斯泼溅边界</span>
          </label>
        </div>
      </div>

      <!-- HDR 控制 -->
      <div class="debug-section">
        <h4>🌅 光照及后处理</h4>
        <div class="checkbox-group">
          <label class="debug-checkbox">
            <input v-model="showDebugHDRMesh" type="checkbox" @change="onDebugHDRMeshChange" />
            <span>显示DebugHDR Mesh</span>
          </label>
          <label class="debug-checkbox">
            <input v-model="showDebugSpheres" type="checkbox" @change="onDebugSpheresChange" />
            <span>显示DebugMesh（灰球+白球）</span>
          </label>
        </div>

        <div class="hdr-upload-control">
          <label class="input-label">HDR环境贴图:</label>

          <!-- 如果已从配置加载了 HDR，显示配置信息 -->
          <div v-if="isHDRLoaded && isConfigHDR" class="config-hdr-info">
            <span class="config-label">📋 来自配置:</span>
            <span class="config-url" :title="hdrFileUrl">{{ hdrFileName }}</span>
          </div>

          <!-- 文件上传区域 -->
          <div
            v-else
            class="hdr-upload-area"
            :class="{ 'drag-over': isDragOver, 'has-file': hdrFileName }"
            @dragover.prevent="onDragOver"
            @dragleave.prevent="onDragLeave"
            @drop.prevent="onFileDrop"
            @click="triggerFileInput"
          >
            <input
              ref="hdrFileInput"
              type="file"
              accept=".hdr,.jpg,.jpeg,.png,.hdr.jpg"
              class="hidden-file-input"
              @change="onFileSelect"
            />
            <div v-if="!hdrFileName" class="upload-placeholder">
              <span class="upload-icon">📁</span>
              <span class="upload-text">点击或拖拽上传 HDR 文件</span>
              <span class="upload-hint">支持 .hdr.jpg, .hdr, .jpg, .png</span>
            </div>
            <div v-else class="file-info">
              <span class="file-icon">🖼️</span>
              <span class="file-name">{{ hdrFileName }}</span>
              <button class="clear-file-btn" @click.stop="clearHDRFile">×</button>
            </div>
          </div>

          <div v-if="!isConfigHDR" class="hdr-button-group">
            <button class="debug-button" :disabled="!hdrFileUrl" @click="onLoadHDREnvironment">加载</button>
            <button class="debug-button secondary" :disabled="!isHDRLoaded" @click="onUnloadHDREnvironment">
              卸载
            </button>
          </div>
        </div>

        <!-- HDRI 参数控制 -->
        <div v-if="isHDRLoaded" class="hdri-params-control">
          <div class="slider-group">
            <label class="slider-label"> 环境光强度: {{ hdriParams.intensity.toFixed(2) }} </label>
            <input
              v-model.number="hdriParams.intensity"
              type="range"
              min="0"
              max="3"
              step="0.01"
              class="debug-slider"
              @input="onHDRIIntensityChange"
            />
          </div>

          <div class="slider-group">
            <label class="debug-checkbox">
              <input v-model="hdriParams.background" type="checkbox" @change="onHDRIBackgroundChange" />
              <span>显示HDRI背景</span>
            </label>
          </div>

          <div v-if="hdriParams.background" class="slider-group">
            <label class="slider-label"> 背景模糊度: {{ hdriParams.backgroundBlurriness.toFixed(2) }} </label>
            <input
              v-model.number="hdriParams.backgroundBlurriness"
              type="range"
              min="0"
              max="1"
              step="0.01"
              class="debug-slider"
              @input="onHDRIBlurrinessChange"
            />
          </div>

          <div v-if="hdriParams.background" class="slider-group">
            <label class="slider-label"> 背景强度: {{ hdriParams.backgroundIntensity.toFixed(2) }} </label>
            <input
              v-model.number="hdriParams.backgroundIntensity"
              type="range"
              min="0"
              max="3"
              step="0.01"
              class="debug-slider"
              @input="onHDRIBackgroundIntensityChange"
            />
          </div>

          <div class="slider-group">
            <label class="slider-label"> 曝光度: {{ hdriParams.exposure.toFixed(2) }} </label>
            <input
              v-model.number="hdriParams.exposure"
              type="range"
              min="0"
              max="3"
              step="0.01"
              class="debug-slider"
              @input="onHDRIExposureChange"
            />
          </div>
        </div>
      </div>

      <!-- 音频控制 -->
      <div class="debug-section">
        <h4>音频</h4>

        <div class="info-item audio-context-row">
          <span class="info-label">AudioContext:</span>
          <span class="info-value">{{ audioCtxState }}</span>
        </div>

        <div class="slider-group">
          <label class="slider-label">BGM 主音量: {{ bgmMasterVolume }}%</label>
          <input
            :value="bgmMasterVolume"
            type="range"
            min="0"
            max="100"
            step="1"
            class="debug-slider"
            @input="onAudioBgmMasterChange"
          />
        </div>

        <div class="slider-group">
          <label class="slider-label">SFX 主音量: {{ sfxMasterVolume }}%</label>
          <input
            :value="sfxMasterVolume"
            type="range"
            min="0"
            max="100"
            step="1"
            class="debug-slider"
            @input="onAudioSfxMasterChange"
          />
        </div>

        <div class="hdr-button-group audio-action-group">
          <button class="debug-button" @click="setMuted(!muted)">{{ muted ? '取消静音' : '静音' }}</button>
          <button class="debug-button secondary" @click="stopAllLocalAudioTracks">停止全部本地音频</button>
        </div>

        <div class="slider-group local-audio-group">
          <label class="slider-label">本地文件试听</label>
          <div class="select-group audio-select-group">
            <label class="input-label">目标:</label>
            <select v-model="localAudioTarget" class="debug-select">
              <option value="bgm">BGM</option>
              <option value="sfx">SFX</option>
            </select>
          </div>
          <div class="select-group audio-select-group">
            <label class="input-label">类型:</label>
            <select v-model="localAudioKind" class="debug-select">
              <option value="2d">2D</option>
              <option value="3d">3D</option>
            </select>
          </div>
          <div class="select-group audio-select-group">
            <label class="input-label">Zone:</label>
            <select v-model="localAudioZoneId" class="debug-select">
              <option value="">无</option>
              <option v-for="zone in zones" :key="zone.id" :value="zone.id">{{ zone.id }}</option>
            </select>
          </div>
          <input
            ref="localAudioFileInput"
            type="file"
            accept=".mp3,.wav,.aac,.m4a"
            style="display: none"
            @change="onAudioFileSelect"
          />
          <button class="debug-button local-audio-upload-btn" @click="triggerLocalAudioInput">选择并试听本地音频</button>
        </div>

        <div class="slider-group">
          <label class="slider-label">当前音轨</label>
          <div v-if="tracks.length === 0" class="info-value" style="padding: 4px 0">无</div>
          <div v-for="track in tracks" :key="track.id" class="stat-item" style="margin-bottom: 6px; display: block">
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px">
              <span class="stat-label">{{ track.id }} ({{ track.target }}/{{ track.kind }})</span>
              <span class="stat-value">{{ track.playing ? 'playing' : 'paused' }}</span>
            </div>
            <input
              :value="Math.round(track.volume * 100)"
              type="range"
              min="0"
              max="100"
              step="1"
              class="debug-slider"
              @input="onAudioTrackVolumeChange(track, $event)"
            />
            <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 6px">
              <button class="debug-button" @click="playAudioTrack(track)">播放</button>
              <button class="debug-button secondary" @click="stopAudioTrack(track)">停止</button>
            </div>
          </div>
        </div>

        <div class="slider-group audio-zone-visual-group">
          <label class="slider-label">AudioZone 可视化</label>
          <label class="debug-checkbox">
            <input v-model="audioZoneWireframeEnabled" type="checkbox" @change="onAudioZoneWireframeToggle" />
            <span>在场景中显示 AudioZone 线框模型</span>
          </label>

          <div class="audio-zone-summary-row">
            <span class="audio-zone-summary-pill">总数 {{ zoneDebugCards.length }}</span>
            <span class="audio-zone-summary-pill inside">命中 {{ insideZoneCount }}</span>
            <span class="audio-zone-summary-pill outside">外部 {{ zoneDebugCards.length - insideZoneCount }}</span>
          </div>

          <div v-if="playerInsideZones.length > 0" class="audio-zone-inside-list">
            <span class="audio-zone-inside-label">当前所在:</span>
            <span v-for="zoneId in playerInsideZones" :key="zoneId" class="audio-zone-inside-chip">{{ zoneId }}</span>
          </div>

          <div v-if="zoneDebugCards.length === 0" class="info-value" style="padding: 4px 0">无</div>
          <div v-else class="audio-zone-card-list">
            <div
              v-for="zone in zoneDebugCards"
              :key="zone.id"
              class="audio-zone-card"
              :class="{ inside: zone.inside }"
            >
              <div class="audio-zone-card-head">
                <span class="audio-zone-id">{{ zone.id }}</span>
                <span class="audio-zone-status" :class="zone.inside ? 'inside' : 'outside'">
                  {{ zone.inside ? 'IN' : 'OUT' }} · {{ zone.shape.toUpperCase() }}
                </span>
              </div>

              <div class="audio-zone-meta-row">
                <span class="audio-zone-meta-key">Center</span>
                <span class="audio-zone-meta-value">{{ formatVector3(zone.center) }}</span>
              </div>

              <div class="audio-zone-meta-row">
                <span class="audio-zone-meta-key">Shape</span>
                <span class="audio-zone-meta-value">{{ formatZoneShapeMetric(zone) }}</span>
              </div>

              <div class="audio-zone-meta-row">
                <span class="audio-zone-meta-key">BGM</span>
                <span class="audio-zone-meta-value">{{ zone.bgmTrackIds.length ? zone.bgmTrackIds.join(', ') : '-' }}</span>
              </div>

              <div class="audio-zone-meta-row">
                <span class="audio-zone-meta-key">SFX</span>
                <span class="audio-zone-meta-value">{{ zone.sfxTrackIds.length ? zone.sfxTrackIds.join(', ') : '-' }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ToneMapping 控制 -->
      <div class="debug-section">
        <h4>🎨 ToneMapping</h4>
        <div class="tonemapping-control">
          <div class="select-group">
            <label class="input-label">映射类型:</label>
            <select v-model="toneMappingType" class="debug-select" @change="onToneMappingTypeChange">
              <option v-for="type in toneMappingTypes" :key="type" :value="type">
                {{ type }}
              </option>
            </select>
          </div>

          <div v-if="toneMappingType !== 'None'" class="slider-group">
            <label class="slider-label"> 曝光度: {{ toneMappingExposure.toFixed(2) }} </label>
            <input
              v-model.number="toneMappingExposure"
              type="range"
              min="0"
              max="5"
              step="0.01"
              class="debug-slider"
              @input="onToneMappingExposureChange"
            />
          </div>
        </div>
      </div>

      <!-- 后处理 PostProcessing（pmndrs/postprocessing）：仅 renderer.postProcessing 配置存在时显示 -->
      <div v-if="postProcessingAvailable" class="debug-section">
        <h4>🎬 后处理 (PostProcessing)</h4>
        <div class="postprocessing-control">
          <!-- 抗锯齿 Antialiasing (SMAA) -->
          <label class="debug-checkbox">
            <input v-model="postProcessingParams.antialiasing.enabled" type="checkbox" @change="onPpAntialiasingToggle" />
            <span>抗锯齿 (SMAA)</span>
          </label>
          <div v-if="postProcessingParams.antialiasing.enabled" class="select-group pp-sub">
            <label class="input-label">质量预设:</label>
            <select v-model="postProcessingParams.antialiasing.preset" class="debug-select" @change="onPpAntialiasingPresetChange">
              <option v-for="preset in ppAntialiasingPresets" :key="preset" :value="preset">{{ preset }}</option>
            </select>
          </div>

          <!-- 泛光 Bloom -->
          <label class="debug-checkbox">
            <input v-model="postProcessingParams.bloom.enabled" type="checkbox" @change="onPpBloomToggle" />
            <span>泛光 (Bloom)</span>
          </label>
          <div v-if="postProcessingParams.bloom.enabled" class="pp-sub">
            <div class="slider-group">
              <label class="slider-label">强度: {{ postProcessingParams.bloom.intensity.toFixed(2) }}</label>
              <input
                v-model.number="postProcessingParams.bloom.intensity"
                type="range"
                min="0"
                max="5"
                step="0.01"
                class="debug-slider"
                @input="applyBloomIntensity"
              />
            </div>
            <div class="slider-group">
              <label class="slider-label">亮度阈值: {{ postProcessingParams.bloom.luminanceThreshold.toFixed(2) }}</label>
              <input
                v-model.number="postProcessingParams.bloom.luminanceThreshold"
                type="range"
                min="0"
                max="1"
                step="0.01"
                class="debug-slider"
                @input="applyBloomThreshold"
              />
            </div>
            <div class="slider-group">
              <label class="slider-label">模糊半径: {{ postProcessingParams.bloom.radius.toFixed(2) }}</label>
              <input
                v-model.number="postProcessingParams.bloom.radius"
                type="range"
                min="0"
                max="1"
                step="0.01"
                class="debug-slider"
                @input="applyBloomRadius"
              />
            </div>
          </div>

          <!-- 环境光遮蔽 SSAO -->
          <label class="debug-checkbox">
            <input v-model="postProcessingParams.ssao.enabled" type="checkbox" @change="onPpSsaoToggle" />
            <span>环境光遮蔽 (SSAO)</span>
          </label>
          <div v-if="postProcessingParams.ssao.enabled" class="pp-sub">
            <div class="slider-group">
              <label class="slider-label">强度: {{ postProcessingParams.ssao.intensity.toFixed(2) }}</label>
              <input
                v-model.number="postProcessingParams.ssao.intensity"
                type="range"
                min="0"
                max="5"
                step="0.01"
                class="debug-slider"
                @input="applySsaoIntensity"
              />
            </div>
            <div class="slider-group">
              <label class="slider-label">采样半径: {{ postProcessingParams.ssao.radius.toFixed(4) }}</label>
              <input
                v-model.number="postProcessingParams.ssao.radius"
                type="range"
                min="0.001"
                max="1"
                step="0.001"
                class="debug-slider"
                @input="applySsaoRadius"
              />
            </div>
          </div>

          <!-- pmndrs ToneMapping（独立于 Three.js 原生 toneMapping） -->
          <label class="debug-checkbox">
            <input v-model="postProcessingParams.pmndrsToneMapping.enabled" type="checkbox" @change="onPpToneMappingToggle" />
            <span>色调映射 (pmndrsToneMapping)</span>
          </label>
          <div v-if="postProcessingParams.pmndrsToneMapping.enabled" class="pp-sub">
            <div class="select-group">
              <label class="input-label">映射模式:</label>
              <select v-model="postProcessingParams.pmndrsToneMapping.mode" class="debug-select" @change="applyPpToneMappingMode">
                <option v-for="mode in ppToneMappingModes" :key="mode" :value="mode">{{ mode }}</option>
              </select>
            </div>
            <div class="slider-group">
              <label class="slider-label">曝光: {{ postProcessingParams.pmndrsToneMapping.exposure.toFixed(2) }}</label>
              <input
                v-model.number="postProcessingParams.pmndrsToneMapping.exposure"
                type="range"
                min="0"
                max="3"
                step="0.01"
                class="debug-slider"
                @input="applyPpToneMappingExposure"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Sky 天空控制 -->
      <div class="debug-section">
        <h4>🌤️ 天空</h4>
        <div class="sky-control">
          <!-- 启用/禁用天空 -->
          <label class="checkbox-container">
            <input v-model="skyEnabled" type="checkbox" @change="onSkyEnabledChange" />
            <span class="checkbox-label">启用天空</span>
          </label>

          <!-- 天空参数（仅当启用时显示） -->
          <div v-if="skyEnabled" class="sky-params">
            <!-- 天空预设选择 -->
            <div class="select-group">
              <label class="select-label">天空预设:</label>
              <select v-model="skyPreset" class="debug-select" @change="onSkyPresetChange">
                <option value="custom">自定义</option>
                <option value="noon">☀️ 正午 (清澈蓝天)</option>
                <option value="sunrise">🌅 日出</option>
                <option value="sunset">🌇 日落</option>
                <option value="golden">🌄 黄金时刻</option>
                <option value="overcast">☁️ 阴天</option>
                <option value="haze">🌫️ 雾霾天</option>
              </select>
            </div>
            <!-- 太阳高度角 -->
            <div class="slider-group">
              <label class="slider-label">太阳高度: {{ skyParams.elevation.toFixed(1) }}°</label>
              <input
                v-model.number="skyParams.elevation"
                type="range"
                min="0"
                max="90"
                step="0.5"
                class="debug-slider"
                @input="onSkyElevationChange"
              />
            </div>

            <!-- 太阳方位角 -->
            <div class="slider-group">
              <label class="slider-label">太阳方位: {{ skyParams.azimuth.toFixed(1) }}°</label>
              <input
                v-model.number="skyParams.azimuth"
                type="range"
                min="-180"
                max="180"
                step="1"
                class="debug-slider"
                @input="onSkyAzimuthChange"
              />
            </div>

            <!-- 浑浊度 -->
            <div class="slider-group">
              <label class="slider-label">浑浊度: {{ skyParams.turbidity.toFixed(1) }}</label>
              <input
                v-model.number="skyParams.turbidity"
                type="range"
                min="0"
                max="20"
                step="0.1"
                class="debug-slider"
                @input="onSkyTurbidityChange"
              />
            </div>

            <!-- 瑞利散射 -->
            <div class="slider-group">
              <label class="slider-label">瑞利散射: {{ skyParams.rayleigh.toFixed(2) }}</label>
              <input
                v-model.number="skyParams.rayleigh"
                type="range"
                min="0"
                max="4"
                step="0.01"
                class="debug-slider"
                @input="onSkyRayleighChange"
              />
            </div>

            <!-- 米氏散射系数 -->
            <div class="slider-group">
              <label class="slider-label">米氏系数: {{ skyParams.mieCoefficient.toFixed(4) }}</label>
              <input
                v-model.number="skyParams.mieCoefficient"
                type="range"
                min="0"
                max="0.1"
                step="0.0001"
                class="debug-slider"
                @input="onSkyMieCoefficientChange"
              />
            </div>

            <!-- 米氏方向性 -->
            <div class="slider-group">
              <label class="slider-label">米氏方向: {{ skyParams.mieDirectionalG.toFixed(2) }}</label>
              <input
                v-model.number="skyParams.mieDirectionalG"
                type="range"
                min="0"
                max="1"
                step="0.01"
                class="debug-slider"
                @input="onSkyMieDirectionalGChange"
              />
            </div>

            <!-- 太阳显隐（v1.1.0：视觉圆盘 / 平行光独立可控） -->
            <label class="checkbox-container">
              <input v-model="skyParams.showSunDisc" type="checkbox" @change="onSkyShowSunDiscChange" />
              <span class="checkbox-label">显示太阳圆盘</span>
            </label>
            <label class="checkbox-container">
              <input v-model="skyParams.sunLightVisible" type="checkbox" @change="onSkySunLightVisibleChange" />
              <span class="checkbox-label">启用太阳平行光</span>
            </label>
          </div>
        </div>
      </div>

      <!-- 🕑 时间系统(TOD) -->
      <div v-if="todEnabled" class="debug-section">
        <h4>🕑 时间系统 (TOD)</h4>
        <div class="tod-control">
          <!-- 手动调时间 -->
          <div class="slider-group">
            <label class="slider-label">时间: {{ todState.hour.toFixed(2) }} 时（{{ todState.phase }}）</label>
            <input
              v-model.number="todState.hour"
              type="range"
              min="0"
              max="24"
              step="0.1"
              class="debug-slider"
              @input="onTodTimeChange"
            />
          </div>

          <!-- 手动调速度 -->
          <div class="slider-group">
            <label class="slider-label">流速: ×{{ todState.speed }}（86400/N 秒走完一天）</label>
            <input
              v-model.number="todState.speed"
              type="range"
              min="0"
              max="3600"
              step="10"
              class="debug-slider"
              @input="onTodSpeedChange"
            />
          </div>

          <!-- 播放 / 暂停 -->
          <div class="tod-playback-buttons">
            <button class="debug-btn" :class="{ active: todState.playback === 'playing' }" @click="onTodPlay">
              ▶ 播放
            </button>
            <button class="debug-btn" :class="{ active: todState.playback === 'paused' }" @click="onTodPause">
              ⏸ 暂停
            </button>
          </div>

          <!-- 当前阶段大气参数（只读，订阅 onTimeChanged 实时刷新） -->
          <div v-if="todSnapshot" class="tod-snapshot">
            <div class="tod-snapshot-title">当前阶段大气参数</div>
            <div class="tod-snapshot-row"><span>turbidity</span><span>{{ todSnapshot.sky.turbidity.toFixed(2) }}</span></div>
            <div class="tod-snapshot-row"><span>rayleigh</span><span>{{ todSnapshot.sky.rayleigh.toFixed(2) }}</span></div>
            <div class="tod-snapshot-row">
              <span>mieCoefficient</span><span>{{ (todSnapshot.sky.mieCoefficient ?? 0).toFixed(4) }}</span>
            </div>
            <div class="tod-snapshot-row">
              <span>mieDirectionalG</span><span>{{ (todSnapshot.sky.mieDirectionalG ?? 0).toFixed(2) }}</span>
            </div>
            <div class="tod-snapshot-row"><span>elevation</span><span>{{ todSnapshot.sky.elevation.toFixed(1) }}°</span></div>
            <div class="tod-snapshot-row"><span>azimuth</span><span>{{ todSnapshot.sky.azimuth.toFixed(1) }}°</span></div>
            <div class="tod-snapshot-row">
              <span>sun</span><span>{{ todSnapshot.sun.color }} / {{ todSnapshot.sun.intensity.toFixed(2) }}</span>
            </div>
            <div class="tod-snapshot-row">
              <span>ambient</span><span>{{ todSnapshot.ambient.color }} / {{ todSnapshot.ambient.intensity.toFixed(2) }}</span>
            </div>
            <div class="tod-snapshot-row">
              <span>ibl (hdri)</span>
              <span>{{ todIblIntensity === null ? '未开启' : todIblIntensity.toFixed(2) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- ☁️ Sky 云参数（vendored Sky 原生 fbm 云，实时生效） -->
      <div v-if="skyEnabled" class="debug-section">
        <h4>☁️ 云参数</h4>
        <div class="sky-cloud-control">
          <p class="cloud-placeholder-hint">程序化 fbm 云，实时生效；云覆盖 cloudCoverage 设为 0 即关闭云层。</p>
          <div class="slider-group">
            <label class="slider-label">云尺度 cloudScale: {{ skyParams.cloudScale.toFixed(4) }}</label>
            <input
              v-model.number="skyParams.cloudScale"
              type="range"
              min="0"
              max="0.01"
              step="0.0001"
              class="debug-slider"
              @input="onSkyCloudScaleChange"
            />
          </div>
          <div class="slider-group">
            <label class="slider-label">云速度 cloudSpeed: {{ skyParams.cloudSpeed.toFixed(4) }}</label>
            <input
              v-model.number="skyParams.cloudSpeed"
              type="range"
              min="0"
              max="0.01"
              step="0.0001"
              class="debug-slider"
              @input="onSkyCloudSpeedChange"
            />
          </div>
          <div class="slider-group">
            <label class="slider-label">云覆盖 cloudCoverage: {{ skyParams.cloudCoverage.toFixed(2) }}</label>
            <input
              v-model.number="skyParams.cloudCoverage"
              type="range"
              min="0"
              max="1"
              step="0.01"
              class="debug-slider"
              @input="onSkyCloudCoverageChange"
            />
          </div>
          <div class="slider-group">
            <label class="slider-label">云浓度 cloudDensity: {{ skyParams.cloudDensity.toFixed(2) }}</label>
            <input
              v-model.number="skyParams.cloudDensity"
              type="range"
              min="0"
              max="1"
              step="0.01"
              class="debug-slider"
              @input="onSkyCloudDensityChange"
            />
          </div>
          <div class="slider-group">
            <label class="slider-label">云高度 cloudElevation: {{ skyParams.cloudElevation.toFixed(2) }}</label>
            <input
              v-model.number="skyParams.cloudElevation"
              type="range"
              min="0"
              max="1"
              step="0.01"
              class="debug-slider"
              @input="onSkyCloudElevationChange"
            />
          </div>
        </div>
      </div>

      <!-- 💡 lightMesh（Phase1）：含光源信息的 GLB 组管理 -->
      <div v-if="meshRegistered" class="debug-section">
        <h4>💡 lightMesh 组管理</h4>
        <div class="lightmesh-control">
          <div class="info-item">
            <span class="info-label">已加载组:</span>
            <span class="info-value">{{ meshGroups.length }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">光源总数:</span>
            <span class="info-value">{{ totalLights }}</span>
          </div>
          <label class="debug-checkbox lightmesh-marker-toggle">
            <input
              type="checkbox"
              :checked="showLightMarkers"
              @change="setLightMarkersEnabled(($event.target as HTMLInputElement).checked)"
            />
            <span>查看灯光位置（{{ markerCount }}）</span>
          </label>
          <div v-if="meshGroups.length === 0" class="info-item empty-hint">暂无 lightMesh 组</div>
          <div v-for="g in meshGroups" :key="g.name" class="lightmesh-group-row">
            <div class="lightmesh-group-info">
              <span class="lightmesh-group-name" :title="g.url">{{ g.name }}</span>
              <span class="lightmesh-group-count">{{ g.lightsCount }} 盏</span>
            </div>
            <div class="lightmesh-group-actions">
              <label class="debug-checkbox">
                <input
                  type="checkbox"
                  :checked="g.visible"
                  @change="setGroupVisible(g.name, ($event.target as HTMLInputElement).checked)"
                />
                <span>显隐</span>
              </label>
              <button class="debug-btn small" @click="removeGroup(g.name)">移除</button>
            </div>
          </div>
        </div>
      </div>

      <!-- 🔦 LightCulling（Phase2）：以角色为中心的光源槽位裁剪 -->
      <div v-if="cullingRegistered" class="debug-section">
        <h4>🔦 光源槽位裁剪</h4>
        <div class="lightculling-control">
          <div class="checkbox-group">
            <label class="debug-checkbox">
              <input
                type="checkbox"
                :checked="cullingParams.enabled"
                @change="setCullingEnabled(($event.target as HTMLInputElement).checked)"
              />
              <span>启用裁剪</span>
            </label>
          </div>
          <div class="info-item">
            <span class="info-label">候选光源:</span>
            <span class="info-value">{{ cullingParams.candidateCount }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">实际启用:</span>
            <span class="info-value">{{ cullingParams.activeCount }} / {{ cullingParams.maxActiveLights }}</span>
          </div>
          <div v-if="cullingParams.maxDistance > 0" class="info-item">
            <span class="info-label">距离上限:</span>
            <span class="info-value">{{ cullingParams.maxDistance }}m</span>
          </div>
          <div class="slider-group">
            <label class="slider-label">槽位数: {{ cullingParams.maxActiveLights }}</label>
            <input
              :value="cullingParams.maxActiveLights"
              type="range"
              min="1"
              max="64"
              step="1"
              class="debug-slider"
              @input="setMaxActiveLights(Number(($event.target as HTMLInputElement).value))"
            />
          </div>
        </div>
      </div>

      <!-- 🕐 LightSchedule（Phase3）：TOD 联动定时开关灯 -->
      <div v-if="scheduleRegistered" class="debug-section">
        <h4>🕐 TOD 定时开关灯</h4>
        <div class="lightschedule-control">
          <div class="info-item">
            <span class="info-label">调度条数:</span>
            <span class="info-value">{{ scheduleCount }}</span>
          </div>
          <div class="info-item">
            <span class="info-label">调度灯光:</span>
            <span class="info-value">{{ scheduledLightCount }} 盏</span>
          </div>
          <div class="info-item">
            <span class="info-label">当前亮:</span>
            <span class="info-value">{{ activeOnCount }} 盏</span>
          </div>
          <div v-if="scheduleSummaries.length > 0" class="schedule-card-list">
            <div v-for="s in scheduleSummaries" :key="s.name" class="schedule-card">
              <div class="schedule-card-header">
                <span class="schedule-card-name">{{ s.name }}</span>
                <span class="schedule-card-time">{{ s.onHour.toFixed(1) }}h → {{ s.offHour.toFixed(1) }}h</span>
              </div>
              <div class="schedule-card-detail">
                淡入淡出 {{ s.transitionDuration }}s · 目标: {{ s.targets }}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 性能统计 -->
      <div class="debug-section">
        <h4>📊 性能统计</h4>
        <div class="stats-grid">
          <div class="stat-item">
            <span class="stat-label">FPS:</span>
            <span class="stat-value" :class="getFpsClass(performanceStats.fps)">
              {{ performanceStats.fps }}
            </span>
          </div>

          <div class="stat-item">
            <span class="stat-label">帧时间:</span>
            <span class="stat-value">{{ performanceStats.frameTime.toFixed(2) }}ms</span>
          </div>

          <div class="stat-item">
            <span class="stat-label">内存:</span>
            <span class="stat-value">{{ performanceStats.memoryUsage.toFixed(1) }}MB</span>
          </div>
        </div>
      </div>

      <!-- 物理信息 -->
      <div class="debug-section">
        <h4>🌍 物理世界</h4>
        <div class="physics-info">
          <div class="info-item">
            <span class="info-label">刚体数量:</span>
            <span class="info-value">{{ physicsInfo.rigidBodyCount || 0 }}</span>
          </div>

          <div class="info-item">
            <span class="info-label">角色位置:</span>
            <span class="info-value">
              {{ formatVector3(physicsInfo.characterPosition) }}
            </span>
          </div>

          <div class="info-item">
            <span class="info-label">角色朝向:</span>
            <span class="info-value">
              {{ formatRotation(physicsInfo.characterRotation) }}
            </span>
          </div>

          <div class="info-item">
            <span class="info-label">在地面上:</span>
            <span class="info-value" :class="physicsInfo.isCharacterGrounded ? 'grounded' : 'airborne'">
              {{ physicsInfo.isCharacterGrounded ? '是' : '否' }}
            </span>
          </div>

          <div class="info-item">
            <span class="info-label">垂直速度:</span>
            <span class="info-value" :class="getVelocityClass(physicsInfo.characterVerticalVelocity)">
              {{ physicsInfo.characterVerticalVelocity?.toFixed(2) || '0.00' }} m/s
            </span>
          </div>

          <div class="info-item">
            <span class="info-label">重力:</span>
            <span class="info-value">
              {{ formatVector3(physicsInfo.worldGravity) }}
            </span>
          </div>

          <!-- 复制角色Transform按钮：复制渲染坐标（rebase 后的物理世界坐标） -->
          <button class="debug-btn copy-transform-btn" @click="copyCharacterTransform">📋 复制角色 Transform</button>

          <!-- 复制角色 (偏移前) Transform：复制原始世界坐标（= 渲染坐标 + worldOffset） -->
          <button class="debug-btn copy-transform-btn" @click="copyCharacterRawTransform">📋 复制角色（偏移前）Transform</button>
        </div>
      </div>

      <!-- 🔥 新增：悬崖检测控制 -->
      <div class="debug-section">
        <h4>🚫 悬崖检测</h4>
        <div class="cliff-detection-controls">
          <label class="debug-checkbox">
            <input v-model="cliffDetectionConfig.enabled" type="checkbox" @change="onCliffDetectionChange" />
            <span>启用悬崖检测</span>
          </label>

          <div v-if="cliffDetectionConfig.enabled" class="cliff-detection-options">
            <div class="control-group">
              <label class="control-label">行为模式:</label>
              <select v-model="cliffDetectionConfig.behaviorMode" class="debug-select" @change="onCliffDetectionChange">
                <option value="block">阻止 (Block)</option>
                <option value="slide">滑动 (Slide)</option>
                <option value="slow">减速 (Slow)</option>
              </select>
            </div>

            <div class="control-group">
              <label class="control-label">检测距离:</label>
              <input
                v-model.number="cliffDetectionConfig.checkDistance"
                type="range"
                min="0.1"
                max="2.0"
                step="0.05"
                class="debug-slider"
                @input="onCliffDetectionConfigChange"
              />
              <span class="control-value">{{ cliffDetectionConfig.checkDistance.toFixed(2) }}m</span>
            </div>

            <div class="control-group">
              <label class="control-label">最大掉落高度:</label>
              <input
                v-model.number="cliffDetectionConfig.maxFallDistance"
                type="range"
                min="0.5"
                max="10.0"
                step="0.5"
                class="debug-slider"
                @input="onCliffDetectionConfigChange"
              />
              <span class="control-value">{{ cliffDetectionConfig.maxFallDistance.toFixed(1) }}m</span>
            </div>

            <div class="control-group">
              <label class="control-label">安全边距:</label>
              <input
                v-model.number="cliffDetectionConfig.safetyMargin"
                type="range"
                min="0.05"
                max="0.5"
                step="0.05"
                class="debug-slider"
                @input="onCliffDetectionConfigChange"
              />
              <span class="control-value">{{ cliffDetectionConfig.safetyMargin.toFixed(2) }}m</span>
            </div>
          </div>

          <div class="cliff-detection-status">
            <div class="info-item">
              <span class="info-label">当前状态:</span>
              <span class="info-value" :class="cliffDetectionConfig.enabled ? 'enabled' : 'disabled'">
                {{ cliffDetectionConfig.enabled ? '启用' : '禁用' }}
              </span>
            </div>
            <div class="info-item">
              <span class="info-label">行为模式:</span>
              <span class="info-value mode-indicator" :class="`mode-${cliffDetectionConfig.behaviorMode}`">
                {{ getModeDisplayName(cliffDetectionConfig.behaviorMode) }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- NPC管理 -->
      <div class="debug-section">
        <h4>🤖 NPC管理</h4>

        <div class="npc-info">
          <div class="info-item">
            <span class="info-label">NPC数量:</span>
            <span class="info-value">{{ npcCount }}</span>
          </div>
        </div>

        <div class="npc-controls">
          <div class="control-group">
            <label>创建位置:</label>
            <div class="position-inputs">
              <input
                v-model.number="npcCreatePosition.x"
                type="number"
                placeholder="X"
                step="0.1"
                class="position-input"
              />
              <input
                v-model.number="npcCreatePosition.y"
                type="number"
                placeholder="Y"
                step="0.1"
                class="position-input"
              />
              <input
                v-model.number="npcCreatePosition.z"
                type="number"
                placeholder="Z"
                step="0.1"
                class="position-input"
              />
              <button class="position-btn" title="设置为玩家位置" @click="setNPCPositionToPlayer">📍玩家位置</button>
            </div>
          </div>

          <div class="control-group">
            <label>指定模型ID (可选):</label>
            <select v-model="selectedNPCModelId" class="model-select">
              <option value="">随机选择</option>
              <option v-for="model in availableModels" :key="model.id" :value="model.id">
                {{ model.name }} ({{ model.id }})
              </option>
            </select>
          </div>

          <div class="npc-buttons">
            <button class="debug-btn" @click="createSingleNPC">➕ 创建单个NPC</button>

            <button class="debug-btn" @click="createRandomNPCs">🎲 随机创建5个NPC</button>

            <div class="button-row">
              <button class="debug-btn primary" @click="setAllNPCsWander">🚶 全部漫游</button>
              <button class="debug-btn warning" @click="setAllNPCsIdle">🧍 全部静止</button>
            </div>

            <button class="debug-btn danger" @click="clearAllNPCs">🗑️ 清除所有NPC</button>
          </div>

          <div v-if="npcList.length > 0" class="npc-list">
            <h5>NPC列表:</h5>
            <div v-for="npc in npcList" :key="npc.id" class="npc-item">
              <div class="npc-item-info">
                <span class="npc-name">{{ npc.modelConfig.name }}</span>
                <span class="npc-id">({{ npc.id }})</span>
              </div>
              <div class="npc-item-controls">
                <button class="small-btn primary" title="漫游模式" @click="setNPCWander(npc.id)">🚶 漫游</button>
                <button class="small-btn warning" title="静止模式" @click="setNPCIdle(npc.id)">🧍 静止</button>
                <button class="small-btn success" title="寻路到玩家" @click="setNPCPathfindToPlayer(npc.id)">
                  🎯 寻路
                </button>
                <button class="small-btn" title="切换动画" @click="toggleNPCAnimation(npc.id)">🎭</button>
                <button class="small-btn danger" title="删除" @click="removeNPC(npc.id)">❌</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 控制按钮 -->
      <div class="debug-section">
        <h4>🎮 控制</h4>

        <!-- 摄像机灵敏度信息 -->
        <div class="camera-sensitivity-info">
          <div class="info-label">摄像机灵敏度</div>
          <div class="info-value">{{ cameraSensitivity.toFixed(6) }} 弧度/像素</div>
          <div class="info-value-alt">{{ (cameraSensitivity * deviceDPI).toFixed(4) }} 弧度/英寸</div>
        </div>

        <div class="control-buttons">
          <button class="debug-btn" @click="logDebugInfo">📝 打印调试信息</button>

          <button class="debug-btn" @click="resetPhysics">🔄 重置物理世界</button>

          <button class="debug-btn" @click="goToDebugSceneViewer">🔍 高斯场景调试页面</button>
        </div>
      </div>

      <!-- 扩展插槽：供子组件注入额外面板内容 -->
      <slot name="extra-sections" />
    </div>
  </div>

  <!-- Debug toggle button -->
  <button v-if="!showDebugPanel" class="debug-toggle-btn" title="打开Debug面板" @click="togglePanel">🔧</button>
</template>

<script setup lang="ts">
/**
 * @changelog
 *   v1.1.0 - D2 (light-ecs 模块化 Phase 10): 26 处 sceneManager.setSkyXxx/setCloudXxx 调用迁移到
 *            SkyModule/CloudModule 静态 API；配套 WebEngine.ctx getter；try/catch 探测 enabled
 *            状态（Breaking 后无 getter）。
 *            REQ: 20260427-light-ecs-module
 *            TECH: 04_design_tech-design.md §3.3 / task-breakdown.md D2
 *   v1.2.0 - D6 (DEC-20260427-001 范围扩展): 12 处 HDRI API 调用迁移到 HdriModule 静态 API；
 *            initHDRIFromConfig/onLoadHDREnvironment/onUnloadHDREnvironment/4 onHDRIXxxChange 全部改造；
 *            未 register 时 try/catch 容错隐藏 HDR 面板（RISK-DA009/DA011 缓解）。
 *            REQ: 20260427-light-ecs-module
 *            TECH: 04_design_tech-design.md §8 §10 / task-breakdown.md D6
 *   v1.3.0 - viewer-sdk-light-static-to-instance：HDRI / Sky / Cloud 三块 37 处 XxxModule.foo(ctx, ...)
 *            静态 API 调用全部迁移到本地 composable（useHdriParams / useSkyParams / useCloudParams），
 *            内部走 hdriModule / skyModule / cloudModule 单例实例方法；DebugPanel 不再直接 import
 *            viewer-sdk 的 HdriModule / SkyModule / CloudModule 类。
 *            REQ: viewer-sdk-light-static-to-instance
 *   v1.4.0 - Phase6：新增音频调试分区（主音量、静音、本地文件试听、track 列表与 AudioZone 只读状态）；
 *            接入 useAudioParams 与 audioModule 本地试听 API。
 *            REQ: 20260527-audio-ecs-module
 *            TECH: audio/plan/phase-6-panels-and-docs
 *   v1.4.1 - 音频面板排版优化：调整静音按钮组与本地试听区间距，统一选择项与上传按钮的垂直节奏。
 *            REQ: 20260527-audio-ecs-module
 *            TECH: audio/plan/phase-6-panels-and-docs
 *   v1.4.2 - 音频面板增强：新增 AudioZone 可视化卡片（inside 状态、形状尺寸、中心点、绑定轨道统计）。
 *            REQ: 20260527-audio-ecs-module
 *            TECH: audio/plan/phase-6-panels-and-docs
 *   v1.4.3 - 音频面板增强：新增 AudioZone 线框开关，按 zone 位置在场景中创建/刷新 sphere|box 线框模型。
 *            REQ: 20260527-audio-ecs-module
 *            TECH: audio/plan/phase-6-panels-and-docs
 *   v1.5.0 - TOD Phase1 修复：移除 Sprite 云分区（useCloudParams 已删除）；新增「时间系统(TOD)」分区
 *            （时间/流速滑块、播放暂停、当前阶段大气参数只读卡片，接入 useTodParams）；天空分区新增
 *            太阳圆盘/平行光显隐开关 + Sky 云五参数占位滑块；手动调天空/太阳/云前 lockManualOverride 互锁。
 *            REQ: 20260611-tod-system-phase1-fix TECH: tod-phase-1-fix.md §8
 *   v1.5.1 - TOD 大气参数卡片新增「ibl (hdri)」行：展示当前 TOD HDRI 的 IBL 亮度
 *            （scene.environmentIntensity），与 snapshot 同频刷新；未开启 HDRI 时显示「未开启」。
 *            REQ: 20260612-debugpanel-tod-ibl-intensity
 *   v1.6.0 - lightMesh 三阶段调试面板：新增「lightMesh 组管理」(Phase1) 组列表显隐/移除、「光源槽位裁剪」(Phase2) 裁剪开关/槽位数滑块/实时统计、「TOD 定时开关灯」(Phase3) 调度条目/当前亮灭状态。引入 useLightCullingParams / useLightMeshParams / useLightScheduleParams 三个 composable。onMounted 初始刷新 + updateStats 每 1s 轮询。
 *            REQ: 20260615-light-mesh-glb-phase1 + perf-phase2 + tod-phase3
 *   v1.6.1 - lightMesh 调试增强：新增「查看灯光位置」开关；开启后为每盏 lightMesh 灯光绘制颜色跟随的小球，PointLight 按 distance 显示影响范围半径。接入 composable 的 marker 同步与卸载清理。
 *            REQ: 20260615-lightmesh-debug-visual-marker
 *   v1.6.2 - 新增「📤 分享」分区：参考 3d-gaussian-splatting-viewer/metaverse/debug-panel.ts 移植
 *            「允许二次分享」开关；URL hash 含 openid 时显示，切换时通过
 *            window.wx.miniProgram.postMessage 透传 { action: 'subRoot', isSubRoot, seq } 给宿主小程序，
 *            未注入 wx 时容错跳过。后续接入 OpenID 白名单 API 时仅需在 onMounted 内补 getOpenidConfig 校验。
 *            REQ: 用户请求-允许二次分享 TECH: 对齐 metaverse/debug-panel.ts §init OpenID 分支
 *   v1.6.3 - 移动端适配：@media (max-width: 768px) 内 .debug-panel / .debug-toggle-btn 顶部改用
 *            env(safe-area-inset-top) 安全区计算，避免 iOS 刘海 / 状态栏遮挡；同步放大
 *            .close-btn 触控热区到 32×32，加大 .debug-header padding。
 *            REQ: 用户请求-移动端 Debug 按钮太靠上
 *   v1.6.4 - 二次分享白名单补全：新建 src/api/index.ts 移植 getOpenidConfig；DebugPanel onMounted 内
 *            改为「getParamFromHash('openid') + 远端 openidList + openidList.includes(openid)」
 *            三重校验，与 metaverse/debug-panel.ts 严格对齐；抽出 initSecondShareGate async 函数。
 *            修复上一版仅按 hash 含 openid 简化判断、漏掉白名单包含校验的问题。
 *            REQ: 用户请求-允许二次分享 TECH: 对齐 metaverse/debug-panel.ts §init OpenID 白名单分支
 *   v1.6.5 - 白名单命中后自动展开 Debug Panel：initSecondShareGate 内三重校验通过时
 *            额外置 showDebugPanel.value = true，免去授权用户再手动点击 🔧 toggle 按钮。
 *            REQ: 用户请求-Openid 在白名单内则展示面板
 *   v1.6.6 - 修复外层 v-if="showDebugViewer" 屏蔽 DebugPanel 渲染的问题：白名单校验逻辑下沉到
 *            util.ts 的 checkOpenidWhitelist（模块级 Promise 缓存），SceneViewer/DebugSceneViewer
 *            外层 onMounted 内调用，命中白名单时同步置 showDebugViewer=true 放行渲染；
 *            DebugPanel 内 initSecondShareGate 改为复用同一缓存结果，避免重复 fetch。
 *            REQ: 用户请求-外层是否隐藏排查 / Openid 在白名单内则展示面板
 *   v1.6.7 - 新增「后处理 (PostProcessing)」分区：Antialiasing(SMAA)/Bloom/SSAO/pmndrsToneMapping
 *            四效果开关与参数滑块，接入 usePostProcessingParams composable；仅 renderer.postProcessing
 *            配置存在（postProcessingAvailable=true）时显示。
 *            REQ: 20260617-postprocessing TECH: postprocessing-pmndrs-integration
 * /@changelog
 *
 * @author fancylin, vincentzsun
 */
import * as THREE from 'three';
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue';
import type { DebugConfig, PerformanceStats, NPCInstance } from '@tencent/viewer-sdk';
import { LocalModelConfig, CLIFF_DETECTION_CONFIG } from '@tencent/viewer-sdk';
import { useHdriParams } from '../composables/useHdriParams';
import { useSkyParams } from '../composables/useSkyParams';
import { useTodParams } from '../composables/useTodParams';
import { useAudioParams } from '../composables/useAudioParams';

import { useLightCullingParams } from '../composables/useLightCullingParams';
import { useLightMeshParams } from '../composables/useLightMeshParams';
import { useLightScheduleParams } from '../composables/useLightScheduleParams';
import { usePostProcessingParams } from '../composables/usePostProcessingParams';
import { useEngineContextGetter } from '../composables/useEngineContext';
import { checkOpenidWhitelist } from '../utils/util';

interface PhysicsInfo {
  rigidBodyCount: number;
  characterPosition: { x: number; y: number; z: number } | null;
  characterRotation: { x: number; y: number; z: number } | null;
  isCharacterGrounded: boolean;
  characterVerticalVelocity: number;
  worldGravity: { x: number; y: number; z: number } | null;
}

// Props
interface Props {
  debugManager?: any;
  npcManager?: any;
  physicsWorldManager?: any;
  characterManager?: any;
  sceneManager?: any;
  cameraSensitivity?: number;
  initialConfig?: Partial<DebugConfig>;
}

const props = withDefaults(defineProps<Props>(), {
  debugManager: undefined,
  npcManager: undefined,
  physicsWorldManager: undefined,
  characterManager: undefined,
  sceneManager: undefined,
  cameraSensitivity: 0.003,
  initialConfig: undefined,
});

// Emits
const emit = defineEmits<{
  configChange: [config: DebugConfig];

  logDebugInfo: [];
  logRebaseInfo: [];
  resetPhysics: [];
  createNPC: [config: any];
  removeNPC: [npcId: string];
  clearAllNPCs: [];
}>();

// State
const showDebugPanel = ref(false);

// 二次分享：与 metaverse debug-panel 对齐——仅 OpenID 验证通过时显示开关，
// 切换时通过 wx.miniProgram.postMessage 透传 subRoot 状态给宿主小程序。
const enableSecondShare = ref(false);
const enableSecondShareVisible = ref(false);
let secondShareSeq = 0;

const onEnableSecondShareChange = () => {
  secondShareSeq += 1;
  console.log('[DebugPanel] enableSecondShare changed:', enableSecondShare.value);
  // 容错：未运行在小程序 webview / jweixin 未注入时直接跳过，避免 ReferenceError
  if (typeof window === 'undefined' || !window.wx?.miniProgram) {
    console.warn('[DebugPanel] wx.miniProgram 未注入，跳过 subRoot 消息发送');
    return;
  }
  window.wx.miniProgram.postMessage({
    data: {
      action: 'subRoot',
      isSubRoot: enableSecondShare.value,
      seq: secondShareSeq,
    },
  });
};

/**
 * 初始化「允许二次分享」开关的可见性。
 * 复用 checkOpenidWhitelist（util.ts，模块级 Promise 缓存），与外层 SceneViewer/DebugSceneViewer
 * 的白名单校验共享同一次 /mini_app/get_openid_config 请求结果，避免重复 fetch。
 *
 * 校验通过时：
 *   1. 显示「📤 分享」分区（enableSecondShareVisible = true）
 *   2. 自动展开 Debug Panel（showDebugPanel = true），免去授权用户再点 🔧
 */
const initSecondShareGate = async () => {
  try {
    const hit = await checkOpenidWhitelist();
    if (hit) {
      enableSecondShareVisible.value = true;
      console.log('[DebugPanel] OpenID 验证通过，启用二次分享选项并自动打开面板');
    }
  } catch (error) {
    console.error('[DebugPanel] 二次分享 OpenID 校验失败:', error);
  }
};

// 设备DPI计算
const deviceDPI = window.devicePixelRatio * 96; // 假设标准DPI为96

// 摄像机灵敏度计算属性
const cameraSensitivity = computed(() => props.cameraSensitivity || 0.003);

const debugConfig = reactive<DebugConfig>({
  showColliders: false,
  showColliderSolid: false,
  showCharacterController: false,
  showPerformanceStats: true,
  showPhysicsInfo: true,
  wireframeMode: false,
  showTerrain: false,
  showCliffDetection: false, // 🔥 新增：悬崖检测可视化
  showGaussianBounds: false, // 显示高斯泼溅地块边界
});

// 监听外部传入的初始配置，数据到来时合并到 debugConfig 并通知外部应用
watch(
  () => props.initialConfig,
  (newConfig) => {
    if (newConfig) {
      Object.assign(debugConfig, newConfig);
      // 通知外部应用配置变更，确保 viewerSDK 能实际执行可视化切换
      emit('configChange', { ...debugConfig });
    }
  },
  { immediate: true },
);

// 🔥 新增：悬崖检测配置
const cliffDetectionConfig = reactive({
  enabled: CLIFF_DETECTION_CONFIG.ENABLED,
  behaviorMode: CLIFF_DETECTION_CONFIG.DEFAULT_BEHAVIOR_MODE as 'block' | 'slide' | 'slow',
  checkDistance: CLIFF_DETECTION_CONFIG.CHECK_DISTANCE,
  maxFallDistance: CLIFF_DETECTION_CONFIG.MAX_FALL_DISTANCE,
  safetyMargin: CLIFF_DETECTION_CONFIG.SAFETY_MARGIN,
});

const performanceStats = reactive<PerformanceStats>({
  fps: 0,
  frameTime: 0,
  physicsTime: 0,
  renderTime: 0,
  memoryUsage: 0,
});

const physicsInfo = reactive<PhysicsInfo>({
  rigidBodyCount: 0,
  characterPosition: null,
  characterRotation: null,
  isCharacterGrounded: false,
  characterVerticalVelocity: 0,
  worldGravity: null,
});

// NPC相关状态
const npcCreatePosition = reactive({
  x: 0,
  y: 1, // 修改为地面附近高度,物理引擎会让NPC自然下落到地面
  z: 5,
});

const selectedNPCModelId = ref('');
const npcList = ref<NPCInstance[]>([]);
const npcCount = computed(() => npcList.value.length);

// DebugHDR 状态
const showDebugHDRMesh = ref(false);
const showDebugSpheres = ref(false);
const hdrFileInput = ref<HTMLInputElement | null>(null);
const isDragOver = ref(false);

// HDRI / Sky / Cloud 由 composable 管理（v1.3.0：迁移到 hdriModule/skyModule/cloudModule 实例 API）
// 写法 A（v1.4.0）：ctx 来源从 props.sceneManager?.ctx 切到 inject 的 EngineContext Ref，
// 对齐 thirdroom 的 useMainThreadContext 范式；props.sceneManager 仍保留供 ToneMapping
// 等命令式 SDK API 使用（show/hideDebugTorusMesh、setToneMappingType 等）。
const getCtx = useEngineContextGetter();
const {
  hdriParams,
  isHDRLoaded,
  isConfigHDR,
  hdrFileName,
  hdrFileUrl,
  refreshFromConfig: refreshHdriFromConfig,
  loadDebugHDR,
  removeDebugHDR,
  applyIntensity: applyHdriIntensity,
  applyBackground: applyHdriBackground,
  applyBlurriness: applyHdriBlurriness,
  applyBackgroundIntensity: applyHdriBackgroundIntensity,
} = useHdriParams(getCtx);

// ToneMapping 状态
const toneMappingTypes = ['None', 'Linear', 'Reinhard', 'Cineon', 'ACESFilmic', 'AgX', 'Neutral'];
const toneMappingType = ref('None');
const toneMappingExposure = ref(1.0);

// Sky 天空状态
const skyPreset = ref('custom');
const {
  skyParams,
  skyEnabled,
  refreshFromConfig: refreshSkyFromConfig,
  applyAll: applySkyAll,
  applyElevation: applySkyElevation,
  applyAzimuth: applySkyAzimuth,
  applyTurbidity: applySkyTurbidity,
  applyRayleigh: applySkyRayleigh,
  applyMieCoefficient: applySkyMieCoefficient,
  applyMieDirectionalG: applySkyMieDirectionalG,
  applyShowSunDisc: applySkyShowSunDisc,
  applySunLightVisible: applySkySunLightVisible,
  applyCloudScale: applySkyCloudScale,
  applyCloudSpeed: applySkyCloudSpeed,
  applyCloudCoverage: applySkyCloudCoverage,
  applyCloudDensity: applySkyCloudDensity,
  applyCloudElevation: applySkyCloudElevation,
} = useSkyParams(getCtx);

// 天空预设配置
const skyPresets: Record<string, { turbidity: number; rayleigh: number; mieCoefficient: number; mieDirectionalG: number; elevation: number; azimuth: number }> = {
  noon: {
    // 正午 - 清澈蓝天
    turbidity: 2,
    rayleigh: 1,
    mieCoefficient: 0.005,
    mieDirectionalG: 0.8,
    elevation: 80,
    azimuth: 180,
  },
  sunrise: {
    // 日出 - 温暖柔和
    turbidity: 4,
    rayleigh: 2,
    mieCoefficient: 0.01,
    mieDirectionalG: 0.9,
    elevation: 5,
    azimuth: 90,
  },
  sunset: {
    // 日落 - 橙红色调
    turbidity: 10,
    rayleigh: 3,
    mieCoefficient: 0.02,
    mieDirectionalG: 0.95,
    elevation: 2,
    azimuth: -90,
  },
  golden: {
    // 黄金时刻 - 温暖金色
    turbidity: 6,
    rayleigh: 2.5,
    mieCoefficient: 0.015,
    mieDirectionalG: 0.85,
    elevation: 15,
    azimuth: -120,
  },
  overcast: {
    // 阴天 - 灰白色调
    turbidity: 15,
    rayleigh: 0.5,
    mieCoefficient: 0.05,
    mieDirectionalG: 0.5,
    elevation: 45,
    azimuth: 180,
  },
  haze: {
    // 雾霾天 - 灰蒙蒙
    turbidity: 20,
    rayleigh: 0.3,
    mieCoefficient: 0.1,
    mieDirectionalG: 0.3,
    elevation: 30,
    azimuth: 180,
  },
};

// TOD 时间系统状态（DebugPanel 时间面板；非 TOD 场景 todEnabled=false 隐藏分区）
const {
  todEnabled,
  todState,
  snapshot: todSnapshot,
  iblIntensity: todIblIntensity,
  refreshFromConfig: refreshTodFromConfig,
  applyTime: applyTodTime,
  applySpeed: applyTodSpeed,
  play: todPlay,
  pause: todPause,
  lockForManualEdit: todLockForManualEdit,
  startSubscription: todStartSubscription,
} = useTodParams(getCtx);

const {
  audioCtxState,
  bgmMasterVolume,
  sfxMasterVolume,
  muted,
  tracks,
  zones,
  playerInsideZones,
  setBgmMasterVolume,
  setSfxMasterVolume,
  setMuted,
  setTrackVolume,
  play,
  stop,
  loadAndPlayLocal,
  stopLocal,
} = useAudioParams(getCtx);

// LightCulling（Phase2）：以角色为中心的光源槽位裁剪调试
const {
  cullingParams,
  cullingRegistered,
  refreshSnapshot: refreshCullingSnapshot,
  setEnabled: setCullingEnabled,
  setMaxActiveLights,
} = useLightCullingParams(getCtx);

// LightMesh（Phase1）：含光源信息的 GLB 组管理调试
const {
  meshRegistered,
  meshGroups,
  totalLights,
  showLightMarkers,
  markerCount,
  refreshSnapshot: refreshMeshSnapshot,
  setGroupVisible,
  removeGroup,
  setLightMarkersEnabled,
  disposeLightMarkers,
} = useLightMeshParams(getCtx);

// LightSchedule（Phase3）：TOD 联动定时开关灯调试
const {
  scheduleRegistered,
  scheduleCount,
  scheduledLightCount,
  activeOnCount,
  scheduleSummaries,
  refreshSnapshot: refreshScheduleSnapshot,
} = useLightScheduleParams(getCtx);

// 后处理（pmndrs/postprocessing）面板状态（仅 renderer.postProcessing 配置存在时 available=true）
const ppToneMappingModes = [
  'Linear',
  'Reinhard',
  'Reinhard2',
  'Reinhard2Adaptive',
  'Uncharted2',
  'OptimizedCineon',
  'Cineon',
  'ACESFilmic',
  'AgX',
  'Neutral',
];
const ppAntialiasingPresets = ['low', 'medium', 'high', 'ultra'];
const {
  available: postProcessingAvailable,
  params: postProcessingParams,
  refreshFromConfig: refreshPostProcessingFromConfig,
  setEffectEnabled: setPostProcessingEffectEnabled,
  applyBloomIntensity,
  applyBloomThreshold,
  applyBloomRadius,
  applySsaoIntensity,
  applySsaoRadius,
  applyToneMappingMode: applyPpToneMappingMode,
  applyToneMappingExposure: applyPpToneMappingExposure,
  applyAntialiasingPreset,
} = usePostProcessingParams(getCtx);

const localAudioTarget = ref<'bgm' | 'sfx'>('bgm');
const localAudioKind = ref<'2d' | '3d'>('2d');
const localAudioZoneId = ref('');
const localAudioFileInput = ref<HTMLInputElement | null>(null);
const audioZoneWireframeEnabled = ref(false);

const AUDIO_ZONE_WIREFRAME_GROUP_NAME = 'DebugAudioZoneWireframes';
let audioZoneWireframeGroup: THREE.Group | null = null;

const zoneDebugCards = computed(() => {
  const bindingMap = new Map<string, { bgmTrackIds: string[]; sfxTrackIds: string[] }>();

  for (const track of tracks.value) {
    if (!track.zoneId) continue;
    const existing = bindingMap.get(track.zoneId) ?? { bgmTrackIds: [], sfxTrackIds: [] };
    if (track.target === 'bgm') {
      existing.bgmTrackIds.push(track.id);
    } else {
      existing.sfxTrackIds.push(track.id);
    }
    bindingMap.set(track.zoneId, existing);
  }

  return zones.value
    .map((zone) => {
      const bindings = bindingMap.get(zone.id) ?? { bgmTrackIds: [], sfxTrackIds: [] };
      return {
        ...zone,
        bgmTrackIds: bindings.bgmTrackIds,
        sfxTrackIds: bindings.sfxTrackIds,
        linkedTrackCount: bindings.bgmTrackIds.length + bindings.sfxTrackIds.length,
      };
    })
    .sort((a, b) => Number(b.inside) - Number(a.inside) || b.linkedTrackCount - a.linkedTrackCount || a.id.localeCompare(b.id));
});

const insideZoneCount = computed(() => zoneDebugCards.value.filter((zone) => zone.inside).length);

// 可用模型列表
const availableModels = computed(() => LocalModelConfig.models);

let updateInterval: any | null = null;

// Methods
function togglePanel() {
  showDebugPanel.value = !showDebugPanel.value;
}

function onConfigChange() {
  emit('configChange', { ...debugConfig });
}

/**
 * 碰撞体可视化互斥切换：线框 / 面 二选一，允许同时都不选。
 * - v-model 已把本次点击的新值写入 debugConfig[field]
 * - 若新值为 true，则把另一项强制置 false，然后整体 emit
 */
function onColliderVisualToggle(field: 'showColliders' | 'showColliderSolid') {
  const other: 'showColliders' | 'showColliderSolid' =
    field === 'showColliders' ? 'showColliderSolid' : 'showColliders';
  if (debugConfig[field] && debugConfig[other]) {
    debugConfig[other] = false;
  }
  onConfigChange();
}

/**
 * 命令式：外部（例如父页面浮层）修改部分配置后，调用此方法
 * 同步 panel 内部 reactive 状态，让 checkbox UI 与外部保持一致。
 *
 * 注意：此方法只更新 panel 内部状态，不再 emit configChange。
 * 调用方负责把同样的变更发给 viewerSDK（避免回环、避免重复触发）。
 */
function applyConfig(partial: Partial<DebugConfig>) {
  if (!partial) return;
  Object.assign(debugConfig, partial);
}

defineExpose({
  applyConfig,
});

function logDebugInfo() {
  emit('logDebugInfo');
}

function resetPhysics() {
  emit('resetPhysics');
}

// 跳转到场景调试页面（打开新页面，携带当前URL参数）
function goToDebugSceneViewer() {
  const baseUrl = window.location.href.split('#')[0];
  // 从当前 hash 中提取查询参数（格式：#/viewer2?sceneUrl=xxx&key=yyy）
  const hash = window.location.hash || '';
  const queryIndex = hash.indexOf('?');
  const queryString = queryIndex !== -1 ? hash.substring(queryIndex) : '';
  window.open(`${baseUrl}#/debug-viewer${queryString}`, '_blank');
}

// 🔥 新增：悬崖检测相关方法
function onCliffDetectionChange() {
  // 发送悬崖检测启用/禁用和行为模式变化
  emit('configChange', {
    ...debugConfig,
    cliffDetectionEnabled: cliffDetectionConfig.enabled,
    cliffBehaviorMode: cliffDetectionConfig.behaviorMode,
  });
}

function onCliffDetectionConfigChange() {
  // 发送悬崖检测配置参数变化
  emit('configChange', {
    ...debugConfig,
    cliffDetectionConfig: {
      checkDistance: cliffDetectionConfig.checkDistance,
      maxFallDistance: cliffDetectionConfig.maxFallDistance,
      safetyMargin: cliffDetectionConfig.safetyMargin,
    },
  });
}

function getModeDisplayName(mode: string): string {
  switch (mode) {
    case 'block':
      return '阻止';
    case 'slide':
      return '滑动';
    case 'slow':
      return '减速';
    default:
      return mode;
  }
}

// 🔥 DebugHDR Mesh 切换方法
function onDebugHDRMeshChange() {
  if (props.sceneManager) {
    if (showDebugHDRMesh.value) {
      props.sceneManager.showDebugTorusMesh();
      console.log('🔮 显示 DebugHDR Mesh');
    } else {
      props.sceneManager.hideDebugTorusMesh();
      console.log('🔮 隐藏 DebugHDR Mesh');
    }
  } else {
    console.warn('⚠️ SceneManager 未初始化，无法切换 DebugHDR Mesh');
    showDebugHDRMesh.value = false;
  }
}

// 🔥 切换 Debug 球体（灰球+白球）显示
function onDebugSpheresChange() {
  if (props.sceneManager) {
    if (showDebugSpheres.value) {
      props.sceneManager.showDebugSpheres();
      console.log('⚪ 显示 Debug 球体（灰球+白球）');
    } else {
      props.sceneManager.hideDebugSpheres();
      console.log('⚪ 隐藏 Debug 球体');
    }
  } else {
    console.warn('⚠️ SceneManager 未初始化，无法切换 Debug 球体');
    showDebugSpheres.value = false;
  }
}

// 🔥 从配置初始化 HDRI 状态（v1.3.0：迁移到 useHdriParams composable）
function initHDRIFromConfig() {
  if (!props.sceneManager) return;
  const ok = refreshHdriFromConfig(() => props.sceneManager.getToneMappingExposure());
  if (ok && hdrFileName.value) {
    console.log(`🌅 已从配置同步 HDRI: ${hdrFileName.value}`);
  }
}

// 🔥 从配置初始化 ToneMapping 状态
function initToneMappingFromConfig() {
  if (!props.sceneManager) return;

  // 从 SceneManager 获取当前 ToneMapping 设置
  toneMappingType.value = props.sceneManager.getToneMappingType();
  toneMappingExposure.value = props.sceneManager.getToneMappingExposure();

  console.log(`🎨 已同步 ToneMapping: type=${toneMappingType.value}, exposure=${toneMappingExposure.value}`);
}

// 🔥 ToneMapping 控制方法
function onToneMappingTypeChange() {
  if (props.sceneManager) {
    props.sceneManager.setToneMappingType(toneMappingType.value as any);
    console.log(`🎨 ToneMapping 类型已切换为: ${toneMappingType.value}`);
  }
}

function onToneMappingExposureChange() {
  if (props.sceneManager) {
    props.sceneManager.setToneMappingExposure(toneMappingExposure.value);
  }
}

// ==================== 后处理（PostProcessing）控制方法 ====================

// 从配置初始化后处理面板状态（未配置 renderer.postProcessing 时 available=false，分区隐藏）
function initPostProcessingFromConfig() {
  if (!props.sceneManager) return;
  const ok = refreshPostProcessingFromConfig();
  if (ok) {
    console.log('🎬 已同步后处理配置到调试面板');
  }
}

function onPpAntialiasingToggle() {
  setPostProcessingEffectEnabled('antialiasing', postProcessingParams.antialiasing.enabled);
}

function onPpAntialiasingPresetChange() {
  applyAntialiasingPreset();
}

function onPpBloomToggle() {
  setPostProcessingEffectEnabled('bloom', postProcessingParams.bloom.enabled);
}

function onPpSsaoToggle() {
  setPostProcessingEffectEnabled('ssao', postProcessingParams.ssao.enabled);
}

function onPpToneMappingToggle() {
  setPostProcessingEffectEnabled('pmndrsToneMapping', postProcessingParams.pmndrsToneMapping.enabled);
}

// 🔥 从配置初始化 Sky 状态
// v1.3.0：迁移到 useSkyParams composable（内部走 skyModule.getUniforms(ctx) + try/catch D-6 探测）
function initSkyFromConfig() {
  if (!props.sceneManager) return;
  refreshSkyFromConfig();

  // 检测当前配置是否匹配某个预设
  skyPreset.value = detectSkyPreset();

  console.log(`🌤️ 已同步 Sky: enabled=${skyEnabled.value}, preset=${skyPreset.value}, elevation=${skyParams.elevation}°, azimuth=${skyParams.azimuth}°`);
}

// 🔥 检测当前天空参数是否匹配某个预设
function detectSkyPreset(): string {
  for (const [presetName, preset] of Object.entries(skyPresets)) {
    if (
      Math.abs(skyParams.turbidity - preset.turbidity) < 0.1 &&
      Math.abs(skyParams.rayleigh - preset.rayleigh) < 0.1 &&
      Math.abs(skyParams.mieCoefficient - preset.mieCoefficient) < 0.001 &&
      Math.abs(skyParams.mieDirectionalG - preset.mieDirectionalG) < 0.01 &&
      Math.abs(skyParams.elevation - preset.elevation) < 1 &&
      Math.abs(skyParams.azimuth - preset.azimuth) < 5
    ) {
      return presetName;
    }
  }
  return 'custom';
}

// 🔥 天空预设变化处理
// v1.3.0：调用 composable.applySkyAll（内部 skyModule.updateUniforms(ctx, partial) 批量更新）
function onSkyPresetChange() {
  if (!props.sceneManager || !skyEnabled.value) return;

  const preset = skyPresets[skyPreset.value];
  if (!preset) return; // 自定义模式不做处理

  // 应用预设参数到本地状态
  skyParams.turbidity = preset.turbidity;
  skyParams.rayleigh = preset.rayleigh;
  skyParams.mieCoefficient = preset.mieCoefficient;
  skyParams.mieDirectionalG = preset.mieDirectionalG;
  skyParams.elevation = preset.elevation;
  skyParams.azimuth = preset.azimuth;

  // 应用到 SkyModule（实例 API）
  applySkyAll();

  console.log(`🌤️ 已应用天空预设: ${skyPreset.value}`);
}

// 🔥 当手动修改参数时，切换到自定义模式
function markSkyAsCustom() {
  skyPreset.value = 'custom';
}

// 🔥 Sky 控制方法
// v1.3.0：skyEnabled 退化为 UI 展开/折叠局部状态（D-6 字段存在即启用语义，
// 运行时无法动态 register/unregister 子模块；开关勾选后仅批量刷新参数，取消勾选仅隐藏 UI）
function onSkyEnabledChange() {
  if (!props.sceneManager) return;

  if (skyEnabled.value) {
    // 应用当前面板参数（若 skyModule 未注册则 composable 内部 try/catch + 警告，回滚 UI）
    const ok = applySkyAll();
    if (!ok) skyEnabled.value = false;
  }
  // Breaking：无 disable API — 仅隐藏 UI；如需真正关闭天空，请从配置文件移除 lighting.sky 字段后重启
}

function onSkyElevationChange() {
  todLockForManualEdit();
  applySkyElevation();
  if (skyEnabled.value) markSkyAsCustom();
}

function onSkyAzimuthChange() {
  todLockForManualEdit();
  applySkyAzimuth();
  if (skyEnabled.value) markSkyAsCustom();
}

function onSkyTurbidityChange() {
  todLockForManualEdit();
  applySkyTurbidity();
  if (skyEnabled.value) markSkyAsCustom();
}

function onSkyRayleighChange() {
  todLockForManualEdit();
  applySkyRayleigh();
  if (skyEnabled.value) markSkyAsCustom();
}

function onSkyMieCoefficientChange() {
  todLockForManualEdit();
  applySkyMieCoefficient();
  if (skyEnabled.value) markSkyAsCustom();
}

function onSkyMieDirectionalGChange() {
  todLockForManualEdit();
  applySkyMieDirectionalG();
  if (skyEnabled.value) markSkyAsCustom();
}

// 🔥 太阳显隐（v1.1.0：圆盘 / 平行光独立可控）
function onSkyShowSunDiscChange() {
  todLockForManualEdit();
  applySkyShowSunDisc();
}

function onSkySunLightVisibleChange() {
  todLockForManualEdit();
  applySkySunLightVisible();
}

// 🔥 Sky 云五参数（vendored Sky fbm 云，实时生效）
function onSkyCloudScaleChange() {
  todLockForManualEdit();
  applySkyCloudScale();
}

function onSkyCloudSpeedChange() {
  todLockForManualEdit();
  applySkyCloudSpeed();
}

function onSkyCloudCoverageChange() {
  todLockForManualEdit();
  applySkyCloudCoverage();
}

function onSkyCloudDensityChange() {
  todLockForManualEdit();
  applySkyCloudDensity();
}

function onSkyCloudElevationChange() {
  todLockForManualEdit();
  applySkyCloudElevation();
}

// ==================== TOD 时间系统控制方法 ====================

// 🔥 从配置初始化 TOD 状态（探测 todModule 是否注册；注册则启动 onTimeChanged 订阅）
function initTodFromConfig() {
  if (!props.sceneManager) return;
  const ok = refreshTodFromConfig();
  if (ok) {
    todStartSubscription();
    console.log(`🕑 已同步 TOD: phase=${todState.phase}, hour=${todState.hour.toFixed(2)}, playback=${todState.playback}`);
  }
}

function onTodTimeChange() {
  applyTodTime();
}

function onTodSpeedChange() {
  applyTodSpeed();
}

function onTodPlay() {
  todPlay();
}

function onTodPause() {
  todPause();
}

// 🔥 HDR 文件上传相关方法
function triggerFileInput() {
  hdrFileInput.value?.click();
}

function onFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) {
    processHDRFile(file);
  }
}

function onDragOver() {
  isDragOver.value = true;
}

function onDragLeave() {
  isDragOver.value = false;
}

function onFileDrop(event: DragEvent) {
  isDragOver.value = false;
  const file = event.dataTransfer?.files?.[0];
  if (file) {
    processHDRFile(file);
  }
}

function processHDRFile(file: File) {
  // 检查文件类型
  const validTypes = ['.hdr', '.jpg', '.jpeg', '.png'];
  const fileName = file.name.toLowerCase();
  const isValid = validTypes.some((type) => fileName.endsWith(type));

  if (!isValid) {
    console.warn('⚠️ 不支持的文件格式，请上传 .hdr.jpg, .hdr, .jpg 或 .png 文件');
    return;
  }

  // 释放之前的 URL
  if (hdrFileUrl.value) {
    URL.revokeObjectURL(hdrFileUrl.value);
  }

  // 创建本地文件 URL
  hdrFileUrl.value = URL.createObjectURL(file);
  hdrFileName.value = file.name;
  console.log(`📁 已选择 HDR 文件: ${file.name}`);
}

function clearHDRFile() {
  if (hdrFileUrl.value) {
    URL.revokeObjectURL(hdrFileUrl.value);
  }
  hdrFileUrl.value = '';
  hdrFileName.value = '';
  if (hdrFileInput.value) {
    hdrFileInput.value.value = '';
  }
}

// 🔥 加载 HDR 环境方法（v1.3.0：迁移到 useHdriParams.loadDebugHDR）
async function onLoadHDREnvironment() {
  if (props.sceneManager && hdrFileUrl.value) {
    const ok = await loadDebugHDR(hdrFileUrl.value, hdrFileName.value);
    if (ok) {
      console.log(`🌅 加载 HDR 环境: ${hdrFileName.value}`);
    }
  } else {
    console.warn('⚠️ SceneManager 未初始化或未选择文件，无法加载 HDR 环境');
  }
}

// 🔥 卸载 HDR 环境方法（v1.3.0：迁移到 useHdriParams.removeDebugHDR）
function onUnloadHDREnvironment() {
  if (props.sceneManager) {
    const ok = removeDebugHDR();
    if (ok) console.log('🌅 卸载 HDR 环境');
  } else {
    console.warn('⚠️ SceneManager 未初始化，无法卸载 HDR 环境');
  }
}

// 🔥 HDRI 参数控制方法（v1.3.0：薄包装 useHdriParams.applyXxx）
function onHDRIIntensityChange() {
  applyHdriIntensity();
}

function onHDRIBackgroundChange() {
  applyHdriBackground();
}

function onHDRIBlurrinessChange() {
  applyHdriBlurriness();
}

function onHDRIBackgroundIntensityChange() {
  applyHdriBackgroundIntensity();
}

function onHDRIExposureChange() {
  if (props.sceneManager) {
    props.sceneManager.setToneMappingExposure(hdriParams.exposure);
  }
}

function onAudioBgmMasterChange(event: Event) {
  setBgmMasterVolume(Number((event.target as HTMLInputElement).value));
}

function onAudioSfxMasterChange(event: Event) {
  setSfxMasterVolume(Number((event.target as HTMLInputElement).value));
}

function onAudioTrackVolumeChange(track: { id: string; target: 'bgm' | 'sfx' }, event: Event) {
  setTrackVolume(track.target, track.id, Number((event.target as HTMLInputElement).value));
}

function triggerLocalAudioInput() {
  localAudioFileInput.value?.click();
}

async function onAudioFileSelect(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  try {
    const zoneId = localAudioZoneId.value.trim();
    await loadAndPlayLocal(file, localAudioKind.value, localAudioTarget.value, {
      zoneId: zoneId || undefined,
    });
  } catch (err) {
    console.warn('本地音频试听失败:', err);
  } finally {
    input.value = '';
  }
}

function stopAudioTrack(track: { id: string; target: 'bgm' | 'sfx'; local: boolean }) {
  if (track.local) {
    stopLocal(track.id);
    return;
  }
  stop(track.target, track.id);
}

function playAudioTrack(track: { id: string; target: 'bgm' | 'sfx' }) {
  play(track.target, track.id);
}

function stopAllLocalAudioTracks() {
  stopLocal();
}

function getAudioZoneDebugScene(): THREE.Scene | null {
  if (!props.sceneManager?.getScene) return null;
  try {
    return props.sceneManager.getScene() as THREE.Scene;
  } catch {
    return null;
  }
}

function disposeAudioZoneWireframeObjects(removeFromScene = false): void {
  if (!audioZoneWireframeGroup) return;

  const group = audioZoneWireframeGroup;
  group.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    mesh.geometry?.dispose?.();
    if (Array.isArray(mesh.material)) {
      mesh.material.forEach((material) => material.dispose());
    } else {
      mesh.material?.dispose?.();
    }
  });
  group.clear();

  if (removeFromScene) {
    group.parent?.remove(group);
    audioZoneWireframeGroup = null;
  }
}

function ensureAudioZoneWireframeGroup(scene: THREE.Scene): THREE.Group {
  if (audioZoneWireframeGroup?.parent === scene) {
    return audioZoneWireframeGroup;
  }

  disposeAudioZoneWireframeObjects(true);

  const group = new THREE.Group();
  group.name = AUDIO_ZONE_WIREFRAME_GROUP_NAME;
  scene.add(group);
  audioZoneWireframeGroup = group;
  return group;
}

function createAudioZoneWireframeMesh(zone: { shape: 'sphere' | 'box'; radius?: number; size?: { x: number; y: number; z: number }; center: { x: number; y: number; z: number }; inside: boolean }): THREE.Mesh {
  const color = zone.inside ? 0x4caf50 : 0x00bcd4;
  const material = new THREE.MeshBasicMaterial({
    color,
    wireframe: true,
    transparent: true,
    opacity: zone.inside ? 0.95 : 0.65,
    depthTest: false,
  });

  const geometry =
    zone.shape === 'sphere'
      ? new THREE.SphereGeometry(Math.max(zone.radius ?? 0.1, 0.1), 16, 12)
      : new THREE.BoxGeometry(
          Math.max(zone.size?.x ?? 0.1, 0.1),
          Math.max(zone.size?.y ?? 0.1, 0.1),
          Math.max(zone.size?.z ?? 0.1, 0.1),
        );

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(zone.center.x, zone.center.y, zone.center.z);
  mesh.name = `AudioZoneWireframe:${zone.shape}`;
  mesh.renderOrder = 1000;
  return mesh;
}

function syncAudioZoneWireframes(): void {
  if (!audioZoneWireframeEnabled.value) return;

  const scene = getAudioZoneDebugScene();
  if (!scene) return;

  const group = ensureAudioZoneWireframeGroup(scene);
  disposeAudioZoneWireframeObjects(false);

  for (const zone of zoneDebugCards.value) {
    group.add(createAudioZoneWireframeMesh(zone));
  }
}

function onAudioZoneWireframeToggle(): void {
  if (audioZoneWireframeEnabled.value) {
    const scene = getAudioZoneDebugScene();
    if (!scene) {
      console.warn('⚠️ SceneManager 未就绪，无法显示 AudioZone 线框');
      audioZoneWireframeEnabled.value = false;
      return;
    }
    syncAudioZoneWireframes();
    return;
  }

  disposeAudioZoneWireframeObjects(true);
}

// NPC相关方法
function setNPCPositionToPlayer() {
  if (props.physicsWorldManager) {
    const playerPos = props.physicsWorldManager.getCharacterPosition();
    npcCreatePosition.x = Math.round(playerPos.x * 10) / 10;
    npcCreatePosition.y = Math.round(playerPos.y * 10) / 10;
    npcCreatePosition.z = Math.round(playerPos.z * 10) / 10;
    console.log(
      `📍 NPC创建位置已设置为玩家位置: (${npcCreatePosition.x}, ${npcCreatePosition.y}, ${npcCreatePosition.z})`,
    );
  }
}

async function createSingleNPC() {
  try {
    const config = {
      position: { x: npcCreatePosition.x, y: npcCreatePosition.y, z: npcCreatePosition.z },
      modelId: selectedNPCModelId.value || undefined,
    };

    if (props.npcManager) {
      await props.npcManager.createNPC(config);
      updateNPCList();
    }
  } catch (error) {
    console.error('创建NPC失败:', error);
  }
}

async function createRandomNPCs() {
  try {
    if (props.npcManager) {
      const centerPosition = { x: npcCreatePosition.x, y: npcCreatePosition.y, z: npcCreatePosition.z };
      await props.npcManager.createRandomNPCsInArea(centerPosition, 3, 5);
      updateNPCList();
    }
  } catch (error) {
    console.error('批量创建NPC失败:', error);
  }
}

function clearAllNPCs() {
  if (props.npcManager) {
    props.npcManager.dispose();
    updateNPCList();
  }
}

function removeNPC(npcId: string) {
  if (props.npcManager) {
    props.npcManager.removeNPC(npcId);
    updateNPCList();
  }
}

function toggleNPCAnimation(npcId: string) {
  if (props.npcManager) {
    const npc = props.npcManager.getNPC(npcId);
    if (npc) {
      // 在不同动画之间切换
      const animations = ['Idle', 'Walking', 'Running'];
      const currentIndex = Math.floor(Math.random() * animations.length);
      const animationName = animations[currentIndex];

      props.npcManager.setNPCAnimation(npcId, animationName, true);
      console.log(`NPC ${npcId} 动画切换为: ${animationName}`);
    }
  }
}

// 设置NPC为漫游模式
function setNPCWander(npcId: string) {
  if (props.npcManager) {
    const npcInstance = props.npcManager.getNPC(npcId);
    if (npcInstance?.npc) {
      npcInstance.npc.setMovementPattern('wander');
      console.log(`🚶 NPC ${npcId} 设置为漫游模式`);
    }
  }
}

// 设置NPC为静止模式
function setNPCIdle(npcId: string) {
  if (props.npcManager) {
    const npcInstance = props.npcManager.getNPC(npcId);
    if (npcInstance?.npc) {
      npcInstance.npc.setMovementPattern('idle');
      console.log(`🧍 NPC ${npcId} 设置为静止模式`);
    }
  }
}

// 设置NPC寻路到玩家位置
function setNPCPathfindToPlayer(npcId: string) {
  if (!props.npcManager) {
    console.warn('⚠️ NPC管理器未初始化');
    return;
  }

  const success = props.npcManager.setNPCPathfindToPlayer(npcId);
  if (success) {
    console.log(`✅ NPC ${npcId} 寻路指令已发送`);
  }
}

// 设置所有NPC为漫游模式
function setAllNPCsWander() {
  if (props.npcManager) {
    const allNPCs = props.npcManager.getAllNPCs();
    allNPCs.forEach((npcInstance: NPCInstance) => {
      if (npcInstance.npc) {
        npcInstance.npc.setMovementPattern('wander');
      }
    });
    console.log(`🚶 所有NPC (${allNPCs.length}个) 已设置为漫游模式`);
  }
}

// 设置所有NPC为静止模式
function setAllNPCsIdle() {
  if (props.npcManager) {
    const allNPCs = props.npcManager.getAllNPCs();
    allNPCs.forEach((npcInstance: NPCInstance) => {
      if (npcInstance.npc) {
        npcInstance.npc.setMovementPattern('idle');
      }
    });
    console.log(`🧍 所有NPC (${allNPCs.length}个) 已设置为静止模式`);
  }
}

function updateNPCList() {
  if (props.npcManager) {
    npcList.value = props.npcManager.getAllNPCs();
  }
}

function getFpsClass(fps: number): string {
  if (fps >= 50) return 'fps-good';
  if (fps >= 30) return 'fps-ok';
  return 'fps-bad';
}

function getVelocityClass(velocity: number): string {
  if (velocity > 1) return 'velocity-up';
  if (velocity < -1) return 'velocity-down';
  return 'velocity-stable';
}

function formatVector3(vec: { x: number; y: number; z: number } | null): string {
  if (!vec) return 'N/A';
  return `(${vec.x.toFixed(2)}, ${vec.y.toFixed(2)}, ${vec.z.toFixed(2)})`;
}

function formatRotation(rot: { x: number; y: number; z: number } | null): string {
  if (!rot) return 'N/A';
  return `(${rot.x}°, ${rot.y}°, ${rot.z}°)`;
}

function formatZoneShapeMetric(zone: { shape: 'sphere' | 'box'; radius?: number; size?: { x: number; y: number; z: number } }): string {
  if (zone.shape === 'sphere') {
    return `radius=${(zone.radius ?? 0).toFixed(2)}`;
  }

  const { size } = zone;
  if (!size) return 'size=(0.00, 0.00, 0.00)';
  return `size=(${size.x.toFixed(2)}, ${size.y.toFixed(2)}, ${size.z.toFixed(2)})`;
}

/**
 * 复制角色的 Transform（渲染坐标版）到剪贴板
 *
 * position 字段语义 = rebase 后的渲染坐标（= 物理世界中角色实际所处坐标）
 * 如需配置文件 module.transform.position 的"原始世界坐标"，请用「复制角色（偏移前）Transform」按钮
 */
async function copyCharacterTransform() {
  const position = physicsInfo.characterPosition;
  if (!position) {
    alert('无法获取角色位置');
    return;
  }

  const rotation = physicsInfo.characterRotation || { x: 0, y: 0, z: 0 };
  const round2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

  const transform = {
    position: {
      x: round2(position.x),
      y: round2(position.y),
      z: round2(position.z),
    },
    rotation,
  };

  const transformStr = JSON.stringify(transform, null, 2);

  try {
    await navigator.clipboard.writeText(transformStr);
    console.log('📋 复制的 Transform:', transformStr);
  } catch (err) {
    console.error('复制失败:', err);
  }
}

/**
 * 复制角色的 Transform（偏移前 / 原始世界坐标版）到剪贴板
 *
 * position 字段语义 = 渲染坐标 + worldOffset = 配置文件 module.transform.position 用的坐标系
 * 直接贴回模块配置即可，不需要再手动加偏移量。
 * worldOffset 全 0（rebase 未触发 / debugManager 缺失）时，等价于复制渲染坐标。
 */
async function copyCharacterRawTransform() {
  const position = physicsInfo.characterPosition;
  if (!position) {
    alert('无法获取角色位置');
    return;
  }

  const rotation = physicsInfo.characterRotation || { x: 0, y: 0, z: 0 };
  const worldOffset = props.debugManager?.getWorldOffset?.() ?? { x: 0, y: 0, z: 0 };
  const round2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;

  const renderPosition = {
    x: round2(position.x),
    y: round2(position.y),
    z: round2(position.z),
  };
  const realWorldPosition = {
    x: round2(position.x + worldOffset.x),
    y: round2(position.y + worldOffset.y),
    z: round2(position.z + worldOffset.z),
  };

  const transform = {
    position: realWorldPosition,
    rotation,
  };

  const transformStr = JSON.stringify(transform, null, 2);

  try {
    await navigator.clipboard.writeText(transformStr);
    console.log('📋 复制的 Transform (偏移前):', transformStr);
    console.log('   ├─ 📍 原始世界坐标 (position):', realWorldPosition);
    console.log('   ├─ 🎬 渲染坐标 (renderPosition):', renderPosition);
    console.log('   └─ ↔️ worldOffset:', worldOffset);
  } catch (err) {
    console.error('复制失败:', err);
  }
}

function updateStats() {
  if (props.debugManager) {
    const stats = props.debugManager.getPerformanceStats();
    Object.assign(performanceStats, stats);

    const physics = props.debugManager.getPhysicsInfo();
    if (physics) {
      Object.assign(physicsInfo, physics);
    }

    // 同步调试配置状态
    Object.assign(debugConfig, props.debugManager.config);
  }

  // 更新NPC列表
  updateNPCList();

  // 刷新 lightMesh / lightCulling / lightSchedule 快照（与 updateInterval 同频 1s）
  refreshMeshSnapshot();
  refreshCullingSnapshot();
  refreshScheduleSnapshot();
}

// Lifecycle
onMounted(() => {
  // 每秒更新统计信息
  updateInterval = setInterval(updateStats, 1000);

  // 从 physicsWorldManager 获取悬崖检测配置的实际值
  if (props.physicsWorldManager) {
    const actualConfig = props.physicsWorldManager.getCliffDetectionConfig();
    if (actualConfig) {
      cliffDetectionConfig.enabled = actualConfig.enabled ?? true;
      cliffDetectionConfig.checkDistance = actualConfig.checkDistance ?? 0.35;
      cliffDetectionConfig.maxFallDistance = actualConfig.maxFallDistance ?? 3.0;
      cliffDetectionConfig.safetyMargin = actualConfig.safetyMargin ?? 0.1;
    }
  }

  // 从 sceneManager 获取 HDRI 配置并同步到面板
  initHDRIFromConfig();

  // 从 sceneManager 获取 ToneMapping 配置并同步到面板
  initToneMappingFromConfig();

  // 二次分享开关 OpenID 校验：与 metaverse debug-panel 对齐
  // 必须 openidList 拉取成功 + URL 上有 openid + openidList.includes(openid) 三者全满足才显示开关
  void initSecondShareGate();

  // 初始刷新 lightMesh / lightCulling / lightSchedule 快照
  refreshMeshSnapshot();
  refreshCullingSnapshot();
  refreshScheduleSnapshot();

  // 从 sceneManager 获取后处理配置并同步到面板
  initPostProcessingFromConfig();

  // 监听键盘事件
  const handleKeyDown = (event: KeyboardEvent) => {
    // F1 键切换debug面板
    if (event.key === 'F1') {
      event.preventDefault();
      togglePanel();
    }

    // F2 键切换碰撞体可视化（走互斥逻辑：开启时会自动关闭"显示碰撞体面"）
    if (event.key === 'F2') {
      event.preventDefault();
      debugConfig.showColliders = !debugConfig.showColliders;
      onColliderVisualToggle('showColliders');
    }

    // F3 键切换线框模式
    if (event.key === 'F3') {
      event.preventDefault();
      debugConfig.wireframeMode = !debugConfig.wireframeMode;
      onConfigChange();
    }
  };

  document.addEventListener('keydown', handleKeyDown);

  // 清理函数
  onUnmounted(() => {
    if (updateInterval) {
      clearInterval(updateInterval);
    }
    document.removeEventListener('keydown', handleKeyDown);
  });
});

onUnmounted(() => {
  disposeAudioZoneWireframeObjects(true);
  disposeLightMarkers();
});

watch(
  () => zoneDebugCards.value,
  () => {
    if (audioZoneWireframeEnabled.value) {
      syncAudioZoneWireframes();
    }
  },
  { deep: true },
);

watch(
  () => props.sceneManager,
  () => {
    if (!audioZoneWireframeEnabled.value) return;
    syncAudioZoneWireframes();
  },
);

// 监听 physicsWorldManager 变化，同步悬崖检测配置
watch(
  () => props.physicsWorldManager,
  (newManager) => {
    if (newManager) {
      const actualConfig = newManager.getCliffDetectionConfig();
      if (actualConfig) {
        cliffDetectionConfig.enabled = actualConfig.enabled ?? true;
        cliffDetectionConfig.checkDistance = actualConfig.checkDistance ?? 0.35;
        cliffDetectionConfig.maxFallDistance = actualConfig.maxFallDistance ?? 3.0;
        cliffDetectionConfig.safetyMargin = actualConfig.safetyMargin ?? 0.1;
      }
    }
  },
  { immediate: true },
);

// 监听 sceneManager 变化，同步 HDRI 配置、ToneMapping 配置和 Sky 配置
watch(
  () => props.sceneManager,
  (newManager) => {
    if (newManager) {
      // 使用 onSceneReady 回调，确保场景配置已经加载完成
      newManager.onSceneReady(() => {
        initHDRIFromConfig();
        initToneMappingFromConfig();
        initPostProcessingFromConfig();
        initSkyFromConfig();
        initTodFromConfig();
      });
    }
  },
  { immediate: true },
);
</script>

<style scoped>
.debug-panel {
  position: fixed;
  top: 20px;
  left: 20px;
  width: 320px;
  max-height: calc(100vh - 40px);
  background: rgba(0, 0, 0, 0.9);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 8px;
  color: white;
  font-family: 'Courier New', monospace;
  font-size: 12px;
  z-index: 10000;
  overflow-x: hidden;
  overflow-y: auto;
  backdrop-filter: blur(10px);
}

.debug-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.05);
}

.debug-header h3 {
  margin: 0;
  font-size: 14px;
  font-weight: bold;
}

.close-btn {
  background: none;
  border: none;
  color: white;
  font-size: 18px;
  cursor: pointer;
  padding: 0;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: background-color 0.2s;
}

.close-btn:hover {
  background: rgba(255, 255, 255, 0.1);
}

.debug-content {
  padding: 16px;
}

.debug-section {
  margin-bottom: 20px;
}

.debug-section:last-child {
  margin-bottom: 0;
}

.debug-section h4 {
  margin: 0 0 12px 0;
  font-size: 13px;
  color: #4caf50;
  border-bottom: 1px solid rgba(76, 175, 80, 0.3);
  padding-bottom: 4px;
}

.debug-controls {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.debug-checkbox {
  display: flex;
  align-items: center;
  cursor: pointer;
  padding: 4px 0;
}

.debug-checkbox input {
  margin-right: 8px;
  cursor: pointer;
}

.debug-checkbox span {
  font-size: 11px;
}

.stats-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 6px;
}

.stat-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 8px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
}

.stat-label {
  font-size: 11px;
  color: #ccc;
}

.stat-value {
  font-weight: bold;
  font-size: 11px;
}

.fps-good {
  color: #4caf50;
}
.fps-ok {
  color: #ff9800;
}
.fps-bad {
  color: #f44336;
}

.physics-info {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.info-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 8px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
}

.info-label {
  font-size: 11px;
  color: #ccc;
}

.info-value {
  font-weight: bold;
  font-size: 11px;
}

.grounded {
  color: #4caf50;
}
.airborne {
  color: #ff9800;
}

.velocity-up {
  color: #2196f3;
}
.velocity-down {
  color: #ff5722;
}
.velocity-stable {
  color: #4caf50;
}

/* 摄像机灵敏度信息 */
.camera-sensitivity-info {
  background: rgba(0, 255, 136, 0.1);
  border: 1px solid rgba(0, 255, 136, 0.3);
  border-radius: 6px;
  padding: 8px 10px;
  margin-bottom: 12px;
  font-family: 'Courier New', monospace;
}

.camera-sensitivity-info .info-label {
  font-size: 10px;
  color: rgba(0, 255, 136, 0.8);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 4px;
}

.camera-sensitivity-info .info-value {
  font-size: 12px;
  color: #00ff88;
  font-weight: bold;
  margin-bottom: 2px;
  text-shadow: 0 0 6px rgba(0, 255, 136, 0.3);
}

.camera-sensitivity-info .info-value-alt {
  font-size: 10px;
  color: rgba(0, 255, 136, 0.7);
  font-weight: normal;
}

.control-buttons {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.debug-btn {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  padding: 8px 12px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
  transition: all 0.2s;
}

.debug-btn:hover {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.4);
}

.debug-btn.primary {
  background: rgba(76, 175, 80, 0.2);
  border-color: rgba(76, 175, 80, 0.4);
  color: #4caf50;
}

.debug-btn.primary:hover {
  background: rgba(76, 175, 80, 0.3);
  border-color: rgba(76, 175, 80, 0.6);
}

.debug-btn.warning {
  background: rgba(255, 152, 0, 0.2);
  border-color: rgba(255, 152, 0, 0.4);
  color: #ff9800;
}

.debug-btn.warning:hover {
  background: rgba(255, 152, 0, 0.3);
  border-color: rgba(255, 152, 0, 0.6);
}

.debug-btn.danger {
  background: rgba(244, 67, 54, 0.2);
  border-color: rgba(244, 67, 54, 0.4);
  color: #f44336;
}

.debug-btn.danger:hover {
  background: rgba(244, 67, 54, 0.3);
  border-color: rgba(244, 67, 54, 0.6);
}

/* HDR 上传控制样式 */
.hdr-upload-control {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;
}

.hdr-upload-control .input-label {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.7);
}

/* 配置加载的 HDR 信息显示 */
.config-hdr-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  background: rgba(76, 175, 80, 0.1);
  border: 1px solid rgba(76, 175, 80, 0.3);
  border-radius: 6px;
}

.config-hdr-info .config-label {
  font-size: 10px;
  color: rgba(76, 175, 80, 0.8);
}

.config-hdr-info .config-url {
  font-size: 11px;
  color: #4caf50;
  word-break: break-all;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
}

.hdr-upload-area {
  border: 2px dashed rgba(255, 255, 255, 0.3);
  border-radius: 6px;
  padding: 16px;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
  background: rgba(255, 255, 255, 0.05);
}

.hdr-upload-area:hover {
  border-color: rgba(33, 150, 243, 0.5);
  background: rgba(33, 150, 243, 0.1);
}

.hdr-upload-area.drag-over {
  border-color: rgba(33, 150, 243, 0.8);
  background: rgba(33, 150, 243, 0.2);
}

.hdr-upload-area.has-file {
  border-style: solid;
  border-color: rgba(76, 175, 80, 0.5);
  background: rgba(76, 175, 80, 0.1);
}

.hidden-file-input {
  display: none;
}

.upload-placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

.upload-icon {
  font-size: 24px;
  opacity: 0.7;
}

.upload-text {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.8);
}

.upload-hint {
  font-size: 9px;
  color: rgba(255, 255, 255, 0.5);
}

.file-info {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.file-icon {
  font-size: 18px;
}

.file-name {
  font-size: 11px;
  color: #4caf50;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.clear-file-btn {
  background: rgba(244, 67, 54, 0.3);
  border: none;
  color: #f44336;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  font-size: 12px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.clear-file-btn:hover {
  background: rgba(244, 67, 54, 0.5);
}

.hdr-button-group {
  display: flex;
  gap: 8px;
}

.hdr-button-group .debug-button {
  flex: 1;
  padding: 6px 12px;
  font-size: 11px;
  background: rgba(33, 150, 243, 0.2);
  border: 1px solid rgba(33, 150, 243, 0.4);
  border-radius: 4px;
  color: #2196f3;
  cursor: pointer;
  transition: all 0.2s;
}

.hdr-button-group .debug-button:hover:not(:disabled) {
  background: rgba(33, 150, 243, 0.3);
  border-color: rgba(33, 150, 243, 0.6);
}

.hdr-button-group .debug-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.hdr-button-group .debug-button.secondary {
  background: rgba(255, 152, 0, 0.2);
  border-color: rgba(255, 152, 0, 0.4);
  color: #ff9800;
}

.hdr-button-group .debug-button.secondary:hover:not(:disabled) {
  background: rgba(255, 152, 0, 0.3);
  border-color: rgba(255, 152, 0, 0.6);
}

.debug-toggle-btn {
  position: fixed;
  top: 60px;
  left: 20px;
  width: 40px;
  height: 40px;
  background: rgba(0, 0, 0, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-radius: 50%;
  color: white;
  font-size: 16px;
  cursor: pointer;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
  backdrop-filter: blur(10px);
}

.debug-toggle-btn:hover {
  background: rgba(0, 0, 0, 0.9);
  border-color: rgba(255, 255, 255, 0.4);
  transform: scale(1.1);
}

/* 移动端适配 */
@media (max-width: 768px) {
  .debug-panel {
    width: calc(100vw - 40px);
    max-width: 320px;
  }

  .debug-toggle-btn {
    top: 15px;
    left: 15px;
    width: 35px;
    height: 35px;
    font-size: 14px;
  }
}

/* 滚动条样式 */
.debug-panel::-webkit-scrollbar {
  width: 6px;
}

.debug-panel::-webkit-scrollbar-track {
  background: rgba(255, 255, 255, 0.1);
  border-radius: 3px;
}

.debug-panel::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.3);
  border-radius: 3px;
}

.debug-panel::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 255, 255, 0.5);
}

/* 复制Transform按钮样式 */
.copy-transform-btn {
  margin-top: 10px;
  width: 100%;
}

/* 🔥 新增：悬崖检测样式 */
.cliff-detection-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.cliff-detection-options {
  margin-left: 20px;
  padding: 8px;
  background: rgba(255, 193, 7, 0.1);
  border: 1px solid rgba(255, 193, 7, 0.3);
  border-radius: 4px;
}

.control-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 8px;
}

.control-group:last-child {
  margin-bottom: 0;
}

.control-label {
  font-size: 10px;
  color: #ccc;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.debug-select {
  background: rgba(40, 40, 40, 0.95);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  padding: 4px 8px;
  border-radius: 3px;
  font-size: 11px;
  cursor: pointer;
}

.debug-select option {
  background: #2a2a2a;
  color: white;
  padding: 4px 8px;
}

.debug-select option:hover {
  background: #3a3a3a;
}

.debug-select:focus {
  outline: none;
  border-color: rgba(255, 193, 7, 0.5);
}

.tonemapping-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* 后处理控制样式 */
.postprocessing-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.postprocessing-control .pp-sub {
  margin-left: 20px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: rgba(255, 255, 255, 0.04);
  border-radius: 4px;
}

.postprocessing-control .pp-sub.select-group {
  flex-direction: row;
  align-items: center;
}

.select-group {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.select-label {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.9);
  white-space: nowrap;
}

.select-group .debug-select {
  flex: 1;
  min-width: 100px;
}

.debug-slider {
  background: transparent;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.2);
  outline: none;
}

.debug-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ffc107;
  cursor: pointer;
  border: 2px solid #fff;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
}

.debug-slider::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #ffc107;
  cursor: pointer;
  border: 2px solid #fff;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
}

.control-value {
  font-size: 10px;
  color: #ffc107;
  font-weight: bold;
  text-align: right;
  min-width: 40px;
}

.cliff-detection-status {
  background: rgba(0, 0, 0, 0.3);
  border-radius: 4px;
  padding: 8px;
}

.enabled {
  color: #4caf50;
}
.disabled {
  color: #f44336;
}

.mode-indicator {
  padding: 2px 6px;
  border-radius: 3px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.mode-block {
  background: rgba(244, 67, 54, 0.2);
  color: #f44336;
  border: 1px solid rgba(244, 67, 54, 0.4);
}

.mode-slide {
  background: rgba(76, 175, 80, 0.2);
  color: #4caf50;
  border: 1px solid rgba(76, 175, 80, 0.4);
}

.mode-slow {
  background: rgba(255, 152, 0, 0.2);
  color: #ff9800;
  border: 1px solid rgba(255, 152, 0, 0.4);
}

/* NPC管理样式 */
.npc-info {
  background: rgba(0, 0, 0, 0.3);
  border-radius: 4px;
  padding: 8px;
  margin-bottom: 12px;
}

.npc-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.position-inputs {
  display: flex;
  gap: 4px;
  align-items: center;
}

.position-input {
  flex: 1;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  padding: 4px 6px;
  border-radius: 3px;
  font-size: 11px;
  text-align: center;
}

.position-input:focus {
  outline: none;
  border-color: rgba(255, 193, 7, 0.5);
}

.position-btn {
  background: rgba(33, 150, 243, 0.8);
  border: 1px solid rgba(33, 150, 243, 1);
  color: white;
  padding: 4px 8px;
  border-radius: 3px;
  font-size: 10px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.2s;
}

.position-btn:hover {
  background: rgba(33, 150, 243, 1);
  transform: translateY(-1px);
}

.position-btn:active {
  transform: translateY(0);
}

.model-select {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  padding: 6px 8px;
  border-radius: 3px;
  font-size: 11px;
  cursor: pointer;
  width: 100%;
}

.model-select:focus {
  outline: none;
  border-color: rgba(255, 193, 7, 0.5);
}

.npc-buttons {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.button-row {
  display: flex;
  gap: 6px;
}

.button-row .debug-btn {
  flex: 1;
}

.npc-list {
  max-height: 150px;
  overflow-y: auto;
  background: rgba(0, 0, 0, 0.2);
  border-radius: 4px;
  padding: 8px;
}

.npc-list h5 {
  margin: 0 0 8px 0;
  font-size: 11px;
  color: #ccc;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.npc-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 6px 8px;
  margin-bottom: 6px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
  font-size: 10px;
}

.npc-item:last-child {
  margin-bottom: 0;
}

.npc-item-info {
  display: flex;
  align-items: center;
  gap: 4px;
}

.npc-name {
  color: #ffc107;
  font-weight: bold;
}

.npc-id {
  color: #999;
  font-size: 9px;
}

.npc-item-controls {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

.small-btn {
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white;
  padding: 3px 8px;
  border-radius: 3px;
  font-size: 9px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.small-btn:hover {
  background: rgba(255, 255, 255, 0.2);
  border-color: rgba(255, 255, 255, 0.4);
  transform: translateY(-1px);
}

.small-btn.primary {
  background: rgba(76, 175, 80, 0.2);
  border-color: rgba(76, 175, 80, 0.4);
  color: #4caf50;
}

.small-btn.primary:hover {
  background: rgba(76, 175, 80, 0.3);
  border-color: rgba(76, 175, 80, 0.6);
}

.small-btn.warning {
  background: rgba(255, 152, 0, 0.2);
  border-color: rgba(255, 152, 0, 0.4);
  color: #ff9800;
}

.small-btn.warning:hover {
  background: rgba(255, 152, 0, 0.3);
  border-color: rgba(255, 152, 0, 0.6);
}

.small-btn.success {
  background: rgba(33, 150, 243, 0.2);
  border-color: rgba(33, 150, 243, 0.4);
  color: #2196f3;
}

.small-btn.success:hover {
  background: rgba(33, 150, 243, 0.3);
  border-color: rgba(33, 150, 243, 0.6);
}

.small-btn.danger {
  background: rgba(244, 67, 54, 0.2);
  border-color: rgba(244, 67, 54, 0.4);
  color: #f44336;
}

.small-btn.danger:hover {
  background: rgba(244, 67, 54, 0.3);
  border-color: rgba(244, 67, 54, 0.6);
}

/* HDRI 参数控制样式 */
.hdri-params-control {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.1);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.slider-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.slider-label {
  font-size: 11px;
  color: rgba(255, 255, 255, 0.8);
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.audio-zone-visual-group {
  gap: 8px;
}

.audio-zone-summary-row {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.audio-zone-summary-pill {
  padding: 2px 6px;
  border-radius: 999px;
  font-size: 10px;
  color: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.18);
  background: rgba(255, 255, 255, 0.08);
}

.audio-zone-summary-pill.inside {
  color: #4caf50;
  border-color: rgba(76, 175, 80, 0.4);
  background: rgba(76, 175, 80, 0.15);
}

.audio-zone-summary-pill.outside {
  color: #90a4ae;
  border-color: rgba(144, 164, 174, 0.35);
  background: rgba(144, 164, 174, 0.12);
}

.audio-zone-inside-list {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.audio-zone-inside-label {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.7);
}

.audio-zone-inside-chip {
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 10px;
  color: #4caf50;
  border: 1px solid rgba(76, 175, 80, 0.35);
  background: rgba(76, 175, 80, 0.12);
}

.audio-zone-card-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 280px;
  overflow-y: auto;
  padding-right: 2px;
}

.audio-zone-card {
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.05);
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.audio-zone-card.inside {
  border-color: rgba(76, 175, 80, 0.45);
  background: rgba(76, 175, 80, 0.12);
}

.audio-zone-card-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.audio-zone-id {
  font-size: 11px;
  color: #fff;
  font-weight: 700;
  word-break: break-all;
}

.audio-zone-status {
  font-size: 10px;
  font-weight: 700;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.2);
  padding: 2px 6px;
}

.audio-zone-status.inside {
  color: #4caf50;
  border-color: rgba(76, 175, 80, 0.45);
  background: rgba(76, 175, 80, 0.14);
}

.audio-zone-status.outside {
  color: #90a4ae;
  border-color: rgba(144, 164, 174, 0.3);
  background: rgba(144, 164, 174, 0.12);
}

.audio-zone-meta-row {
  display: grid;
  grid-template-columns: 46px 1fr;
  gap: 8px;
}

.audio-zone-meta-key {
  color: rgba(255, 255, 255, 0.65);
  font-size: 10px;
  text-transform: uppercase;
}

.audio-zone-meta-value {
  color: rgba(255, 255, 255, 0.92);
  font-size: 10px;
  word-break: break-all;
}

/* Cloud 云控制样式 */
.cloud-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.cloud-params {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
  padding: 8px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
}

/* 颜色选择器样式 */
.color-group {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.color-label {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.9);
  white-space: nowrap;
}

.debug-color-picker {
  width: 60px;
  height: 28px;
  padding: 0;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
}

.debug-color-picker::-webkit-color-swatch-wrapper {
  padding: 2px;
}

.debug-color-picker::-webkit-color-swatch {
  border-radius: 2px;
  border: none;
}


/* TOD 时间系统 / Sky 云参数占位（v1.5.0） */
.tod-control,
.sky-cloud-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tod-playback-buttons {
  display: flex;
  gap: 8px;
}
.tod-playback-buttons .debug-btn.active {
  background: #2b7a4b;
  color: #fff;
}
.tod-snapshot {
  margin-top: 6px;
  padding: 8px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
  font-size: 12px;
}
.tod-snapshot-title {
  font-weight: 600;
  margin-bottom: 4px;
  opacity: 0.9;
}
.tod-snapshot-row {
  display: flex;
  justify-content: space-between;
  line-height: 1.6;
  opacity: 0.85;
}
.cloud-placeholder-hint {
  margin: 0 0 6px;
  font-size: 12px;
  color: #f0a020;
  opacity: 0.9;
}

/* LightMesh 组管理样式 */
.lightmesh-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lightmesh-marker-toggle {
  padding: 2px 0;
}
.lightmesh-marker-toggle span {
  color: #d9f2ff;
}
.lightmesh-control .info-item.empty-hint {
  color: #aaa;
  font-style: italic;
}
.lightmesh-group-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 4px 6px;
  background: rgba(255, 255, 255, 0.05);
  border-radius: 4px;
  gap: 8px;
}
.lightmesh-group-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.lightmesh-group-name {
  font-size: 11px;
  font-weight: 600;
  color: #ffc107;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lightmesh-group-count {
  font-size: 10px;
  color: #aaa;
}
.lightmesh-group-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.lightmesh-group-actions .debug-btn.small {
  font-size: 10px;
  padding: 2px 6px;
  min-width: auto;
}

/* LightCulling 裁剪样式 */
.lightculling-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* LightSchedule 调度样式 */
.lightschedule-control {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.schedule-card-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.schedule-card {
  padding: 4px 6px;
  background: rgba(0, 0, 0, 0.3);
  border-radius: 4px;
  border-left: 2px solid #ffc107;
}
.schedule-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.schedule-card-name {
  font-size: 11px;
  font-weight: 600;
  color: #ffc107;
}
.schedule-card-time {
  font-size: 10px;
  color: #aaa;
}
.schedule-card-detail {
  font-size: 10px;
  color: #888;
  margin-top: 2px;
}
</style>
