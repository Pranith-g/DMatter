import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Shell } from "@/ui/Shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dark Matter",
  description: "A live map of the code nobody on your team understands.",
};

export const viewport: Viewport = { themeColor: "#040507", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
