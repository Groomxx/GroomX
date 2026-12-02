module.exports = ({ config }) => ({
  ...config,
  plugins: [...(config.plugins ?? []), "expo-font"],
});
