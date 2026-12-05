import type { Config } from 'tailwindcss';

// Dark mode is driven by a `dark` class on <html> (toggled in ThemeProvider),
// with a media fallback for first paint.
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Semantic account colors reused by the <AccountBadge>.
        personal: '#2563eb',
        university: '#7c3aed',
      },
    },
  },
  plugins: [],
} satisfies Config;
