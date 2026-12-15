import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { apiPlugin } from './server/vite-api.js'

export default defineConfig(({ mode }) => {
  // '' prefix = load every variable, but only the server sees them (only VITE_* reach the browser).
  const env = loadEnv(mode, process.cwd(), '')
  return {
    // GitHub Pages serves the site from /star-cards/; locally it's served from /
    base: mode === 'production' ? '/star-cards/' : '/',
    plugins: [vue(), apiPlugin(env)],
    server: { port: 5173, open: true },
  }
})
