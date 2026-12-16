import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { checkVersion, find, required, changeDetails } from '../../../common/backend/catalog.mjs';
export function testOptions(data, details) {
  return {
    stage: details.testOptions?.stage ?? ['模样阶段', '初样阶段', '正样阶段'],
    category: details.testOptions?.category ?? [
      ...new Set(['调试', '功能性能测试', '环境试验', ...(data.testCategories ?? [])]),
    ],
  };
}

export async function basic(operation, args, signal, { catalog, project, actor }) {
  const { modelId } = args;
  const creator = actor.username;
  if (operation === 'env.model') {
    const name = required(args.name, '型号名称');
    const code = required(args.code, '型号代号');
    if (/[<>:"/\\|?*\x00-\x1F]|[. ]$/.test(code) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(code))
      throw Error('型号代号不能用作目录名');
    const profile = {
      subsystem: required(args.subsystem, '分系统名称'),
      owner: required(args.owner, '型号负责人'),
      unit: required(args.unit, '所属单位'),
    };
    if (!modelId) {
      const rootPath = required(args.rootPath, '服务器主目录', 32767);
      if (!path.isAbsolute(rootPath)) throw Error('请填写服务器上的绝对路径');
      return project.initialize(
        {
          name,
          code,
          rootPath,
          profile: { ...profile, creator, creatorId: actor.id, creatorName: actor.name, modifiedBy: actor },
          initializeGit: args.initializeGit === true,
        },
        signal,
      );
    }
    return catalog.change(signal, (data) => {
      const model = find(data.models, modelId);
      checkVersion(model.updatedAt, args.updatedAt);
      if (data.models.some((m) => m.id !== modelId && m.code.toLowerCase() === code.toLowerCase()))
        throw Error('型号代号已存在');
      Object.assign(model, {
        name,
        code,
        profile: { ...model.profile, ...profile, modifiedBy: actor },
        updatedAt: new Date().toISOString(),
      });
      return { status: 'OK', modelId };
    });
  }

  return changeDetails(catalog, signal, modelId, ({ data, details, now }) => {
    const records = (details.records ??= []);
    if (operation === 'env.options') {
      const { field, values, previous } = args;
      if (!['stage', 'category'].includes(field)) throw Error('无效选项');
      checkVersion(JSON.stringify(testOptions(data, details)[field]), JSON.stringify(previous));
      if (!Array.isArray(values) || !values.length) throw Error('请至少保留一项');
      const names = values.map((s) => required(s, '选项名称'));
      if (new Set(names).size !== names.length) throw Error('名称重复');
      (details.testOptions ??= {})[field] = names;
      return { status: 'OK', options: testOptions(data, details) };
    }
    if (operation === 'env.test') {
      const date = required(args.date, '测试日期');
      if (
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date
      )
        throw Error('测试日期无效');
      const category = required(args.category, '测试类别');
      const stage = required(args.stage, '测试阶段');
      const location = required(args.location, '测试位置', 500);
      const note = String(args.note ?? '').trim();
      if (note.length > 4000) throw Error('备注最多 4000 字');
      const prior = records.find((record) => record.id === args.recordId);
      if (args.recordId && !prior) throw Error('测试记录不存在');
      if (!prior && args.requestId && records.some((r) => r.requestId === args.requestId))
        return { status: 'OK', record: records.find((r) => r.requestId === args.requestId) };
      if (prior) checkVersion(prior.updatedAt, args.updatedAt);
      const taskName =
        prior && !prior.taskName && !args.taskName ? '' : required(args.taskName, '测试任务名称');
      const options = testOptions(data, details);
      if (stage !== prior?.stage && !options.stage.includes(stage)) throw Error('请重新选择测试阶段');
      if (category !== prior?.category && !options.category.includes(category))
        throw Error('请重新选择测试类别');
      const record = prior ?? { id: randomUUID(), requestId: args.requestId, createdAt: now, rounds: [] };
      if (!prior) record.createdBy = actor;
      Object.assign(record, {
        taskName,
        date,
        category,
        location,
        note,
        stage,
        updatedAt: now,
        modifiedBy: actor,
      });
      if (!prior) records.push(record);
      return { status: 'OK', record };
    }
    throw Error('未知测试操作');
  });
}
