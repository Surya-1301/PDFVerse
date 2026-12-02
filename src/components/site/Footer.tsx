import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, Download, FileText, Flag, Mail, ShieldCheck } from "lucide-react";
import { isNative, openExternal } from "@/lib/native";

const DOWNLOAD_URL = "https://downloadpdfverse.dpdns.org/";

const footerLinks = [
  { label: "Blog", href: "/blog" as const, icon: BookOpen },
  { label: "Privacy", href: "/privacy" as const, icon: ShieldCheck },
  { label: "Terms", href: "/terms" as const, icon: FileText },
  { label: "Contact", href: "/contact" as const, icon: Mail },
  { label: "Abuse", href: "/report-abuse" as const, icon: Flag },
  { label: "Download app", href: DOWNLOAD_URL, icon: Download, external: true as const },
];

export default function Footer() {
  const [nativeApp, setNativeApp] = useState(false);

  useEffect(() => {
    setNativeApp(isNative());
  }, []);

  const visibleLinks = nativeApp
    ? footerLinks.filter((item) => item.label !== "Download app")
    : footerLinks;

  return (
    <footer
      className="border-t backdrop-blur-xl"
      style={{
        background: "color-mix(in srgb, var(--accent) 4%, var(--bg))",
        borderColor: "color-mix(in srgb, var(--accent) 10%, var(--glass-border))",
      }}
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Brand */}
          <div>
            <Link
              to="/"
              className="apple-press inline-flex items-center gap-3 text-base font-semibold tracking-tight"
              style={{ color: "var(--text-1)" }}
            >
              <span>PDFVerse</span>
            </Link>

            <p className="mt-1 text-xs" style={{ color: "var(--text-3)" }}>
              © {new Date().getFullYear()} PDFVerse. All rights reserved.
            </p>
          </div>

          {/* Footer Navigation */}
          <nav
            aria-label="Footer navigation"
            className={
              nativeApp
                ? "flex w-full flex-nowrap items-center justify-between gap-1 sm:w-auto sm:gap-x-5"
                : "grid w-full grid-cols-3 justify-items-start gap-x-2 gap-y-2.5 sm:flex sm:w-auto sm:items-center sm:justify-between sm:gap-x-5 sm:gap-y-0"
            }
          >
            {visibleLinks.map((item) => {
              const Icon = item.icon;
              const className = nativeApp
                ? "apple-press group inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-1 py-1 text-[11px] font-bold transition-colors hover:bg-white/[0.06] sm:gap-2 sm:px-2.5 sm:text-sm"
                : "apple-press group inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-1.5 py-1 text-xs font-medium transition-colors hover:bg-white/[0.06] sm:gap-2 sm:px-2.5 sm:text-sm";
              const style = { color: nativeApp ? "var(--text-1)" : "var(--text-2)" };
              const content = (
                <>
                  <Icon
                    className={
                      nativeApp
                        ? "h-3 w-3 shrink-0 opacity-75 transition-opacity group-hover:opacity-100 sm:h-4 sm:w-4"
                        : "h-3.5 w-3.5 shrink-0 opacity-75 transition-opacity group-hover:opacity-100 sm:h-4 sm:w-4"
                    }
                  />
                  <span className="transition-colors group-hover:text-[var(--text-1)]">{item.label}</span>
                </>
              );

              return "external" in item && item.external ? (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(event) => {
                    event.preventDefault();
                    void openExternal(item.href);
                  }}
                  rel="noopener noreferrer"
                  className={className}
                  style={style}
                >
                  {content}
                </a>
              ) : (
                <Link
                  key={item.href}
                  to={item.href}
                  className={className}
                  style={style}
                >
                  {content}
                </Link>
              );
            })}
          </nav>
        </div>
      </div>
    </footer>
  );
}
