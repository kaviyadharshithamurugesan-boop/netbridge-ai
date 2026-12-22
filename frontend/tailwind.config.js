/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cream: '#FAF6EE',
        beige: '#EFE6D5',
        sage: {
          50: '#F2F7F2',
          100: '#E3EFE4',
          200: '#C7E2CC',
          300: '#A3CCA9',
          400: '#7A9E7E',
          500: '#5D8463',
          600: '#47684C',
          700: '#35503A',
        },
        teal: {
          soft: '#5E9894',
          muted: '#3E7B78',
          deep: '#2B5B58',
        },
        coral: {
          soft: '#FBEAE5',
          DEFAULT: '#D96B52',
          deep: '#B84B34',
        },
        ink: {
          DEFAULT: '#23332C',
          soft: '#4B5E55',
          muted: '#73857C',
        },
      },
      fontFamily: {
        display: ['Fraunces', 'Georgia', 'serif'],
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 10px 30px -12px rgba(43, 74, 58, 0.10)',
        card: '0 4px 20px -4px rgba(43, 74, 58, 0.08), 0 1px 3px rgba(43, 74, 58, 0.04)',
        float: '0 20px 44px -16px rgba(43, 74, 58, 0.16)',
        sos: '0 12px 32px -6px rgba(217, 107, 82, 0.45)',
      },
    },
  },
  plugins: [],
};
