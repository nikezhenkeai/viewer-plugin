import { ref, Ref } from 'vue';

export class ToastManager {
  public showToast: Ref<boolean> = ref(false);
  public message: Ref<string> = ref('');

  private timer: number | null = null;
  private onStateChange?: () => void;

  constructor(onStateChange?: () => void) {
    this.onStateChange = onStateChange;
  }

  public show(message: string, duration = 2000) {
    // 清除之前的定时器
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }

    this.message.value = message;
    this.showToast.value = true;
    this.onStateChange?.();

    this.timer = window.setTimeout(() => {
      this.showToast.value = false;
      this.timer = null;
      this.onStateChange?.();
    }, duration);
  }

  public hide() {
    this.showToast.value = false;
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.onStateChange?.();
  }

  public dispose() {
    this.hide();
  }
}
