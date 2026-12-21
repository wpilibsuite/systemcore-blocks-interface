// Copyright (c) FIRST and other WPILib contributors.

// Makes an SVG image of the blocks in a JSON file.
//
// Usage: node scripts/blocks_to_svg/blocks_to_svg.mjs [options] <blocks.json> [output_dir]
//    or: npm run blocks-to-svg -- [options] <blocks.json> [output_dir]
//
// The JSON file can be a module file (like Robot.robot.json), a Blockly workspace serialization,
// a single block, or a list of blocks. Unless -o is given, the SVG has the same name as the JSON
// file, with .svg in place of .json, and is written to output_dir, or the current directory if it
// isn't given.
//
// Options:
//   -o, --output <file>   The path and name of the SVG file. Can't be used with output_dir.
//   --lang <languages>    The language, like es, or a comma-separated list of languages, like
//                         en,es,he. Defaults to en. With more than one, each SVG's name has the
//                         language before .svg, like Robot.robot.es.svg.
//   --block <block>       Only render this top block and the blocks connected to it. It can be
//                         the block's type and name, like mrc_class_method_def:periodic, its
//                         type if only one top block has that type, or its id. If there isn't
//                         exactly one matching block, the choices are listed.
//   --theme <name>        The theme, like light or dark. Defaults to light.
//   --renderer <name>     The Blockly renderer. Defaults to first_blocks_style.
//   --module-type <type>  robot, mechanism, or opmode, for JSON that isn't a module file.
//                         Defaults to the type in the file name, like Foo.robot.json, or opmode.
//   --project-info <file> The project's project.info.json, whose gamepad config sets the gamepad
//                         type on each port. Defaults to the project.info.json in the same
//                         directory as the JSON file, if there is one, or else the gamepad config
//                         of a new project is used.
//   --gamepads <config>   Gamepad types by port, like "0=XBOX Gamepad,2=Steam Controller", which
//                         replace the ones from the project info. Use None to remove a port.
//   --library-colors <file>
//                         A JSON file with the colors of libraries by library name, like
//                         {"rev_robotics": "#F57C00"}, for the spot on blocks from a library.
//                         Libraries aren't installed, so without this the spot is only outlined.
//
// The blocks are rendered by the frontend code, bundled with vite, in headless Chromium with
// Playwright, so npm install (and npx playwright install chromium) has to have been run.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const MODULE_TYPES = ['robot', 'mechanism', 'opmode'];
const PROJECT_INFO_FILE_NAME = 'project.info.json';
const COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

// npm run changes to the repo directory, but sets INIT_CWD to the directory it was run from.
const CALLER_DIR = process.env.INIT_CWD ?? process.cwd();

const USAGE = 'Usage: node scripts/blocks_to_svg/blocks_to_svg.mjs ' +
    '[-o <file>] [--lang <languages>] [--block <type[:name]>] [--theme <name>] [--renderer <name>] [--module-type <type>] ' +
    '[--project-info <file>] [--gamepads <port=type,...>] [--library-colors <file>] ' +
    '<blocks.json> [output_dir]';

/**
 * Reads a --library-colors file: a JSON object with the color of each library, as #RRGGBB, by
 * library name.
 */
function readLibraryColors(file) {
  let colors;
  try {
    colors = JSON.parse(fs.readFileSync(file, 'utf-8'));
  } catch (e) {
    throw new Error(`Can't read ${file}: ${e.message}`);
  }
  if (!colors || typeof colors !== 'object' || Array.isArray(colors)) {
    throw new Error(`${file} must have a JSON object of library names and colors, like {"rev_robotics": "#F57C00"}`);
  }
  for (const [name, color] of Object.entries(colors)) {
    if (typeof color !== 'string' || !COLOR_PATTERN.test(color)) {
      throw new Error(`The color of ${name} in ${file} must be a color like "#1E88E5"`);
    }
  }
  return colors;
}

/** Parses a --gamepads value, like "0=XBOX Gamepad,2=Steam Controller", into a gamepad config. */
function parseGamepads(value) {
  const gamepads = {};
  for (const entry of value.split(',').map(entry => entry.trim()).filter(entry => entry)) {
    const match = entry.match(/^(\d+)\s*=\s*(.+)$/);
    if (!match) {
      throw new Error(`--gamepads entries must be port=type, like 0=XBOX Gamepad, not "${entry}"`);
    }
    gamepads[Number(match[1])] = match[2];
  }
  return gamepads;
}

