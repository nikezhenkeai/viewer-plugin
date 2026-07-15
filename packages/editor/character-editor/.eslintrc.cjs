/**
 * @changelog
 * - v1.1.0 调整：关闭 ESLint 中 Prettier 开发提示输出（chalk/chalk）
 * - v1.0.0 初始实现：character-editor ESLint 配置
 * - 关联：REQ feat-character-editor，TECH stage-1-ui-shell
 * /@changelog
 *
 * @author DannyCheung
 */
module.exports = {
  root: true,
  env: {
    browser: true,
    es2022: true,
    node: true,
  },
  extends: [
    '@tencent/eslint-config-tencent',
    '@tencent/eslint-config-tencent/ts',
    'plugin:vue/vue3-recommended',
    '@tencent/eslint-config-tencent/prettier',
  ],
  parser: 'vue-eslint-parser',
  parserOptions: {
    parser: '@typescript-eslint/parser',
    ecmaVersion: 2022,
    sourceType: 'module',
    project: './tsconfig.json',
    tsconfigRootDir: __dirname,
    extraFileExtensions: ['.vue'],
  },
  plugins: ['vue'],
  rules: {
    'no-alert': 'off',
    'no-console': 'off',
    'chalk/chalk': 'off',
    'prettier/prettier': 'off',
    'vue/multi-word-component-names': 'off',
    'vue/html-self-closing': 'off',
    'vue/html-closing-bracket-spacing': 'off',
    'vue/max-attributes-per-line': 'off',
    'vue/first-attribute-linebreak': 'off',
    'vue/html-closing-bracket-newline': 'off',
    'vue/html-indent': 'off',
    'vue/singleline-html-element-content-newline': 'off',
    '@typescript-eslint/naming-convention': 'off',
  },
};
