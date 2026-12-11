import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-static-quiz-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          for (const folder of ['css', 'js']) {
            const srcFolder = path.resolve(__dirname, folder);
            const distFolder = path.resolve(distDir, folder);
            if (fs.existsSync(srcFolder)) {
              fs.cpSync(srcFolder, distFolder, {recursive: true, force: true});
            }
          }
          for (const file of [
            'sample-quiz.csv',
            'sample-flashcards.csv',
            'ai-prompt.txt',
            'flashcards-ai-prompt.txt',
          ]) {
            const srcFile = path.resolve(__dirname, file);
            const distFile = path.resolve(distDir, file);
            if (fs.existsSync(srcFile)) {
              fs.copyFileSync(srcFile, distFile);
            }
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          quiz: path.resolve(__dirname, 'quiz.html'),
          flashcards: path.resolve(__dirname, 'flashcards.html'),
          code: path.resolve(__dirname, 'code.html'),
          courses: path.resolve(__dirname, 'courses.html'),
          course: path.resolve(__dirname, 'course.html'),
          tutorial: path.resolve(__dirname, 'tutorial.html'),
          account: path.resolve(__dirname, 'account.html'),
          privacy: path.resolve(__dirname, 'privacy.html'),
          admin: path.resolve(__dirname, 'admin.html'),
          adminCourses: path.resolve(__dirname, 'admin-courses.html'),
          adminLibrary: path.resolve(__dirname, 'admin-library.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
