import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://store.pincodeit.com'),
  title: { default: 'PIN Store — দোকান হিসাব | Shop management for Windows', template: '%s | PIN Store' },
  description: 'PIN Store (দোকান হিসাব) by PINCODE IT: POS, stock, purchases, dues and reports for small shops. Works offline on Windows, backs up automatically.',
  applicationName: 'PIN Store',
  icons: { icon: '/icons/store.svg' },
};
export const viewport: Viewport = { themeColor: '#176b4d', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
