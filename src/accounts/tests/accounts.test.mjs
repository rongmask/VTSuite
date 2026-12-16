import test from 'node:test';
import assert from 'node:assert/strict';
import { get, createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAccounts } from '../backend/accounts.mjs';
import { DatabaseSync } from 'node:sqlite';
import { recover } from '../recovery.mjs';

test('local concurrent logins, per-user chat, password revocation', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'vt-accounts-'));
  let api;
  const http = createServer((req, res) => api.handle(req, res, () => res.end()));
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve));
  const port = http.address().port,
    origin = 'http://127.0.0.1:' + port;
  const web = {
    webServer: { port, protocol: 'http:' },
    connection: { createPeer: () => ({ id: randomUUID(), dispose() {} }) },
    get: (k) =>
      k === 'llm'
        ? {
            async *stream({ messages }) {
              yield { type: 'text-delta', text: messages.map((m) => m.content[0].text).join(' ') };
            },
          }
        : { currentSelection: () => ({ model: 'mock', provider: 'local' }) },
  };
  api = createAccounts(web, {}, dir);
  t.after(() => {
    api.close();
    http.close();
    rmSync(dir, { recursive: true, force: true });
  });
  function client() {
    let cookie = '',
      grant;
    return async (op, args = {}) => {
      if (op === 'accountPage')
        return new Promise((resolve, reject) => {
          get(origin + '/account', { headers: { cookie, 'sec-fetch-mode': 'navigate' } }, (res) => {
            let html = '';
            res.on('data', (c) => (html += c));
            res.on('end', () => {
              grant = html.match(/name="vt-management" content="([^"]+)"/)?.[1];
              resolve(!!grant);
            });
          }).on('error', reject);
        });
      const r = await fetch(origin + '/vt-local', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin, cookie },
        body: JSON.stringify({ op, ...args, grant }),
      });
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const data = await r.json();
      if (data.grant) grant = data.grant;
      return data;
    };
  }
  const a = client(),
    b = client(),
    c = client(),
    password = randomUUID();
  const testPassword = readFileSync(join(dir, 'initial-password.txt'), 'utf8').trim();
  const code = readFileSync(join(dir, 'setup.txt'), 'utf8');
  assert((await a('setup', { code: 'invalid' })).error);
  assert.equal(
    (await a('setup', { code, username: 'testAdmin', name: 'admin', password })).user.role,
    'admin',
  );
  assert((await a('users')).error);
  assert(await a('accountPage'));
  assert((await a('me')).remind);
  assert(!(await a('me')).remind);
  const extra = (await a('users')).users.find((u) => u.username === 'admin');
  assert(extra.disabled);
  const other = client(),
    otherPassword = randomUUID();
  assert((await other('login', { username: 'admin', password: testPassword })).error);
  assert((await a('activateAdmin', { id: extra.id, password: testPassword })).error);
  assert.deepEqual(await a('activateAdmin', { id: extra.id, password }), {});
  assert.deepEqual(await a('disableAdmin', { id: extra.id }), {});
  assert.deepEqual(await a('activateAdmin', { id: extra.id, password: otherPassword }), {});
  assert.equal((await other('login', { username: 'admin', password: otherPassword })).user.role, 'admin');
  assert(await other('accountPage'));
  assert.equal((await other('users')).users.length, 2);
  assert.deepEqual(await a('disableAdmin', { id: extra.id }), {});
  assert(!(await other('me')).user);
  for (const role of ['tester', 'viewer'])
    assert.deepEqual(await a('save', { role, username: role, name: role, password }), {});
  const [x, y] = await Promise.all([
    b('login', { username: 'tester', password }),
    c('login', { username: 'viewer', password }),
  ]);
  assert.notEqual(x.user.id, y.user.id);
  for (const user of [b, c]) {
    assert.equal(await user('accountPage'), false);
    for (const op of ['users', 'reset', 'save', 'activateAdmin', 'clearAudit', 'issueBackup']) {
      assert((await user(op, { confirm: true, password })).error);
    }
  }
  await Promise.all([b('chat', { content: 'alpha' }), c('chat', { content: 'beta' })]);
  const r = await b('chat', { content: 'gamma' });
  assert.equal(r.messages.at(-1).content, 'alpha alpha gamma');
  assert.deepEqual(
    (await c('history', { uid: x.user.id })).messages.map((m) => m.content),
    ['beta', 'beta'],
  );
  assert.equal((await a('history')).messages.length, 0);
  assert((await c('users')).error);
  assert((await c('clearAudit', { confirm: true })).error);
  assert((await c('issueBackup', { password })).error);
  assert((await a('clearAudit')).error);
  const tmpdb = new DatabaseSync(join(dir, 'accounts.sqlite'));
  for (let i = 0; i < 210; i++) tmpdb.prepare("INSERT INTO audit VALUES('test','test','test','test')").run();
  assert.equal((await a('audit')).audit.length, 50);
  assert((await a('clearAudit', { confirm: true })).cleared > 210);
  assert.equal(tmpdb.prepare('SELECT count(*) AS n FROM audit').get().n, 0);
  assert.equal((await a('audit')).audit.length, 0);
  assert.equal((await b('history')).messages.length, r.messages.length);
  const expired = await a('issueBackup', { password });
  const fresh = await a('issueBackup', { password });
  assert.equal(fresh.version, 2);
  assert(!JSON.stringify(fresh).includes(password));
  assert((await client()('backupLogin', expired)).error);
  const results = await Promise.all([client()('backupLogin', fresh), client()('backupLogin', fresh)]);
  assert.equal(results.filter((x) => x.user?.role === 'admin').length, 1);
  assert.equal(tmpdb.prepare('SELECT count(*) AS n FROM backupKeys').get().n, 0);
  const beforeReset = await a('issueBackup', { password });
  tmpdb.close();
  const newer = randomUUID();
  assert.deepEqual(await b('password', { old: password, password: newer }), {});
  assert(!(await b('me')).user);
  assert((await b('login', { username: 'tester', password })).error);
  assert.equal((await b('login', { username: 'tester', password: newer })).user.id, x.user.id);
  await a('save', { ...x.user, password });
  assert(!(await b('me')).user);
  await a('delete', { id: y.user.id });
  assert(!(await c('me')).user);
  assert.equal((await a('me')).user.role, 'admin');
  assert((await a('bulk', { names: '张三，李四,王五，张 三' })).error);
  assert((await a('save', { name: '王小明', role: 'tester' })).error === undefined);
  assert((await a('bulk', { names: '陈一，王小明' })).error);
  assert((await a('save', { name: '王小明', role: 'tester' })).error);
  assert((await a('users')).users.some((u) => u.username === 'wangxiaoming'));
  const created = await a('bulk', { names: '张三，李四,王五，陈一，赵明，张山，张珊' });
  assert.deepEqual(
    created.created.map((r) => r.username),
    ['zhangsan', 'lisi', 'wangwu', 'chenyi', 'zhaoming', 'zhangshan', 'zhangshan2'],
  );
  const first = (await b('login', { username: 'zhangsan', password: testPassword })).user;
  assert.equal(first.unit, '示例单位');
  assert.equal(first.role, 'tester');
  assert((await b('history')).messages);
  assert((await b('reset', { id: first.id })).error);
  assert((await a('reset', { id: (await a('me')).user.id })).error);
  assert((await b('password', { old: testPassword, password: '1234567' })).error);
  assert.deepEqual(await b('password', { old: testPassword, password: '12345678' }), {});
  assert((await b('login', { username: 'zhangsan', password: '12345678' })).user);
  await a('reset', { id: first.id });
  assert(!(await b('me')).user);
  assert.equal((await b('login', { username: 'zhangsan', password: testPassword })).user.id, first.id);
  const fixture = new DatabaseSync(join(dir, 'accounts.sqlite'));
  const scratch = new DatabaseSync(':memory:');
  try {
    for (const table of ['users', 'audit', 'messages']) {
      scratch.exec(fixture.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(table).sql);
      for (const row of fixture.prepare('SELECT * FROM ' + table).all()) {
        const values = Object.values(row);
        scratch
          .prepare('INSERT INTO ' + table + ' VALUES(' + values.map(() => '?').join(',') + ')')
          .run(...values);
      }
    }
    const replacement = randomUUID();
    assert.throws(() => recover(scratch, '张三', replacement));
    assert.throws(() => recover(scratch, 'testAdmin', testPassword, testPassword));
    assert.throws(() => recover(scratch, 'testAdmin', '123'));
    recover(scratch, 'testAdmin', replacement);
    assert.deepEqual(
      scratch.prepare('SELECT * FROM messages').all(),
      fixture.prepare('SELECT * FROM messages').all(),
    );
    assert.deepEqual(
      scratch.prepare("SELECT * FROM users WHERE role!='admin'").all(),
      fixture.prepare("SELECT * FROM users WHERE role!='admin'").all(),
    );
    assert.equal(
      scratch.prepare('SELECT action FROM audit ORDER BY rowid DESC LIMIT 1').get().action,
      '本机管理员授权重置密码',
    );
    const updated = scratch.prepare("SELECT id,salt,digest FROM users WHERE role='admin'").get();
    fixture
      .prepare('UPDATE users SET salt=?,digest=? WHERE id=?')
      .run(updated.salt, updated.digest, updated.id);
    assert(!(await a('me')).user);
    assert((await client()('backupLogin', beforeReset)).error);
    assert((await a('login', { username: 'testAdmin', password })).error);
    assert.equal((await a('login', { username: 'testAdmin', password: replacement })).user.id, updated.id);
    await a('accountPage');
    const file = await a('issueBackup', { password: replacement }),
      restored = client(),
      nextPassword = randomUUID();
    await restored('backupLogin', file);
    assert((await restored('me')).recovery);
    for (const op of ['users', 'models', 'history', 'clearAudit']) assert((await restored(op)).error);
    assert((await restored('password', { password: replacement })).error);
    assert((await restored('password', { password: nextPassword })).user);
    assert(!(await restored('me')).recovery);
    assert(!(await a('me')).user);
    assert((await a('login', { username: 'testAdmin', password: replacement })).error);
    assert((await a('login', { username: 'testAdmin', password: nextPassword })).user);
    assert.equal((await b('me')).user.id, first.id);
  } finally {
    fixture.close();
    scratch.close();
  }
});
