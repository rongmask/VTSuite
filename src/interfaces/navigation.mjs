import * as A from '../A/entry.mjs';
import * as B from '../B/entry.mjs';
import * as C from '../C/entry.mjs';
import * as D from '../D/entry.mjs';
import * as E from '../E/entry.mjs';
import * as F from '../F/entry.mjs';

const modules = [A, B, C, D, E, F];
export const sections = [
  ['首页', 'M3 10L12 3 21 10V21H15V14H9V21H3Z', ['测试概览', '型号资源', '实时遥测', '历史查询']],
  ...modules.map((m) => m.section),
];
export const routes = Object.assign({}, ...modules.map((m) => m.routes));

import { overview as home } from '../framework/home.mjs';
export const overviews = [home, ...modules.map((m) => m.overview)];
