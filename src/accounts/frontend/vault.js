const bytes = new TextEncoder();
const unpack = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
async function key(pass, salt) {
  const original = await crypto.subtle.importKey('raw', bytes.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    original,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}
export function backup(file) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'VTSuite-管理员-' + new Date().toISOString().slice(0, 10) + '.vtbackup';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export async function readBackup(file) {
  if (!file?.size || file.size > 8192) throw Error('请选择有效的账户备份文件');
  const data = JSON.parse(await file.text());
  if (data.version === 2 && typeof data.key === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(data.key)) return data;
  if (data.version === 1 && data.iv && data.salt && data.data) return data;
  throw Error('备份文件格式错误');
}
export async function restore(file, pass) {
  try {
    if (!file.size || file.size > 8192) throw Error();
    const { version, iv, salt, data } = JSON.parse(await file.text());
    if (version !== 1) throw Error();
    const raw = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: unpack(iv) },
      await key(pass, unpack(salt)),
      unpack(data),
    );
    const { username, password } = JSON.parse(new TextDecoder().decode(raw));
    return { username, password };
  } catch {
    throw Error('请检查备份文件和口令');
  }
}
