// Tailwind v4 runs only where a stylesheet imports it; no page does now, so every stylesheet passes through unchanged.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
