import { viteSingleFile } from 'vite-plugin-singlefile';
// everything goes into one dist/index.html that works by double-clicking it
export default { base: './', plugins: [viteSingleFile()], build: { assetsInlineLimit: 1e8, chunkSizeWarningLimit: 1e5 }, worker: { format: 'iife' }, optimizeDeps: { exclude: ['manifold-3d'] } };
