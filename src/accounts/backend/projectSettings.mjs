import { normalize, isAbsolute } from 'node:path';
import { access, mkdir, constants } from 'node:fs/promises';
import { projectRoot } from '../../interfaces/projectRoot.mjs';

export async function projectSettings({ op, services, s, u, b, text, check, Notice, authorize, audit }) {
  const { catalog } = services;
  const signal = s.abort.signal;
  if (op === 'projectRoot') return { root: projectRoot(catalog, await catalog.load(signal)) };
  const input = text(b.root, 32767);
  check(
    isAbsolute(input) && (process.platform !== 'win32' || /^[A-Za-z]:[\\/]/.test(input)),
    '请填写服务器本地绝对路径，例如 D:\\Test',
  );
  const root = normalize(input);
  const saved = await catalog.change(signal, async (data) => {
    check(projectRoot(catalog, data) === b.previous, '工程根目录已变更，请刷新后重试');
    try {
      await mkdir(root, { recursive: true });
      await access(root, constants.R_OK | constants.W_OK);
    } catch {
      throw new Notice('无法创建或读写目录，请检查路径与服务器权限');
    }
    authorize(s);
    data.projectRoot = root;
    return { root };
  });
  audit(u, '修改工程根目录', root);
  return saved;
}
