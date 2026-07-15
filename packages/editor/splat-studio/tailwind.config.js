/**
 * @changelog
 * | 版本   | 变更说明                                                                                | 关联                                |
 * | v1.0.0 | 初始实现：从 h5/tailwind.config.js 完整复制 theme.extend，仅修改 content 路径           | REQ: splat-studio-extract-to-editor |
 * /@changelog
 *
 * @author v_djlzhou
 */

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      colors: {
        bg: {
          base: 'var(--color-bg-base)',
          panel: 'var(--color-bg-panel)',
          'panel-alt': 'var(--color-bg-panel-alt)',
          hover: 'var(--color-bg-hover)',
          active: 'var(--color-bg-active)',
          elevated: 'var(--color-bg-elevated)',
        },
        border: {
          DEFAULT: 'var(--color-border)',
          strong: 'var(--color-border-strong)',
        },
        divider: 'var(--color-divider)',
        text: {
          primary: 'var(--color-text-primary)',
          secondary: 'var(--color-text-secondary)',
          muted: 'var(--color-text-muted)',
          subtle: 'var(--color-text-subtle)',
        },
        accent: {
          DEFAULT: 'var(--color-accent)',
          hover: 'var(--color-accent-hover)',
          muted: 'var(--color-accent-muted)',
          strong: 'var(--color-accent-strong)',
        },
        success: 'var(--color-success)',
        warning: 'var(--color-warning)',
        danger: 'var(--color-danger)',
        type: {
          floor: 'var(--color-type-floor)',
          prop: 'var(--color-type-prop)',
        },
      },
      fontSize: {
        '2xs': '11px',
        xs: '12px',
        sm: '13px',
        base: '14px',
        lg: '16px',
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
      },
      boxShadow: {
        panel: 'var(--shadow-panel)',
        toolbar: 'var(--shadow-toolbar)',
        dropdown: 'var(--shadow-dropdown)',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', '-apple-system', 'Noto Sans SC', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'Courier New', 'monospace'],
      },
    },
  },
  plugins: [],
};
