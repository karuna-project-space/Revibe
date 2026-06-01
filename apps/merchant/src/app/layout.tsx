import type { Metadata } from 'next';
import { Fraunces, Inter } from 'next/font/google';

import { QueryProvider } from '@/components/QueryProvider';

import '../styles/globals.css';

// Fraunces for the elegant italic display headlines (hero "Italic Accent"
// pattern). Inter for body / UI text — matches the customer mobile app's
// sans family.
const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '600', '700'],
  style: ['normal', 'italic'],
  variable: '--font-fraunces',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Revibe for Business',
  description: 'Run your salon, gym, or studio on Revibe',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${inter.variable}`}>
      <body>
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
