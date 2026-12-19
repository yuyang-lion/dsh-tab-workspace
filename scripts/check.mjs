#!/usr/bin/env node
/**
 * Repository / release readiness checks that do not need a DSH process.
 * The real DSH smoke test is documented in docs/VERIFICATION.md.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const read = function (name) { return readFileSync(path.join(root, name), 'utf8'); };

assert.equal(pkg.name, 'dsh-tab-workspace', 'published package name');
assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'SemVer version');
assert.equal(pkg.private, undefined, 'must not be private');
assert.equal(pkg.license, 'MIT');
assert.equal(pkg.repository && pkg.repository.url, 'git+https://github.com/yuyang-lion/dsh-tab-workspace.git');
assert.equal(pkg.dsh && pkg.dsh.bundle && pkg.dsh.bundle.patch, './cordis.patch.yml');
assert.equal(pkg.dsh && pkg.dsh.client && pkg.dsh.client.platform, 'web');
assert.ok(pkg.engines && typeof pkg.engines.dsh === 'string' && pkg.engines.dsh.length > 0);
assert.ok(Array.isArray(pkg.files) && pkg.files.includes('client.js'));

for (const name of ['index.js', 'client.js', 'cordis.patch.yml', 'locale/en.json', 'locale/zh.json', 'icon.svg', 'README.md', 'README.zh.md', 'LICENSE', 'CHANGELOG.md']) {
  assert.equal(existsSync(path.join(root, name)), true, 'missing file: ' + name);
}
for (const locale of ['en', 'zh']) {
  const data = JSON.parse(read('locale/' + locale + '.json'));
  assert.ok(data.meta && data.meta.title && data.meta.description, 'locale metadata: ' + locale);
}
const patch = read('cordis.patch.yml');
assert.ok(patch.includes('- id: dsh-tab-workspace'));
assert.ok(patch.includes("name: 'dsh-tab-workspace'"));
const bundle = read('client.js');
assert.ok(bundle.startsWith('/* dsh-tab-workspace v' + pkg.version));
assert.ok(bundle.includes('window.__ModuleLoader__.load({'));
assert.ok(bundle.includes('id: "dsh-tab-workspace"'));
assert.ok(!bundle.includes('@local/'), 'bundle must not contain the development package name');
assert.ok(!bundle.includes('/Volumes/ORICO') && !bundle.includes('/Users/fanfan'), 'bundle must not contain local paths');
assert.ok(read('icon.svg').trimStart().startsWith('<svg'));
assert.ok(statSync(path.join(root, 'icon.svg')).size < 256 * 1024);
for (const name of ['README.md', 'README.zh.md', 'CHANGELOG.md']) {
  const text = read(name);
  assert.ok(!text.includes('/Volumes/ORICO') && !text.includes('/Users/fanfan'), name + ' must not contain local paths');
}
const docs = ['README.md', 'README.zh.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'SECURITY.md', 'LICENSE'];
for (const name of docs) assert.equal(existsSync(path.join(root, name)), true, 'missing open-source file: ' + name);
console.log('Repository checks passed for ' + pkg.name + '@' + pkg.version);
