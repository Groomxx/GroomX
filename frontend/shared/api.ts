export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ?? (__DEV__ ? "http://192.168.29.28:3000" : "");
