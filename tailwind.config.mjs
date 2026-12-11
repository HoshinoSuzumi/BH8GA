/** @type {import('tailwindcss').Config} */
const config = {
  theme: {
    extend: {
      colors: {
        primary: {
          50: "#F0F4FF",
          100: "#F0F4FF",
          200: "#D9E6FF",
          300: "#A6C1FF",
          400: "#598BFF",
          500: "#3366FF",
          600: "#274BDB",
          700: "#1A34B8",
          800: "#102694",
          900: "#091A7A",
          DEFAULT: "#598BFF",
          foreground: "#FFFFFF",
        },
      },
      container: {
        center: true,
      },
    },
  },
};

export default config;
