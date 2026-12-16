export const section = [
  '控制台',
  'M3 4H21V20H3ZM6 9L9 12 6 15M12 15H17',
  ['遥控工作台', '测试细则', '运行监视'],
];
export const routes = { 遥控工作台: 'telecommand', 运行监视: 'testing-run' };

export function overview({ model, status }) {
  return [
    ['当前型号', model?.name],
    ['工作区', model?.rootPath],
    ['遥测变量', status?.definitionCount],
  ];
}
