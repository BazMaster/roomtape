import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { offline } from './tools/offline.ts';

export default defineConfig({
    // Relative paths: the site works from any folder, for example on GitHub Pages.
    base: './',
    plugins: [vue(), offline()],
    build: {
        target: 'es2023',
        // Three.js is one big file, loaded only for the 3D view.
        chunkSizeWarningLimit: 700,
    },
});
