export const APP_COLORS = {
  action: "#0A84FF",
  background: "#EAF2FF",
  surface: "#FFFFFF",
  surfaceAccent: "#DFEBFF",
  userBubble: "#0A84FF",
  userBubbleAccent: "#0069D9",
  heading: "#143A56",
  text: "#35556E",
  muted: "#4D6F87",
  eyebrow: "#2867A0",
  onBlue: "#FFFFFF",
  error: "#8D201B",
  status: "#0066CC",
} as const;

export const DARK_APP_COLORS = {
  action: "#4DA3FF",
  background: "#101820",
  surface: "#1C2833",
  surfaceAccent: "#26394A",
  userBubble: "#0A84FF",
  userBubbleAccent: "#0069D9",
  heading: "#F2F7FB",
  text: "#CFDDE7",
  muted: "#AFC1CE",
  eyebrow: "#79B8F3",
  onBlue: "#FFFFFF",
  error: "#FFB4AB",
  status: "#79B8F3",
} as const;

export type AppColors = Record<keyof typeof APP_COLORS, string>;

export function getAppColors(
  colorScheme: "light" | "dark" | null | undefined,
): AppColors {
  return colorScheme === "dark" ? DARK_APP_COLORS : APP_COLORS;
}

export const PRIMARY_ACTION_COLOR = APP_COLORS.action;
