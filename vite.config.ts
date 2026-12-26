import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One portable build, including the store's artwork and fonts.
export default defineConfig({
  plugins: [viteSingleFile()],
})
