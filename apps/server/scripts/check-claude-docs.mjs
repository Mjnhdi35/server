import { readFile, readdir, access } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const scanRoots = ['AGENTS.md', '.claude', 'docs'];
const pnpmRunPattern = /pnpm run ([\w:.-]+)/g;
const markdownLinkPattern = /\[[^\]]*\]\(([^)\s]+)\)/g;

async function collectMarkdownFiles(relativePath) {
  const absolutePath = path.join(root, relativePath);
  const entries = await readdir(absolutePath, { withFileTypes: true }).catch(
    () => null,
  );
  if (entries === null) {
    const isMarkdownFile =
      relativePath.endsWith('.md') &&
      (await access(absolutePath).then(
        () => true,
        () => false,
      ));
    return isMarkdownFile ? [relativePath] : [];
  }
  const nested = await Promise.all(
    entries.map((entry) =>
      collectMarkdownFiles(path.join(relativePath, entry.name)),
    ),
  );
  return nested.flat();
}

function lineNumberAt(text, index) {
  return text.slice(0, index).split('\n').length;
}

function findPnpmRunErrors(relativeFile, text, scriptNames) {
  const errors = [];
  for (const match of text.matchAll(pnpmRunPattern)) {
    const scriptName = match[1].replace(/[.,;:]+$/, '');
    if (!scriptNames.has(scriptName)) {
      errors.push(
        `${relativeFile}:${lineNumberAt(text, match.index)}: pnpm script "${scriptName}" is not in package.json`,
      );
    }
  }
  return errors;
}

async function findLinkErrors(relativeFile, text) {
  const errors = [];
  for (const match of text.matchAll(markdownLinkPattern)) {
    const target = match[1];
    if (/^(https?:|mailto:|#)/.test(target)) {
      continue;
    }
    const filePart = target.split('#')[0];
    const resolved = path.resolve(
      path.dirname(path.join(root, relativeFile)),
      filePart,
    );
    const exists = await access(resolved).then(
      () => true,
      () => false,
    );
    if (!exists) {
      errors.push(
        `${relativeFile}:${lineNumberAt(text, match.index)}: link target "${target}" does not exist`,
      );
    }
  }
  return errors;
}

async function main() {
  const packageJson = JSON.parse(
    await readFile(path.join(root, 'package.json'), 'utf8'),
  );
  const scriptNames = new Set(Object.keys(packageJson.scripts ?? {}));

  const files = (await Promise.all(scanRoots.map(collectMarkdownFiles))).flat();
  const errors = [];
  for (const relativeFile of files) {
    const text = await readFile(path.join(root, relativeFile), 'utf8');
    errors.push(...findPnpmRunErrors(relativeFile, text, scriptNames));
    errors.push(...(await findLinkErrors(relativeFile, text)));
  }

  for (const error of errors) {
    console.error(error);
  }
  console.log(`checked ${files.length} files, ${errors.length} error(s)`);
  process.exitCode = errors.length > 0 ? 1 : 0;
}

await main();
