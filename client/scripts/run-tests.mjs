import fs from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDir = path.resolve(__dirname, '..');
const testsDir = path.join(clientDir, 'tests');
const outDir = path.join(clientDir, '.tmp-client-tests');
await fs.rm(outDir, { recursive: true, force: true }).catch(() => {});
await fs.mkdir(outDir, { recursive: true });

const assetAndStyleStubPlugin = {
  name: 'stub-assets-and-styles',
  setup(build) {
    build.onResolve({ filter: /\.(css|scss|sass|less|png|jpe?g|webp|svg|gif)$/i }, (args) => ({
      path: args.path,
      namespace: 'stub-asset',
    }));
    build.onLoad({ filter: /.*/, namespace: 'stub-asset' }, () => ({
      contents: 'export default "stub-asset";',
      loader: 'js',
    }));
  },
};

const entries = (await fs.readdir(testsDir))
  .filter((name) => /\.test\.(js|jsx|mjs)$/i.test(name))
  .map((name) => path.join(testsDir, name));

if (!entries.length) {
  console.error('No client test files found in', testsDir);
  process.exit(1);
}

const compiled = [];
for (const entry of entries) {
  const outFile = path.join(outDir, `${path.basename(entry)}.mjs`);
  await esbuild.build({
    entryPoints: [entry],
    outfile: outFile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    packages: 'external',
    plugins: [assetAndStyleStubPlugin],
    logLevel: 'silent',
  });
  compiled.push(outFile);
}

const result = spawnSync(process.execPath, ['--test', ...compiled], {
  stdio: 'inherit',
  cwd: clientDir,
});

await fs.rm(outDir, { recursive: true, force: true }).catch(() => {});
process.exit(result.status ?? 1);
