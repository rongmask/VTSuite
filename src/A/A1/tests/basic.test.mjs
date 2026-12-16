import test from 'node:test';
import assert from 'node:assert/strict';
import { basic, testOptions } from '../backend/basic.mjs';
import { sorted } from '../../../interfaces/selection.mjs';

test('A1 同名同日任务、重复提交和选项历史', async () => {
  const model = { id: 'm', code: 'qa' };
  const data = { models: [model] };
  const services = { catalog: { change: async (_, fn) => fn(data) }, actor: { id: 'u', username: 'qa' } };
  const call = (op, args) => basic(op, { modelId: 'm', ...args }, null, services);
  const options = testOptions(data, {});
  const fields = {
    taskName: '冒烟',
    date: '2026-01-12',
    location: 'L1',
    category: options.category[0],
    stage: options.stage[0],
  };
  const create = async (requestId) => (await call('env.test', { ...fields, requestId })).record;
  const one = await create('first');
  assert.equal((await create('first')).id, one.id);
  const two = await create('second');
  assert.notEqual(one.id, two.id);
  assert.deepEqual(one.rounds, []);
  assert.equal(model.environment.records.length, 2);
  assert.equal(
    sorted([
      { ...one, createdAt: '01' },
      { ...two, createdAt: '02' },
    ])[0].id,
    two.id,
  );
  await call('env.options', { field: 'stage', values: ['新版'], previous: options.stage });
  assert.equal(one.stage, fields.stage);
  await assert.rejects(create('third'), /阶段/);
  await assert.rejects(call('env.test', { ...fields, date: '2026-02-30' }), /日期/);
  await assert.rejects(call('env.test', { ...fields, taskName: '', stage: '新版' }), /任务名称/);
});
