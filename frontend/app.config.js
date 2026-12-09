module.exports = ({ config }) => ({
  ...config,
  scheme: "groomx",
  plugins: [
    ...(config.plugins ?? []),
    "expo-font",
    [
      "expo-image-picker",
      {
        photosPermission: "Allow GroomX partners to select photos for their shops.",
      },
    ],
  ],
});
