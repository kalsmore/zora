// Tailwind v4 runs only where it is imported (app/fernly/fernly.css); every other stylesheet passes through unchanged.
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
