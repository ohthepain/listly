import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [devtools(), tailwindcss(), tanstackStart(), viteReact()],
  optimizeDeps: {
    // Playwright pulls in fsevents (.node binary); Rolldown cannot pre-bundle it.
    exclude: ['playwright', 'fsevents'],
  },
  ssr: {
    external: ['playwright', 'fsevents'],
  },
})
