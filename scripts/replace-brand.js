#!/usr/bin/env node
/**
 * 全量品牌替换脚本
 *
 * 用法:
 * node scripts/replace-brand.js "Old Brand" "New Brand" old-domain.com new-domain.com
 */

const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const [oldBrand, newBrand, oldDomain, newDomain] = process.argv.slice(2);

if (!oldBrand || !newBrand) {
  console.error('用法: node scripts/replace-brand.js "Old Brand" "New Brand" [old-domain.com] [new-domain.com]');
  process.exit(1);
}

const slugify = (value) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const REPLACEMENTS = [
  [oldBrand, newBrand],
  [slugify(oldBrand), slugify(newBrand)],
];

if (oldDomain && newDomain) {
  REPLACEMENTS.push(
    [oldDomain, newDomain],
    [`support@${oldDomain}`, `support@${newDomain}`],
  );
}

const EXCLUDE_DIRS = new Set(['node_modules', '.next', '.git', 'public/imgs']);
const EXCLUDE_NAMES = new Set(['pnpm-lock.yaml', 'pnpm-lock.yml']);

const EXTENSIONS = new Set([
  '.tsx', '.ts', '.json', '.md', '.mdx', '.txt', '.mjs', '.toml', '.css', '.sh',
]);

function shouldExclude(filePath) {
  const parts = filePath.split(path.sep);
  for (const part of parts) {
    if (EXCLUDE_DIRS.has(part)) return true;
    // Skip macOS temp files
    if (part.startsWith('._') || part.startsWith('.!')) return true;
  }
  return EXCLUDE_NAMES.has(path.basename(filePath));
}

function* walkDir(dir) {
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!EXCLUDE_DIRS.has(entry.name)) {
          yield* walkDir(fullPath);
        }
      } else if (entry.isFile()) {
        if (!shouldExclude(fullPath)) {
          const ext = path.extname(entry.name).toLowerCase();
          if (EXTENSIONS.has(ext) || entry.name === 'robots.txt' || entry.name === 'sitemap.ts') {
            yield fullPath;
          }
        }
      }
    }
  } catch (e) {
    // skip permission errors
  }
}

let totalModified = 0;

for (const filePath of walkDir(ROOT)) {
  const relativePath = path.relative(ROOT, filePath);
  try {
    let content = fs.readFileSync(filePath, 'utf-8');
    let original = content;

    for (const [oldVal, newVal] of REPLACEMENTS) {
      content = content.split(oldVal).join(newVal);
    }

    if (content !== original) {
      fs.writeFileSync(filePath, content, 'utf-8');
      totalModified++;
      console.log(`  ✅ ${relativePath}`);
    }
  } catch (e) {
    // Skip binary files
  }
}

console.log(`\n📊 替换完成! 共修改 ${totalModified} 个文件`);
console.log(`   替换规则:`);
REPLACEMENTS.forEach(([oldVal, newVal]) => {
  console.log(`     "${oldVal}" → "${newVal}"`);
});
