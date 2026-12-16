import { chatRequest } from '../../assistant/entry.mjs';
import { queryAudit } from './audit.mjs';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { mkdirSync, readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

import { projectSettings } from './projectSettings.mjs';
import { loginName, nameKey } from '../shared/names.mjs';

const peers = new Map();
const identity = (u) => ({ id: u.id, username: u.username, name: u.name });
export function actor(ctx) {
  const s = peers.get(ctx.invocation?.peer?.id);
  if (!s || s.until <= Date.now()) throw Error('请重新登录');
  return { ...identity(s.user), native: s.user.native, role: s.user.role };
}
export function logAction(ctx, action, target) {
  const session = peers.get(ctx.invocation?.peer?.id);
  if (session) session.audit(session.user, action, target);
}
const secret = () => randomBytes(32).toString('base64url');
const derive = promisify(scrypt);
const hash = (pw, salt) => derive(pw, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
class Notice extends Error {}
function check(ok, msg = '请求无效') {
  if (!ok) throw new Notice(msg);
}
function text(v, n = 64) {
  check(typeof v === 'string' && v.trim() && v.length <= n);
  return v.trim();
}

const publicFields = 'id,username,name,unit,role,disabled';
export function connectAccounts(ctx) {
  ctx.inject(['connection', 'connection.authentication', 'webServer', 'remoteAccess'], (web) => {
    const role = {
      name: 'vtsuite:business',
      resource: 'global',
      actions: [
        'commands/list',
        'llm/listConfigurableProviders',
        'llm/listProviders',
        'desktopFiles/canOpen',
        'session/list',
        'session/search',
        'session/create',
        'session/control',
        'directoryPicker/pick',
        'models/catalog',
        'pluginEvents/follow',
        'productAnalytics/enabled',
        'productAnalytics/watchPolicy',
        'workspace/follow',
        ...['Library', 'Events', 'Testing', 'History', 'Monitoring', 'Tm', 'Tc'].map(
          (n) => 'vtsuite' + n + '/request',
        ),
      ],
    };
    // Share this profile's workspace conversations, keeping DSH host administration separate.
    const workspaceRole = {
      name: 'vtsuite:workspace',
      resource: 'workspace',
      actions: ['workspace/follow', 'session/create'],
    };
    const conversation = {
      name: 'vtsuite:conversation',
      resource: 'session',
      actions: [
        'commands/list',
        'goals/get',
        'job/list',
        'job/follow',
        'session/create',
        'session/control',
        'session/list',
        'session/search',
        'session/events',
        'session/follow',
        'session/observeEvent',
        'session/observeProjections',
        'session/observeState',
        'session/page',
        'session/projections',
        'session/state',
        'session/wait',
        'workspace/follow',
        'session/prompt',
        'session/cancel',
        'session/rename',
        'session/updateQueue',
        'session/selectModel',
        'sessionReferenceResolver/candidates',
        'skills/list',
        'toolResults/watch',
        'userQuestions/attachWait',
        'userQuestions/answer',
        'event:api-session/activity',
        'event:api-session/added',
        'event:api-session/error',
        'event:api-session/removed',
        'event:api-session/status',
        'vtsuiteLibrary/request',
      ],
    };
    const registry = ctx.get('workspaceRegistry');
    web.remoteAccess.registerPolicy('vt-business', {
      bindings() {
        const workspaces = registry.list();
        const ids = new Set(workspaces.flatMap((w) => w.sessionIds));
        return [
          { role, resource: { kind: 'global' } },
          ...workspaces.map((w) => ({ role: workspaceRole, resource: { kind: 'workspace', id: w.id } })),
          ...Array.from(ids, (id) => ({ role: conversation, resource: { kind: 'session', id } })),
        ];
      },
    });
    web.on('domain/changed', (change) => {
      if (change.domain === 'workspace') web.remoteAccess.invalidate();
    });
    const dir = join(process.env.DSH_HOME, 'vtsuite-local');
    const api = createAccounts(web, ctx.get('vtsuiteLibrary'), dir);
    web.effect(() => () => api.close());
    web.connection.authentication.register({ authenticate: (req) => api.session(req)?.peer ?? undefined });
    web.on('webserver/request', api.handle);
    web.on('webserver/entry-url', (url, entries) =>
      entries.push({ label: 'dsh web', url: String(url), open: true }),
    );
  });
}
export function createAccounts(web, services, dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const passwordFile = join(dir, 'initial-password.txt');
  if (!existsSync(passwordFile)) writeFileSync(passwordFile, secret(), { mode: 0o600, flag: 'wx' });
  const initialPassword = readFileSync(passwordFile, 'utf8').trim();
  check(initialPassword.length >= 8 && initialPassword.length <= 128, '请检查本地初始密码配置');
  const keyFile = join(dir, 'setup.txt');
  const db = new DatabaseSync(join(dir, 'accounts.sqlite'));
  db.exec(
    'CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE, name TEXT, unit TEXT, role TEXT, disabled INTEGER, salt TEXT, digest BLOB); CREATE TABLE IF NOT EXISTS audit(time TEXT,actor TEXT,action TEXT,target TEXT); CREATE TABLE IF NOT EXISTS messages(uid TEXT,role TEXT,content TEXT);',
  );
  db.exec(
    'CREATE TABLE IF NOT EXISTS backupKeys(uid TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, revision TEXT NOT NULL)',
  );
  const fingerprint = (key) => createHash('sha256').update(key).digest('hex');
  const query = (sql) => db.prepare(sql);
  const empty = () => !query('SELECT 1 FROM users LIMIT 1').get();
  const primaryId = () => query("SELECT id FROM users WHERE role='admin' ORDER BY rowid LIMIT 1").get()?.id;
  function reserveAdmin() {
    if (!primaryId() || query("SELECT id FROM users WHERE username='admin'").get()) return;
    query("INSERT INTO users VALUES(?,'admin','管理员','示例单位','admin',1,?,?)").run(
      randomUUID(),
      secret(),
      randomBytes(64),
    );
  }
  reserveAdmin();
  if (empty() && !existsSync(keyFile)) writeFileSync(keyFile, secret(), { mode: 0o600, flag: 'wx' });
  const sessions = new Map(),
    pending = new Set(),
    failures = [];
  const audit = (user, action, target = '') =>
    query('INSERT INTO audit VALUES(?,?,?,?)').run(
      new Date().toISOString(),
      user.username,
      action,
      String(target).slice(0, 160),
    );
  const session = (req) => {
    const cookie = req.headers.get?.('cookie') ?? req.headers.cookie ?? '';
    const token = cookie.match(/(?:^|;\s*)vt07dev=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
    const s = sessions.get(token);
    return valid(s) ? s : undefined;
  };
  const activeSalt = query('SELECT salt FROM users WHERE id=? AND disabled=0');
  function valid(s) {
    if (!s || !sessions.has(s.token)) return false;
    try {
      if (s.until > Date.now() && (s.user.role !== 'admin' || activeSalt.get(s.user.id)?.salt === s.salt))
        return true;
    } catch {
      /* Revoke when the credential cannot be verified. */
    }
    revoke(s);
    return false;
  }
  function revoke(s) {
    sessions.delete(s.token);
    if (s.peer) {
      peers.delete(s.peer.id);
      void s.peer.dispose();
    }
    s.abort.abort();
  }
  const timer = setInterval(() => {
    for (const s of sessions.values()) valid(s);
  }, 2000);
  const cookie = (res, value, seconds) =>
    res.setHeader(
      'Set-Cookie',
      'vt07dev=' +
        value +
        '; HttpOnly; Path=/; SameSite=Strict; Max-Age=' +
        seconds +
        (web.webServer.protocol === 'https:' ? '; Secure' : ''),
    );
  const getUser = (id) => query('SELECT ' + publicFields + ' FROM users WHERE id=?').get(id);
  function authorize(s) {
    check(valid(s), '请重新登录');
  }
  function credentials(pw) {
    check(
      typeof pw === 'string' && pw.length >= 8 && pw.length <= 128 && pw.trim().length >= 8,
      '密码需为 8 至 128 位',
    );
    return pw;
  }
  let writes = Promise.resolve(),
    queued = 0;
  function signIn(row, op, s, res) {
    if (s) revoke(s);
    const user = getUser(row.id),
      token = secret();
    const recovery = op === '备份登录';
    const duration = recovery ? 600 : 28800;
    user.native = user.role === 'admin' && user.id === primaryId();
    const peer = recovery
      ? undefined
      : user.native
        ? web.connection.createPeer({ principal: { kind: 'owner' } })
        : web.connection.createPeer({
            principal: { kind: 'vt-business', userId: user.id },
            interactions: 'answer',
          });
    const item = {
      user,
      token,
      peer,
      salt: row.salt,
      recovery,
      until: Date.now() + duration * 1000,
      abort: new AbortController(),
      audit,
    };
    sessions.set(token, item);
    if (peer) peers.set(peer.id, item);
    cookie(res, token, duration);
    audit(user, op);
    return { user };
  }
  async function accounts(op, b, s, res) {
    const u = s?.user;
    if (op === 'backupLogin') {
      const key = text(b.key, 43);
      check(/^[a-zA-Z0-9_-]{43}$/.test(key), '备份文件格式错误');
      const used = query(
        "DELETE FROM backupKeys WHERE fingerprint=? AND EXISTS (SELECT 1 FROM users WHERE users.id=backupKeys.uid AND users.salt=backupKeys.revision AND role='admin' AND disabled=0) RETURNING uid,revision",
      ).get(fingerprint(key));
      const row =
        used &&
        query("SELECT id,salt FROM users WHERE id=? AND salt=? AND role='admin' AND disabled=0").get(
          used.uid,
          used.revision,
        );
      check(row, '备份文件已使用、已失效或不属于此实例');
      return signIn(row, '备份登录', s, res);
    }
    if (op === 'login' || op === 'setup') {
      while (failures.length && Date.now() - failures[0] > 60000) failures.shift();
      check(failures.length < 12, '尝试次数过多，请稍后再试');
      failures.push(Date.now());
      const username = text(b.username, 40);
      if (op === 'setup') {
        check(b.password !== initialPassword, '管理员不能使用默认密码');
        check(empty() && readFileSync(keyFile, 'utf8').trim() === b.code?.trim(), '初始化码无效');
        check(/^[\p{L}\p{N}_.-]+$/u.test(username), '账号格式无效');
        const salt = secret(),
          digest = await hash(credentials(b.password), salt);
        check(empty());
        query('INSERT INTO users VALUES(?,?,?,?,?,0,?,?)').run(
          randomUUID(),
          username,
          text(b.name),
          String(b.unit || '示例单位').slice(0, 100),
          'admin',
          salt,
          digest,
        );
        reserveAdmin();
        unlinkSync(keyFile);
      }
      const row = query('SELECT * FROM users WHERE username=?').get(username);
      const digest = await hash(String(b.password || '').slice(0, 129), row?.salt ?? secret());
      if (
        !row ||
        row.disabled ||
        !timingSafeEqual(row.digest, digest) ||
        activeSalt.get(row.id)?.salt !== row.salt
      ) {
        audit({ username }, '登录失败');
        throw new Notice('账号或密码错误');
      }
      failures.pop();
      return signIn(row, op, s, res);
    }
    authorize(s);
    if (op === 'logout') {
      revoke(s);
      cookie(res, '', 0);
      audit(u, op);
      return {};
    }
    if (op === 'password') {
      const row = query('SELECT * FROM users WHERE id=?').get(u.id);
      if (s.recovery) {
        check(
          !timingSafeEqual(row.digest, await hash(credentials(b.password), row.salt)),
          '请使用与原密码不同的新密码',
        );
      } else check(timingSafeEqual(row.digest, await hash(credentials(b.old), row.salt)), '原密码有误');
      check(u.role !== 'admin' || b.password !== initialPassword, '管理员不能使用默认密码');
      check(b.old !== b.password, '新密码不能与原密码相同');
      const salt = secret(),
        digest = await hash(credentials(b.password), salt);
      authorize(s);
      check(
        query('UPDATE users SET salt=?,digest=? WHERE id=? AND salt=?').run(salt, digest, u.id, row.salt)
          .changes === 1,
        '请重新登录',
      );
      for (const other of sessions.values()) if (other.user.id === u.id) revoke(other);
      if (s.recovery) return signIn({ id: u.id, salt }, '备份恢复后修改密码', null, res);
      audit(u, op);
      cookie(res, '', 0);
      return {};
    }
    check(u.role === 'admin', '无管理权限');
    check(s.grant && s.grant === b.grant, '请从账户管理页操作');
    if (op === 'activateAdmin' || op === 'disableAdmin') {
      const target = getUser(text(b.id));
      check(
        u.native && target?.role === 'admin' && target.username === 'admin' && target.id !== u.id,
        '不能修改此账号',
      );
      if (op === 'activateAdmin') {
        check(target.disabled, '账号已启用');
        const password = credentials(b.password);
        check(password !== initialPassword, '管理员不能使用默认密码');
        const salt = secret(),
          digest = await hash(password, salt);
        authorize(s);
        query('UPDATE users SET salt=?,digest=?,disabled=0 WHERE id=?').run(salt, digest, target.id);
        audit(u, '启用管理员', target.username);
      } else {
        query('UPDATE users SET disabled=1,salt=?,digest=? WHERE id=?').run(
          secret(),
          randomBytes(64),
          target.id,
        );
        for (const other of sessions.values()) if (other.user.id === target.id) revoke(other);
        audit(u, '停用管理员', target.username);
      }
      return {};
    }
    if (op === 'projectRoot' || op === 'saveRoot')
      return projectSettings({ op, services, s, u, b, text, check, Notice, authorize, audit });
    if (op === 'audit') return queryAudit(b, query, check);
    if (op === 'clearAudit') {
      check(b.confirm === true, '请确认清空操作日志');
      const { changes } = query('DELETE FROM audit').run();
      return { cleared: changes };
    }
    if (op === 'issueBackup') {
      while (failures.length && Date.now() - failures[0] > 60000) failures.shift();
      check(failures.length < 12, '尝试次数过多，请稍后再试');
      const row = query('SELECT * FROM users WHERE id=?').get(u.id);
      if (!timingSafeEqual(row.digest, await hash(credentials(b.password), row.salt))) {
        failures.push(Date.now());
        audit(u, '备份验证失败');
        throw new Notice('密码有误');
      }
      authorize(s);
      const key = secret();
      for (const other of sessions.values()) if (other.recovery && other.user.id === u.id) revoke(other);
      query('INSERT OR REPLACE INTO backupKeys(uid,fingerprint,revision) VALUES(?,?,?)').run(
        u.id,
        fingerprint(key),
        row.salt,
      );
      audit(u, '下载账户备份');
      return { version: 2, key };
    }
    function allocate(names, editingId) {
      const rows = query('SELECT id,username,name FROM users')
        .all()
        .filter((row) => row.id !== editingId);
      const existing = new Set(rows.map((r) => nameKey(r.name)));
      const used = new Set(rows.map((r) => nameKey(r.username)));
      const seen = new Set(),
        duplicates = new Set();
      for (const name of names) {
        const key = nameKey(name);
        if (existing.has(key) || seen.has(key)) duplicates.add(name);
        seen.add(key);
      }
      check(!duplicates.size, '姓名重复或已存在：' + [...duplicates].join('、'));
      if (editingId) return;
      return names.map((name) => {
        const username = loginName(name, used);
        check(username, '无法生成账号，请检查姓名：' + name);
        used.add(username);
        return username;
      });
    }
    if (op === 'bulk') {
      const names = text(b.names, 5000)
        .split(/[,，]/u)
        .map((n) => n.trim())
        .filter(Boolean);
      check(names.length > 0 && names.length <= 100, '每批请输入 1 至 100 个姓名');
      check(
        names.every((n) => n.length <= 32 && /^[\p{L}\p{N}·_. -]+$/u.test(n)),
        '姓名格式无效',
      );
      const usernames = allocate(names);
      const created = [];
      for (const [i, name] of names.entries()) {
        const username = usernames[i];
        const password = initialPassword,
          salt = secret();
        created.push({ username, name, salt, digest: await hash(password, salt) });
      }
      authorize(s);
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const r of created) {
          query("INSERT INTO users VALUES(?,?,?,'示例单位','tester',0,?,?)").run(
            randomUUID(),
            r.username,
            r.name,
            r.salt,
            r.digest,
          );
          audit(u, '批量建号', r.username);
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
      return { created: created.map(({ name, username }) => ({ name, username })) };
    }
    if (op === 'users')
      return {
        users: query('SELECT ' + publicFields + ' FROM users').all(),
      };
    const old = b.id ? getUser(text(b.id)) : null;
    const managedAdmin = old?.role === 'admin' && u.native && old.id !== u.id && old.username !== 'admin';
    check(!b.id || (old && (old.role !== 'admin' || managedAdmin)), '不能修改此管理员');
    check(!managedAdmin || op !== 'reset', '管理员请在编辑时设置密码');
    if (op === 'reset') {
      check(old, '账号不存在');
      const password = initialPassword,
        salt = secret(),
        digest = await hash(password, salt);
      authorize(s);
      query('UPDATE users SET salt=?,digest=? WHERE id=?').run(salt, digest, old.id);
      for (const other of sessions.values()) if (other.user.id === old.id) revoke(other);
      audit(u, '重置密码', old.username);
      return { created: [{ name: old.name, username: old.username }] };
    }
    if (op === 'delete') {
      check(old);
      query('DELETE FROM users WHERE id=?').run(old.id);
    } else {
      if (!old && !b.role) b.role = 'tester';
      check(op === 'save' && ['tester', 'viewer', 'admin'].includes(b.role));
      if (b.role === 'admin' && (old?.role !== 'admin' || b.password)) {
        const pw = credentials(b.password);
        check(pw !== initialPassword, '管理员不能使用默认密码');
      }
      const name = text(b.name, 32);
      const allocated = allocate([name], old?.id);
      const username = old?.username ?? allocated[0];
      if (!old && b.username) check(b.username === username, '账号已变化，请刷新后重试');
      check(/^[\p{L}\p{N}_.-]+$/u.test(username), '账号格式无效');
      check(old || !query('SELECT id FROM users WHERE username=?').get(username), '账号已存在');
      if (!old && !b.password) b.password = initialPassword;
      const unit = String(b.unit || '示例单位')
        .trim()
        .slice(0, 100);
      const salt = secret(),
        digest = !old || b.password ? await hash(credentials(b.password), salt) : null;
      authorize(s);
      if (!old)
        query('INSERT INTO users VALUES(?,?,?,?,?,0,?,?)').run(
          randomUUID(),
          username,
          name,
          unit,
          b.role,
          salt,
          digest,
        );
      else {
        query('UPDATE users SET name=?,unit=?,role=?,disabled=? WHERE id=?').run(
          name,
          unit,
          b.role,
          +!!b.disabled,
          old.id,
        );
        if (digest) query('UPDATE users SET salt=?,digest=? WHERE id=?').run(salt, digest, old.id);
      }
    }
    if (old && (op === 'delete' || old.role !== b.role || b.disabled || b.password))
      query('DELETE FROM backupKeys WHERE uid=?').run(old.id);
    if (old) for (const other of sessions.values()) if (other.user.id === old.id) revoke(other);
    audit(
      u,
      op === 'delete'
        ? '删除账号'
        : !old
          ? '新增账号'
          : b.disabled
            ? '禁用账号'
            : b.password
              ? '重置密码'
              : '更新账号',
      old?.username ?? b.username,
    );
    return {};
  }
  async function dispatch(b, s, res) {
    const op = b.op;
    if (op === 'me') {
      const remind = !!(
        s?.user.role === 'admin' &&
        !s.recovery &&
        s.grant &&
        s.grant === b.grant &&
        !s.reminded
      );
      if (remind) s.reminded = true;
      return { user: s?.user, setup: empty(), recovery: !!s?.recovery, remind };
    }
    if (s?.recovery) check(op === 'password' || op === 'logout', '请先设置新密码');
    if (
      [
        'login',
        'setup',
        'save',
        'delete',
        'logout',
        'password',
        'users',
        'bulk',
        'reset',
        'clearAudit',
        'audit',
        'projectRoot',
        'saveRoot',
        'issueBackup',
        'backupLogin',
        'activateAdmin',
        'disableAdmin',
      ].includes(op)
    ) {
      if (['logout', 'users', 'audit', 'projectRoot'].includes(op)) return accounts(op, b, s, res);
      check(queued < 12, '请稍后重试');
      queued++;
      const job = writes.then(() => accounts(op, b, s, res));
      writes = job.catch(() => {});
      try {
        return await job;
      } finally {
        queued--;
      }
    }
    authorize(s);
    const u = s.user,
      signal = s.abort.signal;
    if (b.currentUser) check(b.currentUser === u.id, '请刷新登录状态');
    if (op === 'history' || op === 'chat')
      return chatRequest({ op, b, u, s, signal, web, pending, query, check, text, authorize, Notice });
    throw new Notice('无操作权限');
  }
  async function handle(req, res, next) {
    const url = new URL(req.url, 'http://localhost');
    const s = session(req);
    if (!['/', '/account', '/vt-chat', '/vt-local', '/vt-local.js', '/vt-local.css'].includes(url.pathname))
      return next();
    const origin = web.webServer.protocol + '//127.0.0.1:' + web.webServer.port;
    if (
      req.headers.host !== origin.split('//')[1] ||
      (req.headers.origin && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site'
    ) {
      res.writeHead(403);
      res.end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    if (url.pathname === '/' && url.searchParams.has('token')) {
      res.writeHead(303, { Location: '/' });
      res.end();
      return;
    }
    if (url.pathname === '/vt-chat') {
      res.writeHead(303, { Location: '/#vt-native' });
      res.end();
      return;
    }
    if (url.pathname === '/' && s?.peer) return next();
    if (url.pathname === '/vt-local') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      try {
        check(
          req.method === 'POST' &&
            req.headers.origin === origin &&
            req.headers['content-type'] === 'application/json',
        );
        let body = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body += chunk;
          check(body.length < 65536);
        }
        const result = await dispatch(JSON.parse(body), s, res);
        res.end(JSON.stringify(result));
      } catch (e) {
        res.statusCode = s ? 400 : 401;
        res.end(JSON.stringify({ error: e instanceof Notice ? e.message : '请求失败' }));
      }
      return;
    }
    if (url.pathname.startsWith('/vt-local.')) {
      const css = url.pathname.endsWith('css');
      res.setHeader('Content-Type', css ? 'text/css' : 'text/javascript');
      res.end(readFileSync(new URL(css ? './portal.css' : './portal.js', import.meta.url)));
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    const manage =
      url.pathname === '/account' &&
      s?.user.role === 'admin' &&
      !s.recovery &&
      req.headers['sec-fetch-mode'] === 'navigate';
    if (manage) s.grant ??= secret();
    res.end(
      '<!doctype html><html lang="zh"><meta charset="utf-8">' +
        (manage ? '<meta name="vt-management" content="' + s.grant + '">' : '') +
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>VTSuite · 本地账户</title><link rel="stylesheet" href="/vt-local.css"><div id="root"></div><script src="/vt-local.js"></script></html>',
    );
  }
  return {
    session,
    handle,
    close() {
      clearInterval(timer);
      for (const s of sessions.values()) revoke(s);
      db.close();
    },
  };
}
