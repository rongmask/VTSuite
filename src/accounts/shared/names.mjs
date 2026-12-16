import { pinyin } from 'pinyin-pro';
export const nameKey = (name) => name.normalize('NFKC').replace(/\s+/gu, '').toLowerCase();
export function loginName(name, used) {
  const base = pinyin(nameKey(name).replace(/·/gu, ''), {
    toneType: 'none',
    mode: 'surname',
    v: true,
    separator: '',
  }).toLowerCase();
  if (!/^[a-z0-9_.-]+$/.test(base) || base.length > 40) return '';
  let username = base;
  for (let i = 2; used.has(username); i++) username = base.slice(0, 40 - String(i).length) + i;
  return username;
}
