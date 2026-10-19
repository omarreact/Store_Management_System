import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/providers';
export const metadata:Metadata={title:'PIN Store | দোকান হিসাব',description:'অফলাইন-প্রথম মুদি দোকান ব্যবস্থাপনা অ্যাপ',manifest:'/manifest.webmanifest',applicationName:'PIN Store',appleWebApp:{capable:true,statusBarStyle:'default',title:'PIN Store'}};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="bn"><body><Providers>{children}</Providers></body></html>}
