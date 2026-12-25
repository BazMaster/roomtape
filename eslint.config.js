import js from '@eslint/js';
import vue from 'eslint-plugin-vue';
import ts from 'typescript-eslint';

export default ts.config(
    { ignores: ['dist/', '.local/', 'node_modules/', 'test-results/', 'playwright-report/'] },
    js.configs.recommended,
    ...ts.configs.strict,
    ...vue.configs['flat/recommended'],
    {
        files: ['**/*.vue'],
        languageOptions: { parserOptions: { parser: ts.parser } },
    },
    {
        rules: {
            // TypeScript finds unknown names itself, also in Vue files.
            'no-undef': 'off',
            eqeqeq: 'error',
            // Index access is checked by noUncheckedIndexedAccess; "!" marks the places where the index is known.
            '@typescript-eslint/no-non-null-assertion': 'off',
            // Layout of templates is a matter of taste, not of correctness.
            'vue/html-indent': ['error', 4],
            'vue/max-attributes-per-line': 'off',
            'vue/singleline-html-element-content-newline': 'off',
            'vue/html-self-closing': 'off',
            'vue/require-default-prop': 'off',
        },
    },
    {
        // The core must stay plain calculations. tsconfig in src/core also hides the browser types from it.
        files: ['src/core/**/*.ts'],
        rules: {
            'no-restricted-imports': ['error', { patterns: ['vue', 'three', 'three/*', '../*'] }],
        },
    },
);