function parseArgs(args) {
  const options = { theme: 'light', renderer: 'first_blocks_style', moduleType: null };
  let output = null;
  let projectInfoFile = null;
  let languages = ['en'];
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-h' || arg === '--help') {
      console.log(USAGE);
      process.exit(0);
    }
    const match = arg.match(/^(-o|--output|--lang|--block|--theme|--renderer|--module-type|--project-info|--gamepads|--library-colors)(?:=(.*))?$/);
    if (match) {
      const value = match[2] ?? args[++i];
      if (value === undefined) {
        throw new Error(`${match[1]} needs a value\n${USAGE}`);
      }
      if (match[1] === '-o' || match[1] === '--output') {
        output = value;
      } else if (match[1] === '--project-info') {
        projectInfoFile = path.resolve(CALLER_DIR, value);
      } else if (match[1] === '--gamepads') {
        options.gamepads = parseGamepads(value);
      } else if (match[1] === '--library-colors') {
        options.libraryColors = readLibraryColors(path.resolve(CALLER_DIR, value));
      } else if (match[1] === '--lang') {
        languages = value.split(',').map(language => language.trim()).filter(language => language);
      } else {
        options[match[1] === '--module-type' ? 'moduleType' : match[1].slice(2)] = value;
      }
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option ${arg}\n${USAGE}`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length < 1 || positional.length > 2) {
    throw new Error(USAGE);
  }
  if (output !== null && positional.length > 1) {
    throw new Error(`-o and output_dir can't both be given\n${USAGE}`);
  }
  const inputFile = path.resolve(CALLER_DIR, positional[0]);
  const outputFile = output !== null ?
      path.resolve(CALLER_DIR, output) :
      path.resolve(CALLER_DIR, positional[1] ?? '.',
          path.basename(inputFile).replace(/(\.json)?$/i, '.svg'));
  if (!options.moduleType) {
    const suffix = path.basename(inputFile).match(/\.(\w+)\.json$/)?.[1];
    options.moduleType = MODULE_TYPES.includes(suffix) ? suffix : 'opmode';
  } else if (!MODULE_TYPES.includes(options.moduleType)) {
    throw new Error(`--module-type must be one of ${MODULE_TYPES.join(', ')}`);
  }
  if (projectInfoFile === null) {
    const file = path.join(path.dirname(inputFile), PROJECT_INFO_FILE_NAME);
    projectInfoFile = fs.existsSync(file) ? file : null;
  }
  if (languages.length === 0) {
    throw new Error(`--lang needs at least one language\n${USAGE}`);
  }
  // With more than one language, each file gets the language before its extension.
  const outputFiles = languages.map(language => [language, languages.length === 1 ? outputFile :
      outputFile.replace(/(\.[^./\\]*)?$/, extension => `.${language}${extension}`)]);
  return { inputFile, outputFiles, projectInfoFile, options };
}

/** Returns the version and gamepad config in the given project.info.json. */
function readProjectInfo(projectInfoFile) {
  let projectInfo;
  try {
    projectInfo = JSON.parse(fs.readFileSync(projectInfoFile, 'utf-8'));
  } catch (e) {
    throw new Error(`Can't read ${projectInfoFile}: ${e.message}`);
  }
  return { version: projectInfo.version, gamepadConfig: projectInfo.gamepadConfig };
}

/**
 * Bundles render.ts and everything it uses, including Blockly, into a single script that can be
 * added to a page, and returns its path.
 */
async function bundleRenderer(outDir) {
  await build({
    configFile: false,
    root: REPO_DIR,
    logLevel: 'warn',
    define: {
      __APP_VERSION__: JSON.stringify(JSON.parse(fs.readFileSync(path.join(REPO_DIR, 'package.json'), 'utf-8')).version),
      __APP_NAME__: JSON.stringify('blocks_to_svg'),
      // Library mode leaves process.env.NODE_ENV in the bundle, but there is no process in the
      // browser, and code that is bundled (like antd, used by frontend/i18n/languages.ts) uses it.
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    build: {
      lib: {
        entry: path.join(SCRIPT_DIR, 'render.ts'),
        formats: ['iife'],
        name: 'BlocksToSvg',
        fileName: () => 'render.js',
      },
      outDir,
      emptyOutDir: true,
      minify: false,
    },
  });
  return path.join(outDir, 'render.js');
}

async function main() {
  const { inputFile, outputFiles, projectInfoFile, options } = parseArgs(process.argv.slice(2));
  const jsonText = fs.readFileSync(inputFile, 'utf-8');
  if (projectInfoFile !== null) {
    options.projectInfo = readProjectInfo(projectInfoFile);
    console.log(`Using the gamepad config in ${projectInfoFile}`);
  }

  const bundleDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blocks-to-svg-'));
  try {
    const scriptPath = await bundleRenderer(bundleDir);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error));
      await page.setContent('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
      await page.addScriptTag({ path: scriptPath });
      if (errors.length) {
        throw errors[0];
      }
      for (const [language, outputFile] of outputFiles) {
        const { svg, error } = await page.evaluate(([jsonText, options]) =>
            window.renderBlocksToSvg(jsonText, options).then(
                svg => ({ svg }), error => ({ error: error.message })),
            [jsonText, { ...options, language }]);
        if (error) {
          throw new Error(error);
        }
        fs.mkdirSync(path.dirname(outputFile), { recursive: true });
        fs.writeFileSync(outputFile, svg + '\n');
        console.log(`Wrote ${outputFile}`);
      }
    } finally {
      await browser.close();
    }
  } finally {
    fs.rmSync(bundleDir, { recursive: true, force: true });
  }
}

main().catch(e => {
  console.error(e.message ?? e);
  process.exit(1);
});
