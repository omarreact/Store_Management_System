import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';
export const metadata:Metadata={title:'দোকান হিসাব | মুদি দোকান ম্যানেজার',description:'অফলাইন-প্রথম মুদি দোকান ব্যবস্থাপনা অ্যাপ',manifest:'/manifest.webmanifest',applicationName:'দোকান হিসাব',icons:{icon:'/icons/store.svg'}};
export const viewport:Viewport={themeColor:'#176b4d',width:'device-width',initialScale:1};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="bn"><body><Providers>{children}</Providers></body></html>}
