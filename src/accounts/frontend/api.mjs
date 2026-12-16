export const roles = { admin: '管理员', tester: '测试人员', viewer: '只读人员' };
export const labels = {
  setup: '初始化',
  login: '登录',
  logout: '退出',
  password: '修改密码',
  'env.test': '保存测试',
  'env.model': '保存型号',
  'env.b4': '环境状态',
  'env.options': '更新选项',
  'env.apply': '应用网络配置',
  'env.save': '保存网络配置',
};
export let identity;
export function setIdentity(user) {
  identity = user;
}
const grant = document.querySelector('meta[name="vt-management"]')?.content;
export async function api(op, args = {}) {
  const res = await fetch('/vt-local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...args,
      op,
      currentUser: identity?.id,
      grant: [
        'me',
        'users',
        'reset',
        'bulk',
        'save',
        'delete',
        'issueBackup',
        'clearAudit',
        'audit',
        'projectRoot',
        'saveRoot',
        'activateAdmin',
        'disableAdmin',
      ].includes(op)
        ? grant
        : undefined,
    }),
  });
  const data = await res.json();
  if (data.error) {
    if (identity && res.status === 401) location.replace('/');
    throw Error(data.error);
  }
  if (['logout', 'login', 'setup', 'password', 'backupLogin'].includes(op))
    localStorage.setItem('vt-login-change', crypto.randomUUID());
  return data;
}
