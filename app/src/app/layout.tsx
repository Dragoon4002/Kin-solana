import type { Metadata, Viewport } from "next";
import { Instrument_Serif, Plus_Jakarta_Sans } from "next/font/google";
import Script from "next/script";
import { InstallPrompt } from "@/components/core/InstallPrompt";
import { Live } from "@/components/core/Live";
import { WalletProvider } from "@/components/core/WalletProvider";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-serif", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  title: "Kin",
  description: "Crypto that feels like family: allowances, gifts, family pots and practice trading on Solana. Data by CoinGecko.",
  appleWebApp: { capable: true, title: "Kin", statusBarStyle: "black-translucent" },
  icons: { apple: "/maskable-192.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf7f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0d0c0b" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Apply saved theme before paint (no flash). "system" = no attribute.
const themeScript = `try{var t=localStorage.getItem("kin.theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} ${serif.variable} antialiased`} suppressHydrationWarning>
      <body className="min-h-dvh overflow-x-clip">
        <Script id="kin-theme" strategy="beforeInteractive">{themeScript}</Script>
        <WalletProvider>
          <div className="mx-auto flex min-h-dvh max-w-md flex-col">{children}</div>
          <InstallPrompt />
          <Live />
        </WalletProvider>
        {process.env.NODE_ENV === "production" && (
          <Script id="kin-sw" strategy="afterInteractive">{`if("serviceWorker"in navigator)navigator.serviceWorker.register("/sw.js").catch(function(){})`}</Script>
        )}
      </body>
    </html>
  );
}
