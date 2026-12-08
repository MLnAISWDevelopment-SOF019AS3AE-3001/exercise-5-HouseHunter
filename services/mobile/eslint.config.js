const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const publicClass = require("./eslint-rules/public-class");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["ios/*", "android/*"] },
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    plugins: { mobile: { rules: { "public-class": publicClass } } },
    rules: { "mobile/public-class": "error" },
  },
]);
