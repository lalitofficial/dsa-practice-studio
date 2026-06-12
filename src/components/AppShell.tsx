import { useEffect, useState, type ReactNode } from "react";
import { NavLink, Link } from "react-router-dom";
import { UserButton } from "@clerk/react";
import { useTheme } from "../lib/theme";
import { CommandPalette } from "./CommandPalette";

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3-3" strokeLinecap="round" />
    </svg>
  );
}

function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <path d="M3 10.5 12 3l9 7.5M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function StarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <path d="m12 3 2.7 5.5 6 .9-4.3 4.2 1 6L12 17l-5.4 2.8 1-6L3.3 9.4l6-.9L12 3Z" strokeLinejoin="round" />
    </svg>
  );
}
function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" strokeLinecap="round" />
    </svg>
  );
}
function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="size-5" stroke="currentColor" strokeWidth="1.8">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" strokeLinejoin="round" />
    </svg>
  );
}

function deskClass({ isActive }: { isActive: boolean }) {
  return `grid size-8 place-items-center rounded-lg transition-colors ${
    isActive
      ? "bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
      : "text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
  }`;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { isDark, toggle } = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 overflow-hidden">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/80 backdrop-blur dark:border-slate-800 dark:bg-slate-950/80 shrink-0">
        <div className="relative flex h-12 items-center gap-1 px-3">
          <Link
            to="/"
            className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500 font-semibold text-white"
            title="DSA Mastery — Home"
          >
            ⌘
          </Link>

          <nav className="ml-1 hidden items-center gap-0.5 sm:flex">
            <NavLink to="/" end className={deskClass} title="Home">
              <HomeIcon />
            </NavLink>
            <NavLink to="/revision" className={deskClass} title="Revision">
              <StarIcon />
            </NavLink>
          </nav>

          {/* Contextual slot: ProblemView portals "Problem List / prev / next / shuffle" here */}
          <div id="topbar-left" className="ml-1 flex min-w-0 items-center gap-0.5" />

          {/* Contextual slot: ProblemView portals Run / Submit here (LeetCode-style center) */}
          <div
            id="topbar-center"
            className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1.5 sm:flex"
          />

          <div className="ml-auto flex items-center gap-1.5">
            <button
              onClick={() => setPaletteOpen(true)}
              className="hidden h-8 items-center gap-2 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-400 hover:bg-slate-100 lg:flex dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <SearchIcon />
              <span>Search</span>
              <kbd className="rounded bg-slate-100 px-1 text-xs dark:bg-slate-800">⌘K</kbd>
            </button>
            <button
              onClick={() => setPaletteOpen(true)}
              className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Search"
              title="Search (⌘K)"
            >
              <SearchIcon />
            </button>
            <button
              onClick={toggle}
              className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
              title="Toggle theme"
            >
              {isDark ? <SunIcon /> : <MoonIcon />}
            </button>
            <UserButton />
          </div>
        </div>
      </header>

      <main className="flex-1 min-h-0 overflow-y-auto w-full">{children}</main>

      {/* Mobile bottom navigation */}
      <nav className="shrink-0 h-14 grid grid-cols-2 border-t border-slate-200 bg-white/95 backdrop-blur sm:hidden dark:border-slate-800 dark:bg-slate-950/95">
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-xs ${
              isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-500 dark:text-slate-400"
            }`
          }
        >
          <HomeIcon /> Home
        </NavLink>
        <NavLink
          to="/revision"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-0.5 text-xs ${
              isActive ? "text-indigo-600 dark:text-indigo-400" : "text-slate-500 dark:text-slate-400"
            }`
          }
        >
          <StarIcon /> Revision
        </NavLink>
      </nav>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
