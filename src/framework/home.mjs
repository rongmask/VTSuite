export function overview({ model, registered, status }) {
  return [
    ['当前型号', model?.name],
    ['工程资料来源', registered.length],
    ['遥测接收', status?.running ? '运行中' : '未启动'],
    ['数据记录', status?.recording?.active ? '录制中' : '未录制'],
  ];
}
