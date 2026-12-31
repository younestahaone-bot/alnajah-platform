import type { Metadata, Viewport } from 'next';
import './globals.css';
import PwaRegister from './components/PwaRegister';

export const metadata: Metadata = {
  title: 'منصة النجاح التعليمية',
  description: 'منصة النجاح التعليمية — إدارة المجموعات، الفيديوهات، البث المباشر، الكتب، والامتحانات على جميع الأجهزة',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'النجاح',
  },
  icons: {
    icon: [
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#0a1627',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased">
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
