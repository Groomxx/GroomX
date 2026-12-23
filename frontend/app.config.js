module.exports = ({ config }) => ({
  ...config,
  scheme: "groomx",
  android: {
    ...(config.android ?? {}),
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
  },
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
