import type { Metadata } from "next";
import { Cormorant_Garamond, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const displaySerif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
});

const uiSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "VowSync — 24-Hour Express Wedding Content Delivery",
  description:
    "Zero-compression 4K vertical wedding gallery and field delivery platform for Wedding Content Creators.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${displaySerif.variable} ${uiSans.variable}`}>
      <body className="font-[family-name:var(--font-sans)] antialiased selection:bg-[#A67C52]/20">
        {children}
      </body>
    </html>
  );
}
