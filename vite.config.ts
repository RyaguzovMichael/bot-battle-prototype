import { defineConfig } from 'vite';
import { viteYamlPlugin } from './scripts/yamlParser.mjs';

export default defineConfig({
  base: './',
  plugins: [viteYamlPlugin()],
});
