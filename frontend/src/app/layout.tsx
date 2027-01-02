import { connection } from "next/server";
import { Suspense } from "react";
import type { Metadata } from "next";
import { Instrument_Serif, Inter, JetBrains_Mono } from "next/font/google";
import { AuthProvider } from "@/components/AuthContext";
import { MotionProvider } from "@/components/MotionProvider";
import { NoetrixPageLoader } from "@/components/NoetrixPageLoader";
import "./globals.css";
import "./studio.css";
import "./studio-shell.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Noetrix — Automated Data Analytics & AutoML",
  description:
    "Multi-agent platform that automates data profiling, cleaning, EDA, statistical analysis, visualization, insights, and intent-driven AutoML.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await connection();
  return (
    <html
      lang="en"
      className={`${inter.variable} ${instrumentSerif.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-[#160f14] text-[#fff5e9] antialiased selection:bg-[#ffac88] selection:text-[#241114]">
        <MotionProvider>
          <AuthProvider>
            <Suspense fallback={null}>
              <NoetrixPageLoader />
            </Suspense>
            {children}
          </AuthProvider>
        </MotionProvider>
      </body>
    </html>
  );
}
