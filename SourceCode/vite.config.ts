import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command, isPreview, mode }) => ({
  base: command === 'build' || isPreview ? './' : '/',
  plugins: [
    react(),
    mode === 'android' && {
      name: 'android-system-insets',
      transformIndexHtml: (html) => html.replace('viewport-fit=cover', 'viewport-fit=contain'),
    },
  ],
  test: { include: ['tests/unit/**/*.test.{ts,tsx}'], environment: 'node', restoreMocks: true },
}))
