import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Trip Vote",
  description: "Plan a group trip everyone can afford and make.",
  robots: { index: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#18191b" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body><div className="page">{children}</div></body>
    </html>
  );
}
