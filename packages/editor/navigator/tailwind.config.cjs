/**
 * @changelog
 * | 版本   | 变更说明                              | 关联                |
 * | v1.0.0 | 初始实现：编辑器导航页 Tailwind 配置 | REQ: feat-navigator |
 * /@changelog
 *
 * @author DannyCheung
 */
const animate = require('tailwindcss-animate');

module.exports = {
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['PingFang SC', 'Microsoft YaHei', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        navigator: {
          blue: '#2F54EB',
          deep: '#1D39C4',
          soft: '#597EF7',
          background: '#F7F9FC',
          panel: '#FFFFFF',
          muted: '#EEF1F6',
        },
      },
      boxShadow: {
        glass: '0 20px 60px rgba(31, 41, 55, 0.12)',
        card: '0 12px 32px rgba(47, 84, 235, 0.10)',
      },
    },
  },
  plugins: [animate],
};
