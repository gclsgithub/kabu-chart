import { defineConfig } from 'vite'

export default defineConfig({
  // 库模式不会替换它，直接在浏览器里使用时会报错
  define: { 'process.env.NODE_ENV': '"production"' },
  build: { lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'kabu-chart' }, target: 'es2022' },
})
