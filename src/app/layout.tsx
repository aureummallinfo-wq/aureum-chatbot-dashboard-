import type { Metadata } from "next";
import { ToastProvider } from "@/components/toast";
import { CommandPalette } from "@/components/command-palette";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aureum AI Platform Control Center",
  description: "Multi-level conversation AI, channel, CRM, and governance dashboard for Aureum.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <a className="skipLink" href="#main-content">Skip to main content</a>
        <ToastProvider>
          <CommandPalette />
          {children}
        </ToastProvider>
      </body>
    </html>
  );
}


