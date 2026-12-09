import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 5174 so the usual 5173 stays free for the app you are testing.
export default defineConfig({
  plugins: [react()],
  // widgets/ is not app code: an .html change there would full-reload Jarvis (main.cjs reloads just that widget).
  server: { port: 5174, strictPort: true, watch: { ignored: ['**/widgets/**'] } },
})
