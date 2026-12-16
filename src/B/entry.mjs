export const section = [
  '测试基线',
  'M2 7L12 2 22 7 12 12ZM2 12L12 17 22 12M2 17L12 22 22 17',
  ['环境状态', '测试技术状态管理', '型号资源', '测试细则', '遥控协议', '遥测协议'],
];
export const routes = {
  型号资源: 'library',
  遥控协议: 'telecommand',
  遥测协议: 'telemetry',
  测试细则: 'testing',
};

export function overview({ registered }) {
  return registered.map((s) => [s.category, s.displayName]);
}
