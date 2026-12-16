import test from 'node:test';
import assert from 'node:assert/strict';
import { sections, routes, overviews } from '../navigation.mjs';
import { operations } from '../operations.mjs';
import { environment } from '../../framework/environment.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve, relative, dirname, sep } from 'node:path';

test('导航顺序、插件路由与接口分发', async () => {
  assert.deepEqual(
    sections.map((x) => x[0]),
    ['首页', '测试环境', '测试基线', '控制台', '遥测监视', '数据库', '扩展应用'],
  );
  for (const overview of overviews) assert(Array.isArray(overview({ panels: [], registered: [] })));
  assert.equal(routes['实时遥测'], 'telemetry');
  assert.equal(routes['运行监视'], 'testing-run');
  assert.equal(routes['历史查询'], 'history');
  assert.equal(operations['env.model'], 'A1');
  assert.equal(operations['env.b4'], 'B4');
  assert.equal(operations['env.runtime'], 'A2');
  await assert.rejects(
    environment('env.invalid', {}, null, { actor: { id: '1', username: 'qa' } }),
    /未知环境操作/,
  );
});

test('业务模块不跨目录引用其他模块的内部实现，页面不直接加载服务端代码', () => {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  function check(dir, scope) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, item.name);
      if (item.isDirectory()) {
        if (!['node_modules', 'tests'].includes(item.name)) check(file, scope);
      } else if (/\.(jsx?|mjs)$/.test(file)) {
        for (const [, specifier] of readFileSync(file, 'utf8').matchAll(
          /(?:from\s+|import\s*)['"]([^'"]+)['"]/g,
        )) {
          if (file.includes(sep + 'frontend' + sep))
            assert(!specifier.startsWith('node:') && !specifier.includes('/backend/'), file);
          if (!specifier.startsWith('.')) continue;
          const target = relative(root, resolve(dirname(file), specifier))
            .split(sep)
            .join('/');
          const owners = [scope, 'common', 'interfaces'];
          if (scope === 'accounts' && target === 'assistant/entry.mjs') continue;
          assert(
            owners.some((m) => target.startsWith(m + '/')),
            file + ' -> ' + target,
          );
        }
      }
    }
  }
  for (const m of ['A/A1', 'A/A2', 'B', 'C', 'D', 'E', 'F', 'assistant', 'accounts', 'common'])
    check(join(root, m), m);
});
