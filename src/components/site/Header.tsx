import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import ThemeSwitcher from "@/components/theme/ThemeSwitcher";
import ToolSearchModal from "@/components/site/ToolSearchModal";
import { isNative, openExternal } from "@/lib/native";

export default function Header() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [nativeApp, setNativeApp] = useState(false);

  useEffect(() => {
    setNativeApp(isNative());
  }, []);

  // Cmd+K / Ctrl+K Spotlight shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header
        className="sticky top-0 z-50 border-b backdrop-blur-2xl backdrop-saturate-[180%] transition-colors duration-300"
        style={{
          background:
            "color-mix(in srgb, var(--accent) 4%, color-mix(in srgb, var(--bg) 82%, transparent))",
          borderColor: "color-mix(in srgb, var(--accent) 10%, var(--glass-border))",
        }}
      >
        <div
          className={`mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8 ${
            nativeApp ? "h-14" : "h-16"
          }`}
        >
          <Link
            to="/"
            className="apple-press group inline-flex items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
            aria-label="PDFVerse Home"
          >
            {nativeApp ? (
              <>
                <img
                  src="/resources/icon.png"
                  alt="PDFVerse"
                  className="h-9 w-9 rounded-xl object-cover shadow-sm"
                />
                <span
                  className="text-base font-bold tracking-tight"
                  style={{ color: "var(--text-1)" }}
                >
                  PDFVerse
                </span>
              </>
            ) : (
              <>
                <img
                  src="/logo.png"
                  alt="PDFVerse"
                  className="h-20 w-20 rounded-xl object-contain logo-dark"
                />
                <img
                  src="/logo-light.png"
                  alt="PDFVerse"
                  className="h-20 w-20 rounded-xl object-contain logo-light"
                />
              </>
            )}
          </Link>

          <div className="ml-auto flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={() => setSearchOpen(true)}
              className="apple-press apple-glass-subtle search-trigger group flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
              style={{ color: "var(--text-1)" }}
              aria-label="Search tools"
            >
              <Search size={15} style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline" style={{ color: "var(--text-2)" }}>
                Search tools…
              </span>
              <kbd
                className="hidden rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide sm:inline-block"
                style={{
                  borderColor: "var(--glass-border)",
                  color: "var(--text-3)",
                  background: "color-mix(in srgb, var(--text-1) 4%, transparent)",
                }}
              >
                ⌘K
              </kbd>
            </button>
            <ThemeSwitcher />
            <a
              href="https://toolversee.pages.dev/"
              onClick={(event) => {
                event.preventDefault();
                void openExternal("https://toolversee.pages.dev/");
              }}
              rel="noopener noreferrer"
              className="apple-press apple-glass-subtle shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
              style={{ color: "var(--header-accent-link)" }}
            >
              Try Toolverse
              <span className="ml-1" aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </header>
      <ToolSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
