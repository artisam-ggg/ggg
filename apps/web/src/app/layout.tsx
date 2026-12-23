import type { Metadata } from "next";
import "./globals.css";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";
import { AnalyticsConsent } from "@/components/analytics/AnalyticsConsent";
import { MobileWalletPrompt } from "@/components/tournament/MobileWalletPrompt";
import { AuthFeedbackProvider } from "@/components/auth/AuthFeedbackProvider";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  // Each page sets its own title; "%s" is replaced with it (WCAG 2.4.2).
  title: { default: "GGG — Good Game Guild", template: "%s — GGG" },
  description: "Trustless tournament prize-escrow protocol on Stellar Soroban.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={cn("dark", "font-sans", geist.variable)}>
      {/* A column so each page fills the space between the header and footer. */}
      <body className="flex min-h-svh flex-col bg-background text-on-surface antialiased">
        <AuthFeedbackProvider>
          <SiteHeader />
          <div className="flex flex-1 flex-col">{children}</div>
          <SiteFooter />
        </AuthFeedbackProvider>
        <AnalyticsConsent />
        <MobileWalletPrompt />
      </body>
    </html>
  );
}
