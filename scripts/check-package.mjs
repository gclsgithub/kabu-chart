/** 像接入方一样安装 release/ 中的包，检查内容、类型和打包结果。 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const RELEASE = `${ROOT}release`
const ALLOWED = /^package\/(package\.json|LICENSE|NOTICE|README\.md|dist\/[\w-]+\.(js|d\.ts))$/
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bd["'`]?\s*:\s*["'`][\w-]{43}["'`]/
const LOCAL_PATH = /\/(Users|home)\/[\w.-]+\//

const APP = `import { defineKabuChart, type ChartDataAdapter, type KabuChartElement } from '@kabu-chart/ui'
import { roundToTick, type RuleTable } from '@kabu-chart/rules-jp'
defineKabuChart()
const adapter: ChartDataAdapter = {
  getSymbol: async (code) => ({ code, name: code, market: 'M', tickClass: 'standard', pricePrecision: 0, basePrice: 1, adjusted: true }),
  getBars: async () => ({ bars: [], hasMore: false }),
}
const chart = document.createElement('kabu-chart') as KabuChartElement
chart.adapter = adapter
export const align = (table: RuleTable, price: number): number => roundToTick(table, 'standard', price)
export default chart
`
const archives = readdirSync(RELEASE).filter((name) => name.endsWith('.tgz')).map((name) => join(RELEASE, name))
const problems = archives.length === 3 ? [] : [`应有 3 个安装包，实际 ${archives.length} 个`]
const folder = mkdtempSync(join(tmpdir(), 'kabu-package-'))
try {
  for (const archive of archives) {
    const files = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).split('\n').filter(Boolean)
    for (const required of ['package/LICENSE', 'package/NOTICE', 'package/dist/index.js', 'package/dist/index.d.ts']) {
      if (!files.includes(required)) problems.push(`${archive} 缺少 ${required}`)
    }
    problems.push(...files.filter((file) => !ALLOWED.test(file)).map((file) => `${archive} 含多余文件 ${file}`))
    const text = execFileSync('tar', ['-xzOf', archive], { encoding: 'utf8', maxBuffer: 1 << 28 })
    if (PRIVATE_KEY.test(text)) problems.push(`${archive} 含私钥`)
    if (LOCAL_PATH.test(text)) problems.push(`${archive} 含本机路径`)
  }
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  writeFileSync(join(folder, 'app.ts'), APP)
  execFileSync('npm', ['install', '--prefer-offline', '--no-audit', '--no-fund', '--silent', ...archives], { cwd: folder, stdio: 'inherit' })
  execFileSync('npx', ['tsc', '--ignoreConfig', '--noEmit', '--strict', '--module', 'ESNext', '--moduleResolution', 'Bundler', '--target', 'ES2022', '--lib', 'ESNext,DOM', '--types', '', join(folder, 'app.ts')], { cwd: ROOT, stdio: 'inherit' })
  await build({ configFile: false, root: folder, logLevel: 'error', build: { lib: { entry: 'app.ts', formats: ['es'], fileName: 'app' } } })
  if (!readFileSync(join(folder, 'dist/app.js'), 'utf8').includes('kabu-chart')) problems.push('接入示例没有打包进组件')
} finally {
  rmSync(folder, { recursive: true, force: true })
}
for (const problem of problems) console.error(problem)
console.log(problems.length === 0 ? '安装包检查通过' : `发现 ${problems.length} 个问题`)
process.exit(problems.length === 0 ? 0 : 1)
