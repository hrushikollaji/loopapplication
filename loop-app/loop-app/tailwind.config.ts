import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0f5ff",
          100: "#dbe6ff",
          500: "#3d5afe",
          600: "#2f45d0",
          700: "#25379f",
        },
      },
    },
  },
  plugins: [],
};
export default config;
