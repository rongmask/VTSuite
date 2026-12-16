import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { userInfo } from 'node:os';

function onlyAdmin(db) {
  const rows = db
    .prepare("SELECT id,username,salt,digest FROM users WHERE id=(SELECT id FROM users WHERE role='admin' ORDER BY rowid LIMIT 1) AND disabled=0")
    .all();
  if (rows.length !== 1) throw Error('无法确定唯一的启用中管理员，未修改账户。');
  return rows[0];
}

function approve() {
  if (process.platform !== 'win32') throw Error('需要本机 Windows 管理员授权。');
  const ps = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  // Only the fixed Windows confirmation runs elevated. No project scripts, database or user input.
  const confirmation = [
    "$ErrorActionPreference='Stop'",
    '$who=[Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())',
    'if(-not $who.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)){exit 1}',
    'Add-Type -AssemblyName System.Windows.Forms',
    "if([Windows.Forms.MessageBox]::Show('确认重置此电脑上 VTSuite V0.7 的管理员密码？旧密码及其登录会话将失效。','VTSuite · 管理员授权','YesNo','Warning','Button2') -eq 'Yes'){exit 37}",
    'exit 1',
  ].join(';');
  const script =
    "$ErrorActionPreference='Stop'; $p=Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -WorkingDirectory $PSHOME -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile -NonInteractive -STA -Command \"" +
    confirmation.replaceAll("'", "''") +
    '"\';if($p.ExitCode -ne 37){exit 1}';
  try {
    execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } catch {
    throw Error('未获得 Windows 管理员确认，未修改密码。');
  }
}

export function recover(db, username, password, initialPassword) {
  const account = onlyAdmin(db);
  if (username !== account.username) throw Error('管理员已变更，请重新打开工具。');
  if (
    typeof password !== 'string' ||
    password.trim().length < 8 ||
    password.length > 128 ||
    password === initialPassword
  )
    throw Error('请使用 8 至 128 位新密码，不能使用普通用户的默认密码。');
  // Only disposable in-memory test databases have no disk location.
  if (db.location() !== null) approve();
  const derive = (s) => scryptSync(password, s, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
  if (timingSafeEqual(account.digest, derive(account.salt))) throw Error('新密码与原密码相同，请重新输入。');
  const salt = randomBytes(32).toString('base64url'),
    digest = derive(salt);
  db.exec('BEGIN IMMEDIATE');
  try {
    const current = onlyAdmin(db);
    if (current.id !== account.id || current.salt !== account.salt || current.username !== account.username)
      throw Error('管理员信息已变更，请重新打开工具。');
    const result = db
      .prepare("UPDATE users SET salt=?,digest=? WHERE id=? AND role='admin' AND disabled=0 AND salt=?")
      .run(salt, digest, account.id, account.salt);
    if (result.changes !== 1) throw Error('保存失败。');
    db.prepare('INSERT INTO audit(time,actor,action,target) VALUES(?,?,?,?)').run(
      new Date().toISOString(),
      'Windows / ' + userInfo().username,
      '本机管理员授权重置密码',
      account.username,
    );
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
if (import.meta.main) {
  const file = join(import.meta.dirname, '..', '..', '.runtime','dsh-home', 'vtsuite-local', 'accounts.sqlite');
  try {
    if (!existsSync(file)) throw Error('找不到独立实例的账户库。');
    const inspect = process.argv[2] === '--account';
    const db = new DatabaseSync(file, { readOnly: inspect, timeout: 3000 });
    try {
      if (inspect) process.stdout.write(onlyAdmin(db).username);
      else {
        const data = [];
        for await (const chunk of process.stdin) data.push(chunk);
        const { username, password } = JSON.parse(Buffer.concat(data).toString('utf8'));
        recover(db, username, password, readFileSync(join(file,'..','initial-password.txt'),'utf8').trim());
      }
    } finally {
      db.close();
    }
  } catch (e) {
    process.stderr.write(
      /^[\u4e00-\u9fa5]/.test(e.message) ? e.message : '未能完成操作，请检查本地账户库或稍后重试。',
    );
    process.exitCode = 1;
  }
}
