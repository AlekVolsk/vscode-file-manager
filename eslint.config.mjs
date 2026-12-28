import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

const hostFiles = ['src/**/*.js', 'tests/**/*.cjs'];
const webviewFiles = ['media/**/*.js'];
const sourceFiles = [...hostFiles, ...webviewFiles];
const webviewClasses = [
    'AttributesForm', 'DialogView', 'DragController', 'FileManagerApp', 'Format', 'HelpView', 'I18n', 'IconResolver',
    'Keys', 'ListContextMenu', 'OperationsController', 'PanelView', 'ProgressView', 'PropertiesView', 'SvgIcons',
    'ToolbarView',
];

export default defineConfig([
    globalIgnores([
        '**/*',
        '!src/',
        '!src/**/',
        '!media/',
        '!media/**/',
        '!tests/',
        '!tests/**/',
        ...sourceFiles.map((pattern) => `!${pattern}`),
        '**/*.min.js',
    ]),

    { ...js.configs.recommended, files: sourceFiles },
    {
        files: hostFiles,
        languageOptions: { sourceType: 'commonjs', globals: globals.node },
    },
    {
        files: webviewFiles,
        languageOptions: {
            ecmaVersion: 'latest',
            sourceType: 'script',
            globals: {
                ...globals.es2027,
                ...globals.browser,
                ...Object.fromEntries(webviewClasses.map((className) => [className, 'readonly'])),
            },
        },
    },
    ...webviewClasses.map((className) => ({
        files: [`media/${className[0].toLowerCase()}${className.slice(1)}.js`],
        languageOptions: { globals: { [className]: 'off' } },
    })),
    {
        files: sourceFiles,
        rules: {
            curly: ['error', 'all'],
            'brace-style': ['error', '1tbs', { allowSingleLine: false }],
            'keyword-spacing': ['error', { before: true, after: true }],
            'padding-line-between-statements': [
                'error',
                { blankLine: 'always', prev: '*', next: ['if', 'switch', 'for', 'while', 'do'] },
                { blankLine: 'always', prev: ['if', 'switch', 'for', 'while', 'do'], next: '*' },
            ],
            indent: ['warn', 4],
            'linebreak-style': ['warn', 'unix'],
            quotes: ['warn', 'single', 'avoid-escape'],
            semi: ['warn', 'always'],
            eqeqeq: ['off'],
            'no-plusplus': ['off'],
            camelcase: ['warn'],
            'no-alert': ['error'],
            'no-console': ['error', { allow: ['clear', 'warn', 'error', 'trace'] }],
            'max-len': [
                'error',
                {
                    code: 120,
                    tabWidth: 4,
                    ignorePattern: 'data:image|^\\s*<.*>$',
                    ignoreRegExpLiterals: true,
                },
            ],
        },
    },
]);
