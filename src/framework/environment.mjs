import { find } from '../common/backend/catalog.mjs';
import { projectRoot } from '../interfaces/projectRoot.mjs';
import { operations } from '../interfaces/operations.mjs';
import { basic, testOptions } from '../A/A1/backend/basic.mjs';
import { readNetwork, networkRequest } from '../A/A2/backend/service.mjs';
import { updateSite } from '../B/B4/backend/site.mjs';
export { connectNetwork, releaseNetwork } from '../A/A2/backend/service.mjs';

export async function environment(operation, args, signal, services) {
  const { actor, catalog } = services;
  if (!actor?.id || !actor.username) throw Error('请重新登录');
  switch (operations[operation]) {
    case 'A1':
      return basic(operation, args, signal, services);
    case 'A2':
      return networkRequest(operation, args, signal, services);
    case 'B4':
      return updateSite(args, signal, services);
    case 'framework': {
      const data = await catalog.load(signal);
      const model = args.modelId ? find(data.models, args.modelId) : null;
      const details = model?.environment ?? {};
      return {
        status: 'OK',
        root: projectRoot(catalog, data),
        creator: actor.username,
        ...(await readNetwork(data, model)),
        model,
        records: details.records ?? [],
        options: testOptions(data, details),
      };
    }
    default:
      throw Error('未知环境操作');
  }
}
