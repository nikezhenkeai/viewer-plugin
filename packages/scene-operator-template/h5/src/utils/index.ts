interface ScreenOrientation {
  orientation: '横屏' | '竖屏';
  angle: number;
  isLandscape: boolean;
  isPortrait: boolean;
}

// 获取网页的宽高
export function getWindowSize(): { width: number; height: number } {
  return {
    width: window.innerWidth,
    height: window.innerHeight,
  };
}

/**
 * 检测设备是横屏还是竖屏
 * @returns {Object} 包含orientation(横屏/竖屏)和angle(旋转角度)的对象
 */
export function getScreenOrientation(): ScreenOrientation {
  let orientation: string;
  let angle: number;
  // 获取屏幕方向信息
  if (window.screen?.orientation) {
    // 现代浏览器 API
    orientation = window.screen.orientation.type;
    angle = window.screen.orientation.angle;
  } else if (window.orientation !== undefined) {
    // 旧版 iOS Safari 和一些旧浏览器
    angle = window.orientation;
    orientation = angle === 0 || angle === 180 ? 'portrait' : 'landscape';
  } else {
    // 回退方案：通过窗口尺寸判断
    orientation = window.innerWidth > window.innerHeight ? 'landscape' : 'portrait';
    angle = orientation === 'landscape' ? 90 : 0;
  }

  return {
    orientation: orientation.includes('landscape') ? '横屏' : '竖屏',
    angle,
    isLandscape: orientation.includes('landscape'),
    isPortrait: orientation.includes('portrait'),
  };
}

// 获取某个元素的宽高
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function getElementSize(element: HTMLElement): { width: number; height: number } {
  // return {
  //   width: element.clientWidth,
  //   height: element.clientHeight,
  // };
  if (!element || element === document.body || element === document.documentElement) {
    return { width: window.innerWidth, height: window.innerHeight };
  }
  const rect = element.getBoundingClientRect();
  return { width: rect.width, height: rect.height };
}

export function isWeixin(): boolean {
  console.log('isWeixin===', navigator.userAgent);
  return /micromessenger/i.test(navigator.userAgent);
}

export function loadWxJsSdk(): Promise<any> {
  return new Promise((resolve, reject) => {
    if (window.wx) return resolve(window.wx);
    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = './jweixin.js';
    script.async = true;
    script.onload = () => resolve(window.wx);
    script.onerror = (err) => reject(err);
    document.head.appendChild(script);
  });
}

export function checkIsSafari() {
  const ua = navigator.userAgent;
  return (
    /Safari/.test(ua) &&
    !/Chrome/.test(ua) &&
    !/CriOS/.test(ua) &&
    !/Edge/.test(ua) &&
    !/Edg/.test(ua) &&
    !/OPR/.test(ua)
  );
}

export function isMobile(): boolean {
  console.log('navigator.userAgent===', navigator.userAgent);
  return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
}

export function isAndroid(): boolean {
  return /Android/i.test(navigator.userAgent);
}


export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export const parseCookie = (cookieStr: string) => {
  return cookieStr.split(';').reduce((acc, cur) => {
    const [key, value] = cur.split('=', 2);
    if (key && value !== undefined) {
      acc[key.trim()] = decodeURIComponent(value.trim());
    }
    return acc;
  }, {} as Record<string, string>);
}

export * from './util';