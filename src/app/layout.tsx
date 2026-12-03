import type { Metadata } from "next";
import { Outfit, Geist, Geist_Mono } from "next/font/google";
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
  title: "Focus Center — Không gian cá nhân",
  description:
    "Không gian tập trung cá nhân tối giản: nhiệm vụ theo ngày, lịch tuần, ghi chú, YouTube, Pomodoro, nông trại Đại-01 và trợ lý AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`dark ${outfit.variable} ${geist.variable} ${geistMono.variable}`}
    >
      <body className="bg-dark-surface-container-lowest text-dark-on-surface font-body antialiased selection:bg-dark-primary selection:text-dark-on-primary">
        {children}
      </body>
    </html>
  );
}
