export const section = [
  '数据库',
  'M3 6C3 1 21 1 21 6S3 11 3 6V18C3 23 21 23 21 18V6M3 12C3 17 21 17 21 12',
  ['历史查询', '运行监视'],
];
export const routes = { 历史查询: 'history' };

export function overview({ status }) {
  return [
    ['录制位置', status?.recording?.path],
    ['已写入帧数', status?.recording?.raw?.committed],
    ['已解码帧数', status?.decodedPackets],
  ];
}
