import { reactRouter } from '@react-router/dev/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const key of ['LAKAY_API_URL', 'ANDROID_DOWNLOAD_URL', 'SITE_URL']) {
    if (process.env[key] === undefined && env[key] !== undefined) process.env[key] = env[key];
  }
  return { plugins: [tailwindcss(), reactRouter()] };
});
