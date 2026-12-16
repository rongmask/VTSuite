import test from 'node:test';
import assert from 'node:assert/strict';
import { environment } from '../../../framework/environment.mjs';

test('B4 按任务 ID 同步位置，保留其他任务、轮次和网络配置', async () => {
  const original = { id: 'task', location: 'A', rounds: [{ id: 'r1' }], updatedAt: 'old' };
  const details = { records: [original, { id: 'other', location: 'B' }], network: { revision: 'unchanged' } };
  const data = { models: [{ id: 'm', environment: details }] };
  const actor = { id: 'u', username: 'qa' };
  const services = { actor, catalog: { change: async (_, fn) => fn(data) } };
  const args = { modelId: 'm', recordId: 'task', updatedAt: 'old', location: 'C' };
  const save = () => environment('env.b4', args, null, services);
  const { record } = await save();
  assert.equal(record.id, 'task');
  assert.equal(record.b4.location, 'C');
  assert.equal(details.records[0].location, 'C');
  assert.equal(details.records[1].location, 'B');
  assert.equal(record.rounds[0].id, 'r1');
  assert.equal(details.network.revision, 'unchanged');
  await assert.rejects(save(), /另一窗口/);
  await assert.rejects(environment('env.b4', args, null, {}), /重新登录/);
});
