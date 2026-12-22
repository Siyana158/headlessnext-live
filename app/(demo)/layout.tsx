import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./demo.css";

export const metadata: Metadata = {
  title: "Speed demo: one WordPress site, served two ways",
  description: "Load the same WordPress page from WordPress and from Next.js, side by side, and measure the wait.",
  robots: { index: false, follow: false },
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%234f46e5'/%3E%3Cpath d='M8 11h16M8 21h6' stroke='white' stroke-width='4' stroke-linecap='round'/%3E%3C/svg%3E",
  },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function DemoLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
