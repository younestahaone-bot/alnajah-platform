import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'منصة النجاح التعليمية',
    short_name: 'النجاح',
    description: 'منصة النجاح التعليمية للدروس، الامتحانات، البث المباشر، ومتابعة الطلاب',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0a1627',
    theme_color: '#0a1627',
    lang: 'ar',
    dir: 'rtl',
    icons: [
      {
        src: '/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
```
