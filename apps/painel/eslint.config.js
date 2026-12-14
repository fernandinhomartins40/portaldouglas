import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import raiz from '../../eslint.config.js';

export default [
  ...raiz,
  { languageOptions: { globals: { ...globals.browser } } },
  { plugins: { 'react-hooks': reactHooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' } },
];
