import { DatabaseSync } from 'node:sqlite';
import { projectRoot } from '../../interfaces/projectRoot.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { createAccounts } from '../backend/accounts.mjs';
const dir = mkdtempSync(join(tmpdir(), 'vt-edit-test-'));
const data = { models: [{ id: 'old', rootPath: join(dir, 'old') }] };
const catalog = {
  filename: join(dir, 'lib', 'catalog.json'),
  load: async () => data,
  change: async (_, fn) => fn(data),
};
const account = createAccounts(
  {
    webServer: { protocol: 'http:', port: 12345 },
    connection: { createPeer: () => ({ id: 'test', dispose() {} }) },
  },
  { catalog },
  dir,
);
let cookie = '',
  grant = '';
async function call(op, params = {}) {
  const req = Readable.from([JSON.stringify({ op, grant, ...params })]);
  const host = '127.0.0.1:12345';
  Object.assign(req, {
    url: op ? '/vt-local' : '/account',
    method: op ? 'POST' : 'GET',
    headers: {
      cookie,
      host,
      origin: 'http://' + host,
      'sec-fetch-mode': 'navigate',
      'content-type': 'application/json',
    },
  });
  let response;
  await account.handle(req, {
    setHeader(k, v) {
      if (k === 'Set-Cookie') cookie = v.split(';')[0];
    },
    end(v) {
      response = v;
    },
  });
  return op ? JSON.parse(response) : response;
}
try {
  const password = randomUUID();
  const setup = await call('setup', {
    username: 'owner',
    name: 'Owner',
    password,
    code: readFileSync(join(dir, 'setup.txt'), 'utf8'),
  });
  assert(setup.user, setup.error);
  grant = (await call()).match(/vt-management" content="([^"]+)/)[1];
  assert.equal((await call('bulk', { names: '甲方,TestUser' })).created.length, 2);
  const user = (await call('users')).users.find((u) => u.name === '甲方');
  const save = (name) => call('save', { id: user.id, role: 'tester', name, unit: 'QA' });
  assert.deepEqual(await save('甲方'), {});
  for (const name of ['TestUser', 'Ｔｅｓｔ user', 'Owner'])
    assert.match((await save(name)).error, /姓名重复/);
  assert.deepEqual(await save('新姓名'), {});
  const next = (await call('users')).users.find((u) => u.id === user.id);
  assert.equal(next.username, user.username);
  assert.equal(next.name, '新姓名');
  assert.match((await call('save', { name: '新姓名', role: 'viewer' })).error, /姓名重复/);
  assert.match((await call('bulk', { names: '丙方,新姓名' })).error, /姓名重复/);
  const previous = (await call('projectRoot')).root;
  const root = join(dir, 'test-root');
  assert.match((await call('saveRoot', { previous, root: 'relative' })).error, /绝对路径/);
  assert.equal((await call('saveRoot', { previous, root })).root, root);
  assert.equal((await call('projectRoot')).root, root);
  assert.equal(projectRoot(catalog, data), root);
  assert.equal(data.models[0].rootPath, join(dir, 'old'));
  assert.match((await call('saveRoot', { previous, root })).error, /已变更/);
  assert.deepEqual(await call('save', { name: 'TestOne' }), {});
  assert.equal((await call('users')).users.find((u) => u.name === 'TestOne').role, 'tester');
  assert((await call('save', { name: 'AdminTwo', role: 'admin' })).error);
  assert.deepEqual(await call('save', { name: 'AdminTwo', role: 'admin', password }), {});
  const admin = (await call('users')).users.find((u) => u.name === 'AdminTwo');
  assert.equal(admin.role, 'admin');
  assert.deepEqual(await call('save', { id: admin.id, name: admin.name, role: 'admin', password }), {});
  const reserved = (await call('users')).users.find((u) => u.username === 'admin');
  assert.deepEqual(await call('activateAdmin', { id: reserved.id, password }), {});
  assert((await call('reset', { id: admin.id })).error);
  const db = new DatabaseSync(join(dir, 'accounts.sqlite'));
  const insert = db.prepare('INSERT INTO audit VALUES(?,?,?,?)');
  for (let i = 0; i < 215; i++) insert.run('2025-05-10T02:00:00Z', 'AuditActor', 'env.test', 'item' + i);
  db.close();
  const history = await call('audit', {
    keyword: 'auditactor',
    start: '2025-05-10',
    end: '2025-05-10',
    page: 5,
  });
  assert.equal(history.total, 215);
  assert.equal(history.audit.length, 15);
  assert.equal(history.audit.at(-1).target, 'item0');
  assert.equal((await call('audit', { keyword: '保存测试', codes: ['env.test'] })).total, 215);
  assert.equal((await call('audit', { keyword: 'item214' })).total, 1);
  assert.equal((await call('audit', { end: '2025-05-09' })).total, 0);
  assert((await call('audit', { start: '2025-05-10', end: '2025-05-09' })).error);
  for (const username of ['owner', 'admin', admin.username])
    assert.equal((await call('login', { username, password })).user.role, 'admin');
  console.log('Matching passwords accepted for admin creation, editing, activation and login');
  grant = (await call()).match(/vt-management" content="([^"]+)/)[1];
  assert((await call('users')).users.length > 0);
  assert((await call('clearAudit', { confirm: true })).cleared > 215);
  assert.equal((await call('audit')).total, 0);
  console.log('Project root, tester default, admin sign-in and audit history OK');
  console.log('Account create/bulk/edit, self exclusion, normalization, stable login OK');
} finally {
  account.close();
  rmSync(dir, { recursive: true, force: true });
}
