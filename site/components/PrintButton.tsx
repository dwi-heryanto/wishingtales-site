"use client";

import { useEffect, useState } from "react";

/** Renders the real print button only after hydration; without JS the hint stays. */
export function PrintButton({ label = "Print" }: { label?: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) {
    return <span className="print-page__hint">To print, use your browser’s Print command.</span>;
  }
  return (
    <button type="button" className="btn btn--primary" onClick={() => window.print()}>
      {label}
    </button>
  );
}
