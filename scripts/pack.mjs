/** 生成三个可安装的包，放在 release/。只打包，不发布。 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const RELEASE = `${ROOT}release`
const PACKAGES = ['rules-jp', 'core', 'ui']
/** 其他包和 KLineChart 由安装时提供，不重复打包 */
const EXTERNAL = /^(@kabu-chart\/|klinecharts$)/

rmSync(RELEASE, { recursive: true, force: true })
mkdirSync(RELEASE)
execFileSync('npx', ['tsc', '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', 'packages', '--outDir', `${RELEASE}/types`], { cwd: ROOT, stdio: 'inherit' })

for (const name of PACKAGES) {
  const stage = `${RELEASE}/stage/${name}`
  await build({
    configFile: false, root: `${ROOT}packages/${name}`, logLevel: 'error',
    build: { outDir: `${stage}/dist`, target: 'es2022', lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index' }, rollupOptions: { external: EXTERNAL } },
  })
  cpSync(`${RELEASE}/types/${name}/src`, `${stage}/dist`, { recursive: true })
  for (const file of ['LICENSE', 'NOTICE', 'README.md']) copyFileSync(`${ROOT}${file}`, `${stage}/${file}`)
  const { exports: _source, ...manifest } = JSON.parse(readFileSync(`${ROOT}packages/${name}/package.json`, 'utf8'))
  writeFileSync(`${stage}/package.json`, JSON.stringify({
    ...manifest, files: ['dist', 'NOTICE'], sideEffects: false,
    exports: { types: './dist/index.d.ts', default: './dist/index.js' },
  }, null, 2))
  execFileSync('npm', ['pack', '--silent', '--pack-destination', RELEASE], { cwd: stage })
}
rmSync(`${RELEASE}/types`, { recursive: true })
rmSync(`${RELEASE}/stage`, { recursive: true })
console.log(`安装包已生成: ${RELEASE}`)
