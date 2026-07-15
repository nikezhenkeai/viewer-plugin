<!--
  WelcomeDialog — 新手引导欢迎弹窗

  @changelog
  | 版本   | 变更说明                                          | 关联                                    |
  | v1.0.0 | 初始实现：欢迎弹窗 + 开始体验/跳过 双按钮         | REQ: 新手引导系统 TECH: onboarding 架构  |
  /@changelog

  @author v_djlzhou
-->
<script setup lang="ts">
defineProps<{
  visible: boolean
}>()

const emit = defineEmits<{
  (e: 'start'): void
  (e: 'skip'): void
}>()
</script>

<template>
  <Teleport to="body">
    <Transition name="welcome-fade">
      <div v-if="visible" class="welcome-backdrop" @click.self="emit('skip')">
        <div class="welcome-dialog">
          <!-- 顶部装饰 -->
          <div class="welcome-dialog__header">
            <div class="welcome-dialog__icon">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M12 2L2 7l10 5 10-5-10-5z" />
                <path d="M2 17l10 5 10-5" />
                <path d="M2 12l10 5 10-5" />
              </svg>
            </div>
            <h2 class="welcome-dialog__title">欢迎使用 Splat Studio</h2>
          </div>

          <!-- 功能概览 -->
          <div class="welcome-dialog__body">
            <p class="welcome-dialog__desc">
              Splat Studio 是一个高斯泼溅场景编辑器，帮助你标注和管理 3D 场景中的地面与对象区域。
            </p>
            <ul class="welcome-dialog__features">
              <li>加载高斯泼溅场景并可视化浏览</li>
              <li>框选创建地面（Floor）和对象（Prop）区域</li>
              <li>使用移动、旋转、缩放工具精确调整</li>
              <li>导出标注配置用于下游系统</li>
            </ul>
          </div>

          <!-- 操作按钮 -->
          <div class="welcome-dialog__footer">
            <button class="welcome-dialog__btn welcome-dialog__btn--skip" @click="emit('skip')">
              跳过，我已了解
            </button>
            <button class="welcome-dialog__btn welcome-dialog__btn--start" @click="emit('start')">
              开始体验引导
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.welcome-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10002;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(2px);
}

.welcome-dialog {
  width: 420px;
  max-width: 90vw;
  background: var(--color-bg-panel);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-dropdown);
  overflow: hidden;
}

.welcome-dialog__header {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 32px 24px 16px;
  border-bottom: 1px solid var(--color-divider);
}

.welcome-dialog__icon {
  width: 60px;
  height: 60px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--color-accent-muted);
  color: var(--color-accent);
  margin-bottom: 16px;
}

.welcome-dialog__title {
  font-size: 18px;
  font-weight: 600;
  color: var(--color-text-primary);
  margin: 0;
}

.welcome-dialog__body {
  padding: 20px 24px;
}

.welcome-dialog__desc {
  font-size: 13px;
  line-height: 1.6;
  color: var(--color-text-secondary);
  margin: 0 0 16px;
}

.welcome-dialog__features {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.welcome-dialog__features li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  color: var(--color-text-secondary);
  line-height: 1.5;
}

.welcome-dialog__features li::before {
  content: '';
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-accent);
  margin-top: 6px;
  flex-shrink: 0;
}

.welcome-dialog__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 24px;
  border-top: 1px solid var(--color-divider);
}

.welcome-dialog__btn {
  padding: 8px 20px;
  font-size: 13px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--transition-fast);
  border: none;
}

.welcome-dialog__btn--skip {
  background: transparent;
  color: var(--color-text-muted);
}
.welcome-dialog__btn--skip:hover {
  color: var(--color-text-primary);
  background: var(--color-bg-hover);
}

.welcome-dialog__btn--start {
  background: var(--color-accent);
  color: #fff;
  font-weight: 500;
}
.welcome-dialog__btn--start:hover {
  background: var(--color-accent-hover);
}

/* 过渡动画 */
.welcome-fade-enter-active,
.welcome-fade-leave-active {
  transition: opacity 0.2s ease;
}
.welcome-fade-enter-active .welcome-dialog,
.welcome-fade-leave-active .welcome-dialog {
  transition: transform 0.2s ease, opacity 0.2s ease;
}

.welcome-fade-enter-from,
.welcome-fade-leave-to {
  opacity: 0;
}
.welcome-fade-enter-from .welcome-dialog,
.welcome-fade-leave-to .welcome-dialog {
  transform: scale(0.95);
  opacity: 0;
}
</style>
