import {defineConfig} from 'vite'

export default defineConfig({
  // Keep built files usable on GitHub Pages as well as the local preview.
  base: './',
  // Large recording files can be locked by the encoder on Windows.
  server:{watch:{ignored:['**/output/**','**/.playwright-cli/**','**/*.zip','**/*.mp4','**/visitor-head.glb']}},
  build: {
    rollupOptions: {
      output: {
        // Cache the rendering engine independently from landmarks and interface updates.
        manualChunks(id) {
          if (id.endsWith('/three/build/three.core.js')) return 'three-core'
          if (id.includes('/three/build/')) return 'three-webgl'
        }
      }
    }
  }
})
