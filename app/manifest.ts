import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ZovaVera',
    short_name: 'ZovaVera',
    description: 'One dashboard for the whole agency.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f2f5f3',
    theme_color: '#172b49',
    icons: [{ src: '/brand/zovavera-app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/brand/zovavera-app-icon-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' }],
  }
}
