import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
 base:'/green-index/',
 plugins:[react()],
 // The two local sites share node_modules via a symlink, but must not share
 // optimized module URLs. The lazy R3F canvas also needs the host React instance.
 cacheDir:'.vite-cache',
 resolve:{dedupe:['react','react-dom','@react-three/fiber','three']},
 optimizeDeps:{include:['react','react-dom','react-dom/client','@react-three/fiber','@react-three/drei','three']},
 build:{chunkSizeWarningLimit:1300},
 server:{host:'127.0.0.1',port:5173,proxy:{'/api/atlas':{target:'http://127.0.0.1:8769',changeOrigin:true}}},
});
