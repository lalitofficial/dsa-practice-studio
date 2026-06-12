// Clerk `appearance` built from the app palette (Tailwind slate + indigo),
// so the UserButton popover, sign-in/up modals, and profile pages match the
// active theme. Wired reactively in main.tsx via useTheme().

const slate = {
  100: "#f1f5f9",
  400: "#94a3b8",
  500: "#64748b",
  700: "#334155",
  800: "#1e293b",
  900: "#0f172a",
  950: "#020617",
};

export function clerkAppearance(isDark: boolean) {
  return {
    variables: {
      colorPrimary: "#6366f1", // indigo-500, same as the app's primary actions
      colorPrimaryForeground: "#ffffff",
      colorDanger: "#f43f5e",
      colorSuccess: "#10b981",
      borderRadius: "0.625rem",
      fontFamily: "inherit",
      ...(isDark
        ? {
            colorBackground: slate[900],
            colorForeground: slate[100],
            colorMutedForeground: slate[400],
            colorNeutral: slate[100],
            colorInput: slate[950],
            colorInputForeground: slate[100],
            colorBorder: slate[700],
            colorRing: "#818cf8",
            colorModalBackdrop: "rgb(2 6 23 / 0.65)",
          }
        : {
            colorMutedForeground: slate[500],
          }),
    },
    elements: {
      // Match the size-8 controls in the slim topbar.
      userButtonAvatarBox: "size-8",
      card: isDark ? "border border-slate-800 shadow-2xl" : "border border-slate-200 shadow-xl",
      userButtonPopoverCard: isDark
        ? "border border-slate-800 shadow-2xl"
        : "border border-slate-200 shadow-xl",
    },
  };
}
