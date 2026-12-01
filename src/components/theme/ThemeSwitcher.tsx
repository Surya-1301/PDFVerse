import { useEffect, useRef, useState } from "react";
import { Palette, Sun, Moon } from "lucide-react";
import { useTheme, type AccentName } from "./ThemeProvider";

const ACCENTS: {
  name: AccentName;
  label: string;
  color: string;
}[] = [
  { name: "violet", label: "Violet", color: "#8b5cf6" },
  { name: "sky", label: "Sky Blue", color: "#0ea5e9" },
  {
    name: "emerald",
    label: "Emerald",
    color: "#10b981",
  },
  { name: "amber", label: "Amber", color: "#f59e0b" },
  { name: "rose", label: "Rose", color: "#f43f5e" },
];

export default function ThemeSwitcher() {
  const { accent, mode, setAccent, toggleMode } =
    useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Close the popover on click-outside or Escape.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (
        ref.current &&
        !ref.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative flex items-center" ref={ref}>
      {/* Palette trigger */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Customize theme"
        aria-expanded={open}
        aria-haspopup="true"
        className="apple-press apple-glass-subtle inline-flex h-9 w-9 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
        style={{
          borderColor: "var(--glass-border)",
          background: "var(--accent-light)",
          color: "var(--accent)",
        }}
      >
        <Palette className="h-4.5 w-4.5" />
      </button>

      {/* Dropdown popover */}
      {open && (
        <div
          role="menu"
          aria-label="Theme options"
          className="apple-glass-elevated apple-pop-in absolute right-0 top-full z-50 mt-2.5 w-56 origin-top-right rounded-[20px] p-3.5"
        >
          {/* Accent colors */}
          <p
            className="px-1 pb-2.5 text-[11px] font-semibold uppercase tracking-[0.1em]"
            style={{ color: "var(--text-3)" }}
          >
            Accent Color
          </p>
          <div className="flex flex-wrap items-center gap-2.5 px-1">
            {ACCENTS.map((a) => (
              <button
                key={a.name}
                type="button"
                onClick={() => setAccent(a.name)}
                aria-label={`${a.label} theme`}
                aria-pressed={accent === a.name}
                className={`apple-press relative h-7 w-7 rounded-full ${
                  accent === a.name
                    ? "scale-110"
                    : "hover:scale-105"
                }`}
                style={{
                  background: a.color,
                  boxShadow:
                    accent === a.name
                      ? `0 0 0 2px var(--surface), 0 0 0 4px ${a.color}`
                      : "inset 0 1px 1px rgba(255,255,255,0.3)",
                }}
              >
                {accent === a.name && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="h-2 w-2 rounded-full bg-white shadow-sm" />
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Divider */}
          <div
            className="my-3.5 h-px w-full"
            style={{ background: "var(--glass-border)" }}
          />

          {/* Appearance */}
          <p
            className="px-1 pb-2 text-[11px] font-semibold uppercase tracking-[0.1em]"
            style={{ color: "var(--text-3)" }}
          >
            Appearance
          </p>
          <button
            type="button"
            onClick={toggleMode}
            className="apple-press apple-btn-secondary flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
          >
            {mode === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
            {mode === "dark" ? "Light Mode" : "Dark Mode"}
          </button>
        </div>
      )}
    </div>
  );
}
