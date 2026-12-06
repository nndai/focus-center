import type { Metadata } from "next";
import { Outfit, Geist, Geist_Mono } from "next/font/google";
import { BOOTSTRAP_PRELOAD_SCRIPT } from "@/lib/bootstrap";
import { THEME_INIT_SCRIPT } from "@/lib/theme";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin", "latin-ext"],
  weight: ["600", "700"],
  variable: "--font-outfit",
});

const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-geist-mono",
});

export const metadata: Metadata = {
  title: "Focus Center — Personal Workspace",
  description:
    "Minimalist personal focus workspace: daily tasks, weekly calendar, notes, YouTube, Pomodoro, and AI assistant.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`dark ${outfit.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: BOOTSTRAP_PRELOAD_SCRIPT }} />
      </head>
      <body className="bg-dark-surface-container-lowest text-dark-on-surface font-body antialiased selection:bg-dark-primary selection:text-dark-on-primary">
        {children}
      </body>
    </html>
  );
}
