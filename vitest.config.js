import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';

import { versionDefine } from './scripts/package-version.mjs';
import { realMouse } from './test/support/real-mouse.js';

// In the development container a Chromium matching the pre-installed
// Playwright lives at a fixed path; CI installs browsers the normal way.
const executablePath = process.env.CHROMIUM_EXECUTABLE_PATH || undefined;

export default defineConfig({
  define: versionDefine,
  // pré-optimisé : évite un rechargement de Vite au premier import de
  // mermaid (test de compatibilité), qui rend les tests instables
  optimizeDeps: { include: [ 'mermaid' ] },
  test: {
    // Le composant rend dans un Shadow DOM et, plus tard, mesure du
    // texte SVG : chaque test tourne dans un vrai navigateur.
    include: [ 'test/browser/**/*.spec.js' ],
    testTimeout: 30000,
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright({
        launchOptions: {
          executablePath,
          args: [ '--no-sandbox' ]
        }
      }),
      instances: [
        { browser: 'chromium' }
      ],
      // vraie souris Playwright (capture de pointeur réelle)
      commands: { realMouse }
    }
  }
});
