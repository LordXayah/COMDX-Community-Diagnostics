// Run `npm run css` after adding or changing classes; the built frontend/css/tailwind.css is committed.
export default {
  content: ["./frontend/*.html", "./frontend/js/**/*.js", "./backend/db/seed.js"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "sans-serif"],
        display: ["Plus Jakarta Sans", "sans-serif"]
      },
      colors: {
        medical: {
          50: "#f0fdfa",
          100: "#ccfbf1",
          200: "#99f6e4",
          500: "#14b8a6",
          600: "#0d9488",
          700: "#0f766e",
          800: "#115e59",
          900: "#134e4a"
        }
      }
    }
  }
};
