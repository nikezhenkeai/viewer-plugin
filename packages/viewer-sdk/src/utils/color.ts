export interface HslColor {
  /** 色相 0~360 */
  h: number;
  /** 饱和度 0~1 */
  s: number;
  /** 亮度 0~1 */
  l: number;
}

export class ColorUtils {
  // 解析颜色整数
  static parseColorInt(colorInt: number) {
    return {
      r: (colorInt >> 24) & 0xff,
      g: (colorInt >> 16) & 0xff,
      b: (colorInt >> 8) & 0xff,
      a: colorInt & 0xff,
    };
  }

  // 转换为十六进制
  static toHex(colorInt: number) {
    const { r, g, b, a } = this.parseColorInt(colorInt);
    return `${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}${a.toString(16).padStart(2, '0')}`;
  }

  /**
   * 将 0xRRGGBB 整数转换为 HSL
   * @param rgb 0xRRGGBB 格式的颜色整数
   * @returns { h: 0~360, s: 0~1, l: 0~1 }
   */
  static rgbIntToHsl(rgb: number): HslColor {
    const r = ((rgb >> 16) & 0xff) / 255;
    const g = ((rgb >> 8) & 0xff) / 255;
    const b = (rgb & 0xff) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return { h: 0, s: 0, l };
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h = 0;
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
    return { h: h * 360, s, l };
  }

  /**
   * 将 HSL 转换为 0xRRGGBB 整数
   * @param h 色相 0~360
   * @param s 饱和度 0~1
   * @param l 亮度 0~1
   * @returns 0xRRGGBB 格式的颜色整数
   */
  static hslToRgbInt(h: number, s: number, l: number): number {
    h = ((h % 360) + 360) % 360;
    s = Math.max(0, Math.min(1, s));
    l = Math.max(0, Math.min(1, l));
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) {
      r = c;
      g = x;
    } else if (h < 120) {
      r = x;
      g = c;
    } else if (h < 180) {
      g = c;
      b = x;
    } else if (h < 240) {
      g = x;
      b = c;
    } else if (h < 300) {
      r = x;
      b = c;
    } else {
      r = c;
      b = x;
    }
    const ri = Math.round((r + m) * 255);
    const gi = Math.round((g + m) * 255);
    const bi = Math.round((b + m) * 255);
    return (ri << 16) | (gi << 8) | bi;
  }
}
