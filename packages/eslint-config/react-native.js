/** @type {import("eslint").Linter.Config} */
module.exports = {
  extends: ['./index.js'],
  env: { 'react-native/react-native': true },
  plugins: ['react', 'react-hooks'],
  rules: {
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
  },
  settings: { react: { version: 'detect' } },
};
