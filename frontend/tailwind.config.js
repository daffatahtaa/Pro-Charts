/** @type {import('tailwindcss').Config} */
// Colour names are tokens: src/index.css gives each theme its values.
const names = [
  'canvas', 'panel', 'surface', 'grid', 'line', 'line-strong', 'fg', 'soft', 'muted', 'strong',
  'accent', 'accent-hover', 'up', 'up-hover', 'down', 'down-hover', 'warn', 'warn-hover',
];

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: Object.fromEntries(names.map((name) => [name, `rgb(var(--c-${name}) / <alpha-value>)`])),
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"Trebuchet MS"',
          'Roboto',
          'Ubuntu',
          'sans-serif',
        ],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        tv: '0 8px 24px rgb(0 0 0 / var(--shadow-alpha))',
      },
    },
  },
  plugins: [],
};
