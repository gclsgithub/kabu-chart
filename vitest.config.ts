import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['packages/{rules-jp,core,ui}/src/**/*.ts'],
      // 这些文件依赖真实 canvas 和布局，由 e2e/ 覆盖
      exclude: [
        '**/index.ts',
        '**/types.ts',
        'packages/ui/src/chart-view.ts',
        'packages/ui/src/chart-extensions.ts',
        'packages/ui/src/kabu-chart-element.ts',
        'packages/ui/src/styles.ts',
      ],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
    },
  },
})
