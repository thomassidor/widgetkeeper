// npm run deploy:website [-- --dry-run]
//
// Builds the website afresh for its real address and hands the folder to your own deploy command.
// Both are yours, so they live outside the repository: in the environment or in website/local.env
// (gitignored), for example
//
//   WK_WEBSITE_URL=https://widgetkeeper.example.com/
//   WK_WEBSITE_DEPLOY=node ../sitekeeper/bin/hostctl deploy widgetkeeper.example.com --dir {dir}
//
// {dir} in the command becomes the built folder. --dry-run builds it and prints the command.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { buildSite, cleanSite, repoRoot } from './build.mjs';

const localEnv = join(repoRoot, 'website/local.env');

function setting(name) {
  const file = existsSync(localEnv) ? parseEnv(readFileSync(localEnv, 'utf8')) : {};
  const value = process.env[name] ?? file[name];
  if (!value) throw new Error(`needs ${name} in the environment or in ${localEnv}`);
  return value;
}

/** The deploy command with the folder put in, quoted for the shell it runs in. */
function deployCommand(template, dir) {
  if (!template.includes('{dir}')) throw new Error('WK_WEBSITE_DEPLOY needs {dir} where the folder goes');
  return template.replaceAll('{dir}', `"${dir}"`);
}

const { values } = parseArgs({ options: { 'dry-run': { type: 'boolean', default: false } } });
const url = new URL(setting('WK_WEBSITE_URL'));
const dir = join(repoRoot, 'website/_site');
const command = deployCommand(setting('WK_WEBSITE_DEPLOY'), dir);

// A fresh folder, so a picture the page no longer uses isn't published.
await cleanSite(dir);
const { widgets, files } = await buildSite(dir, url.href);
console.log(`Built the website for ${url.href}: ${widgets} widgets, ${files} files`);
if (values['dry-run']) {
  console.log(`Would run: ${command}`);
} else {
  const { status, error } = spawnSync(command, { shell: true, stdio: 'inherit' });
  if (error) throw error;
  if (status !== 0) process.exit(status ?? 1);
  console.log(`The website is at ${url.href}`);
}
