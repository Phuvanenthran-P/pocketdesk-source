
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const signalingUrl = process.env.VITE_SIGNALING_URL
const signalingCspOrigins = signalingUrl
  ? (() => {
      const url = new URL(signalingUrl)
      const websocketOrigin = url.protocol === 'https:' ? 'wss:' : 'ws:'
      return `${url.origin} ${websocketOrigin}//${url.host}`
    })()
  : 'https: wss:'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'signaling-csp-origin',
      transformIndexHtml(html) {
        return html.replace('%SIGNALING_CSP_ORIGINS%', signalingCspOrigins)
      },
    },
  ],
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:8787',
      '/ws': { target: 'ws://127.0.0.1:8787', ws: true },
    },
  },
})
