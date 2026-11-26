import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export type ThemeMode = "light" | "dark";

export type AppColors = {
  mode: ThemeMode;
  background: string;
  surface: string;
  card: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  line: string;
  pressed: string;
};

const light: AppColors = {
  mode: "light",
  background: "#FFFFFF",
  surface: "#F3EFE8",
  card: "#F7F4EF",
  text: "#1C1917",
  muted: "#6B6560",
  accent: "#1F6B4A",
  accentText: "#FFFFFF",
  line: "#D9D3CB",
  pressed: "#E7F3EC",
};

const dark: AppColors = {
  mode: "dark",
  background: "#12110F",
  surface: "#24221E",
  card: "#1C1A17",
  text: "#F4F0E8",
  muted: "#A39C93",
  accent: "#C6A15B",
  accentText: "#1C1917",
  line: "#3A362F",
  pressed: "#2A2824",
};

type ThemeValue = {
  colors: AppColors;
  toggle: () => void;
};

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>("light");
  const value = useMemo<ThemeValue>(
    () => ({
      colors: mode === "light" ? light : dark,
      toggle: () => setMode((current) => (current === "light" ? "dark" : "light")),
    }),
    [mode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return value;
}
