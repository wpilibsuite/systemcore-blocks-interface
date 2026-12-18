/// <reference types="vitest" />
/// <reference types="@vitest/browser/matchers" />
import { execSync } from "child_process";
import { writeFileSync } from "fs";
import { defineConfig, Plugin } from "vitest/config";
import { viteStaticCopy } from "vite-plugin-static-copy";
import { playwright } from '@vitest/browser-playwright'
import react from "@vitejs/plugin-react";
import packageJson from "./package.json" with { type: "json" };

function licenseCheckerPlugin(): Plugin {
  return {
    name: "license-checker",
    buildStart() {
      execSync(
        "license-checker-rseidelsohn --json --customPath oss-attribution/customFormat.json > oss-attribution/licenseInfos.json",
      );
    },
  };
}

function dependenciesJsonPlugin(): Plugin {
  return {
    name: "dependencies-json",
    buildStart() {
      writeFileSync(
        "oss-attribution/dependencies.json",
        JSON.stringify(packageJson.dependencies, null, 2),
      );
    },
  };
}

/**
 * Minifies the RobotPy data, which the app fetches when it starts, and preloads it, so that the
 * browser downloads it at the same time as the JavaScript.
 */
function robotPyDataPlugin(): Plugin {
  const isRobotPyData = (fileName: string) => /robotpy_data-[^/]*\.json$/.test(fileName);
  let base = "/";
  return {
    name: "robotpy-data",
    apply: "build",
    configResolved(config) {
      base = config.base;
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type === "asset" && isRobotPyData(output.fileName)) {
          output.source = JSON.stringify(JSON.parse(output.source.toString()));
        }
      }
    },
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        return Object.keys(bundle ?? {}).filter(isRobotPyData).map(fileName => ({
          tag: "link",
          attrs: { rel: "preload", as: "fetch", crossorigin: true, href: base + fileName },
          injectTo: "head" as const,
        }));
      },
    },
  };
}

export default defineConfig({
  base: '/blocks/',
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [react(), licenseCheckerPlugin(), dependenciesJsonPlugin(), robotPyDataPlugin(), viteStaticCopy({
    targets: [
      {
        src: 'oss-attribution/*',
        dest: "./",
        rename: { stripBase: true },
      },
      {
        src: 'frontend/i18n/locales/*',
        dest: "./locales/",
        rename: { stripBase: true },
      },
      {
        // Blockly's images and sounds, so they don't come from the internet.
        src: 'node_modules/blockly/media/*',
        dest: "./media/",
        rename: { stripBase: true },
      },
      {
        src: 'frontend/public/*',
        dest: "./",
        rename: { stripBase: true },
      }
    ],
  }),
  ],
  server: {
    port: 3000,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // These are large and rarely change, so they are in their own files, which browsers can
          // keep using when a new version of the app is installed.
          groups: [
            { name: "blockly", test: /node_modules[\\/]blockly[\\/]/ },
            { name: "antd", test: /node_modules[\\/](antd|@ant-design|@rc-component)[\\/]/ },
          ],
        },
      },
    },
  },
  define: {
    '__APP_VERSION__': JSON.stringify(process.env.npm_package_version || '0.0.0'),
    '__APP_NAME__': JSON.stringify(process.env.npm_package_name || 'BlocksA'),
  },
  test: {
    setupFiles: ['./tests/setupTests.ts'],
    browser: {
      enabled: true,
      provider: playwright(),
      headless: true,
      instances: [
        { browser: 'chromium' },
      ]
    },
  },
});
