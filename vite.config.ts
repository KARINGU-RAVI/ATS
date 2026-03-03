import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

// Ensure production builds emit jsx/jsxs (not jsxDEV) to avoid React 19 runtime mismatch in packaged apps
export default defineConfig(({ command }) => {
  const isDev = command === 'serve'

  return {
    plugins: [
      react({
        babel: {
          presets: [
            [
              '@babel/preset-react',
              {
                runtime: 'automatic',
                development: isDev,
                // Keep JSX prod transform in build to avoid jsxDEV calls in production bundle
              },
            ],
          ],
        },
      }),
    ],
    base: './',
    define: {
      'process.env.NODE_ENV': JSON.stringify(isDev ? 'development' : 'production'),
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './app'),
      },
    },
  }
})
