import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['node_modules/**', 'public/**'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
