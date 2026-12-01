"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

type FAQItem = {
  question: string;
  answer: string;
};

type ToolFAQProps = {
  items: FAQItem[];
  title?: string;
  subtitle?: string;
};

function FAQItemComponent({ item, index }: { item: FAQItem; index: number }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="apple-card group overflow-hidden rounded-[20px]">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="apple-press flex w-full items-center justify-between gap-4 px-6 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2"
        style={{
          color: "var(--text-1)",
          background: "transparent",
        }}
        aria-expanded={isOpen}
      >
        <span className="pr-8 text-base font-semibold tracking-tight">{item.question}</span>
        <ChevronDown
          className="h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-300 ease-[var(--ease-spring)]"
          style={{ transform: isOpen ? "rotate(180deg)" : "rotate(0deg)" }}
          aria-hidden="true"
        />
      </button>
      <div
        className="overflow-hidden transition-all duration-300 ease-[var(--ease-spring)]"
        style={{
          maxHeight: isOpen ? "500px" : "0px",
          opacity: isOpen ? 1 : 0,
        }}
      >
        <div className="border-t px-6 pb-5 pt-4" style={{ borderColor: "var(--glass-border)" }}>
          <p className="text-sm leading-7" style={{ color: "var(--text-2)" }}>
            {item.answer}
          </p>
        </div>
      </div>
    </div>
  );
}

export function ToolFAQ({ items, title = "Frequently asked questions", subtitle = "" }: ToolFAQProps) {
  if (!items.length) return null;

  return (
    <section className="mx-auto mt-15 w-full max-w-6xl">
      <div className="mx-auto max-w-3xl text-center">
        <p
          className="text-xs font-bold uppercase tracking-[0.35em] sm:text-sm"
          style={{ color: 'var(--text-3)' }}
        >
          FAQ
        </p>
        <h2
          className="mt-3 text-3xl font-bold tracking-tight whitespace-nowrap sm:whitespace-normal sm:text-4xl lg:text-5xl"
          style={{ color: 'var(--text-1)' }}
        >
          {title}
        </h2>
        {subtitle ? (
          <p className="mx-auto mt-4 text-sm leading-6 sm:text-base" style={{ color: 'var(--text-2)' }}>
            {subtitle}
          </p>
        ) : null}
      </div>
      <div className="mt-10 grid gap-4">
        {items.map((item, index) => (
          <FAQItemComponent key={index} item={item} index={index} />
        ))}
      </div>
    </section>
  );
}