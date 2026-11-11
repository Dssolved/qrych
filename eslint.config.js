// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

// Project rules from CLAUDE.md, checked by lint so they don't rest on memory and review.
// A deliberate exception: `// eslint-disable-next-line <rule> -- why` right above the line.
const touchables = ['Pressable', 'TouchableOpacity', 'TouchableHighlight', 'TouchableWithoutFeedback'];
const projectSyntax = [
  {
    selector: "CallExpression[callee.object.name='router'][callee.property.name='push']",
    message: 'Переходы — через openScreen (src/lib/nav.ts): он гасит двойные тапы.',
  },
  {
    selector: 'Literal[value=/^(#[0-9a-fA-F]{3,8}|rgba?\\(|hsla?\\()/]',
    message: 'Цвета — из палитры (usePalette / makeStyles), не строкой.',
  },
  {
    selector: "Property[key.name='fontSize'] > Literal",
    message: 'Размер текста — из шкалы (makeStyles((c, t) => …)), не числом.',
  },
];

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'drizzle/*'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'react-native',
              importNames: touchables,
              message: 'Нажатия — через Tap (src/components/Tap.tsx).',
            },
          ],
        },
      ],
      'no-restricted-syntax': ['error', ...projectSyntax],
    },
  },
  // where the rules themselves live: Tap wraps Pressable, openScreen wraps router.push,
  // the palette and the type scale are the numbers and colors everything else takes
  { files: ['src/components/Tap.tsx'], rules: { 'no-restricted-imports': 'off' } },
  { files: ['src/lib/nav.ts', 'src/lib/theme.ts', 'src/lib/palette*.ts', 'src/theme/**'], rules: { 'no-restricted-syntax': 'off' } },
]);
