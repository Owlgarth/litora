import tailwind from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const api = `http://localhost:${process.env.API_PORT}`

export default defineConfig({
  plugins: [react(), tailwind()],
  server: { port: Number(process.env.UI_PORT), strictPort: true, proxy: { '/api': { target: api, ws: true } } },
})
