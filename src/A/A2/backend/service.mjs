import os from 'node:os';
import { randomUUID } from 'node:crypto';
import { validateNetwork } from '../shared/network.mjs';
import { adapterSnapshot, adapters, existingNetwork } from './adapters.mjs';
import { required, checkVersion, changeDetails } from '../../../common/backend/catalog.mjs';
import { transport } from './transport.mjs';
import { networkLog, openNetworkLogs, flushNetworkLog } from './network-log.mjs';

async function startChannels(model, network, nics, stage, operator) {
  const context = {
    阶段: stage,
    型号: model.code || model.id,
    型号ID: model.id,
    配置版本: network.runtimeVersion,
    操作人: operator,
  };
  try {
    const runtime = await transport.apply(
      model.id,
      network.active,
      nics,
      network.runtimeVersion,
      (event, details) => networkLog(event, { ...context, ...details }),
    );
    await networkLog('通道启动检查', {
      ...context,
      启用数: runtime.channels.length,
      启动失败数: runtime.channels.filter((c) => c.startFailed).length,
    });
    return runtime;
  } catch (err) {
    await networkLog('网络启动失败', { ...context, 原因: err.message, 错误码: err.code });
    throw err;
  }
}

export function connectNetwork(ctx) {
  const { catalog } = ctx.get('vtsuiteLibrary');
  ctx.effect(() => {
    const controller = new AbortController();
    const start = async () => {
      const { nics } = await adapterSnapshot();
      if (controller.signal.aborted) return;
      const data = await catalog.load(controller.signal);
      for (const model of data.models) {
        const network = model.environment?.network;
        if (!network?.runtimeVersion || controller.signal.aborted) continue;
        try {
          await startChannels(model, network, nics, '重启恢复', '系统');
        } catch (err) {
          console.error('A2 恢复失败', model.id, err.message);
        }
      }
    };
    start().catch((e) => {
      if (!controller.signal.aborted) networkLog('服务初始化失败', { 原因: e.message, 错误码: e.code });
    });
    return () => {
      controller.abort();
      return transport.dispose().then(flushNetworkLog);
    };
  });
}
export const releaseNetwork = (id) => transport.remove(id);

export async function readNetwork(data, model) {
  const { nics, disconnected } = await adapterSnapshot();
  const network = model?.environment?.network ?? {
    active: await existingNetwork(model ?? {}, nics),
    revision: '',
  };
  return {
    nics,
    disconnected,
    network,
    hostName: data.hostName || os.hostname(),
    runtime: transport.status(model?.id),
  };
}

export async function networkRequest(operation, args, signal, { catalog, actor }) {
  const { modelId } = args;
  const creator = actor.username;
  if (operation === 'env.openNetworkLogs') return openNetworkLogs();
  if (operation === 'env.runtime') {
    if (!modelId) throw Error('请选择型号');
    return { status: 'OK', runtime: transport.status(modelId) };
  }
  if (operation === 'env.hostName') {
    const name = required(args.name, '本机名称', 64);
    if (/[\x00-\x1f\x7f]/.test(name)) throw Error('本机名称包含无效字符');
    return catalog.change(signal, (data) => {
      checkVersion(data.hostName || os.hostname(), args.previous);
      data.hostName = name;
      return { status: 'OK', hostName: name };
    });
  }
  let modelCode;
  const snapshot = operation === 'env.apply' ? await adapterSnapshot() : null;
  const result = await changeDetails(catalog, signal, modelId, async ({ model, details, now }) => {
    const nics = snapshot?.nics ?? adapters();
    const net = (details.network ??= { active: await existingNetwork(model, nics), revision: '' });
    checkVersion(net.revision, args.revision);
    if (operation === 'env.save') {
      if (
        !args.config ||
        !Array.isArray(args.config.channels) ||
        !Array.isArray(args.config.nodes) ||
        !args.config.positions ||
        !args.config.names
      )
        throw Error('网络配置格式错误');
      const errors = validateNetwork(args.config, nics);
      if (errors.length) throw Error(errors.join('；'));
      net.saved = args.config;
      net.error = '';
      net.savedAt = now;
    } else if (operation === 'env.apply') {
      modelCode = model.code;
      const target = net.saved || net.active;
      if (!target) throw Error('请先保存配置');
      const errors = validateNetwork(target, nics);
      net.error = errors.join('；');
      if (!net.error) {
        net.active = target;
        net.runtimeVersion = randomUUID();
        net.appliedAt = now;
        delete net.saved;
      }
    } else throw Error('未知环境操作');
    net.revision = randomUUID();
    return { status: 'OK', network: net };
  });

  if (operation === 'env.apply') {
    const net = result.network;
    if (net.error) {
      await networkLog('应用配置校验失败', {
        型号: modelCode,
        型号ID: modelId,
        操作人: creator,
        原因: net.error,
      });
      return result;
    }
    const runtime = await startChannels(
      { id: modelId, code: modelCode },
      net,
      snapshot.nics,
      '应用配置',
      creator,
    );
    return { ...result, runtime };
  }
  return result;
}
