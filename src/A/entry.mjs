export const section = [
  '测试环境',
  'M3 4H21V16H3ZM8 21H16M12 16V21',
  ['型号基本信息', '测试基本信息', '服务器网络信息', '通信配置', '网络运行概览'],
];
export const routes = {};

export function overview({ model, status }) {
  return [
    ['主文件夹', model?.rootPath],
    ['工作区', model?.workspaceId],
    ['接收地址', status?.configuration?.listenAddress],
    ['接收端口', status?.port],
  ];
}
