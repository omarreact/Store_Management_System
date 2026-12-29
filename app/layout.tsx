import type { Metadata, Viewport } from 'next';
import './globals.css';

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const title = 'PIN Store — দোকান হিসাব';
const fullTitle = 'PIN Store — দোকান হিসাব | Shop management for Windows';
const description =
  'PIN Store (দোকান হিসাব) by PINCODE IT: POS, stock, purchases, dues and reports for small shops. Works offline on Windows, backs up automatically.';

export const metadata: Metadata = {
  metadataBase: new URL('https://store.pincodeit.com'),
  title: { default: fullTitle, template: '%s | PIN Store' },
  description,
  applicationName: 'PIN Store',
  authors: [{ name: 'PINCODE IT', url: 'https://pincodeit.com' }],
  creator: 'PINCODE IT',
  publisher: 'PINCODE IT',
  manifest: `${base}/manifest.webmanifest`,
  icons: {
    icon: [
      { url: `${base}/favicon.ico`, sizes: '48x48' },
      { url: `${base}/icons/pin-store.svg`, type: 'image/svg+xml' },
    ],
    apple: `${base}/icons/apple-touch-icon.png`,
  },
  appleWebApp: { capable: true, title: 'PIN Store', statusBarStyle: 'default' },
  openGraph: {
    type: 'website',
    siteName: 'PIN Store',
    title,
    description,
    locale: 'bn_BD',
    images: [{ url: `${base}/og-image.png`, width: 1200, height: 630, alt: 'PIN Store — দোকান হিসাব' }],
  },
  twitter: { card: 'summary_large_image', title, description, images: [`${base}/og-image.png`] },
};

export const viewport: Viewport = {
  // The app has its own dark-mode switch; StoreApp updates this colour when it changes.
  themeColor: '#0a7c74',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
