import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';
import { esbuildYamlPlugin } from './yamlParser.mjs';

const testsDir = path.resolve('tests');
const outDir = '/tmp/battler-proto-tests';

const entries = (await fs.readdir(testsDir))
  .filter((name) => name.endsWith('.test.ts'))
  .sort()
  .map((name) => path.join(testsDir, name));

if (entries.length === 0) {
  console.error('No test files found in tests/*.test.ts');
  process.exit(1);
}

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

await build({
  entryPoints: entries,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  plugins: [esbuildYamlPlugin()],
});

const builtFiles = entries.map((file) =>
  path.join(outDir, `${path.basename(file, '.ts')}.mjs`),
);

const child = spawn(process.execPath, ['--test', ...builtFiles], {
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
  } else {
    process.exit(code ?? 1);
  }
});
