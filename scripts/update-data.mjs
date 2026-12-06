#!/usr/bin/env node
/**
 * One-command 5etools data updater (`npm run update-data`).
 *
 * 1. Updates existing `5etools-src/` via `git pull --ff-only` (with a shallow-clone
 *    fallback if history diverged), or shallow-clones `5etools-src` if missing.
 * 2. Runs `npm run ingest` streaming full output.
 * 3. Prints a clean `git status --short public/data` summary of changed data files.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SOURCE_DIR = path.join(ROOT_DIR, '5etools-src');
const REPO_URL = 'https://github.com/5etools-mirror-3/5etools-src';
const IS_WIN = process.platform === 'win32';

function runStreaming(cmd, args, options = {}) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    shell: false,
    ...options,
  });
  if (res.error) {
    throw res.error;
  }
  return res.status ?? 1;
}

function runCaptured(cmd, args) {
  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: false,
  });
  return {
    status: res.status ?? 1,
    stdout: (res.stdout ?? '').trim(),
    stderr: (res.stderr ?? '').trim(),
  };
}

function main() {
  console.log('\n[1/3] Syncing 5etools-src...');

  if (fs.existsSync(SOURCE_DIR)) {
    const gitMeta = path.join(SOURCE_DIR, '.git');
    if (!fs.existsSync(gitMeta)) {
      console.error(
        `Error: "${SOURCE_DIR}" exists but is not a git repository. Remove or rename it and re-run \`npm run update-data\`.`
      );
      process.exit(1);
    }

    const pullStatus = runStreaming('git', ['-C', SOURCE_DIR, 'pull', '--ff-only']);
    if (pullStatus !== 0) {
      console.warn(
        '\nFast-forward pull failed (often caused by a shallow clone or rebased mirror history).'
      );
      console.log('Falling back to shallow fetch + hard reset to origin/HEAD...');
      const fetchStatus = runStreaming('git', ['-C', SOURCE_DIR, 'fetch', '--depth', '1', 'origin']);
      if (fetchStatus !== 0) {
        console.error(
          '\nFailed to fetch latest 5etools-src updates. Check your internet connection or re-clone 5etools-src manually.'
        );
        process.exit(fetchStatus);
      }
      const resetStatus = runStreaming('git', ['-C', SOURCE_DIR, 'reset', '--hard', 'FETCH_HEAD']);
      if (resetStatus !== 0) {
        console.error('\nFailed to reset 5etools-src to FETCH_HEAD.');
        process.exit(resetStatus);
      }
    }
  } else {
    console.log(`5etools-src not found. Shallow-cloning ${REPO_URL}...`);
    const cloneStatus = runStreaming('git', ['clone', '--depth', '1', REPO_URL, SOURCE_DIR]);
    if (cloneStatus !== 0) {
      console.error('\nFailed to clone 5etools-src.');
      process.exit(cloneStatus);
    }
  }

  console.log('\n[2/3] Running compendium ingest (`npm run ingest`)...');
  const ingestStatus = IS_WIN
    ? runStreaming('npm.cmd', ['run', 'ingest'], { shell: true })
    : runStreaming('npm', ['run', 'ingest']);
  if (ingestStatus !== 0) {
    console.error('\n`npm run ingest` failed.');
    process.exit(ingestStatus);
  }

  console.log('\n[3/3] Checking changes in public/data/...');
  const statusRes = runCaptured('git', ['status', '--short', 'public/data']);
  if (statusRes.status !== 0) {
    console.warn('Could not read git status for public/data:', statusRes.stderr);
    return;
  }

  if (!statusRes.stdout) {
    console.log('No files changed in public/data/ — compendium is already up to date.');
  } else {
    console.log('Changed files in public/data/:');
    for (const line of statusRes.stdout.split(/\r?\n/)) {
      console.log(`  ${line}`);
    }
    console.log('\nDone! Review changes above, then commit and push `public/data/`.');
  }
}

main();
