import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const hasChrome = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]
  .some(base => base && existsSync(join(base, 'Google/Chrome/Application/chrome.exe')));
const defaultChannel = process.platform === 'win32' ? (hasChrome ? 'chrome' : 'msedge') : undefined;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: 'http://127.0.0.1:4187',
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL ?? defaultChannel,
    headless: true,
    trace: 'retain-on-failure',
  },
  globalSetup: './e2e/server.ts',
});
