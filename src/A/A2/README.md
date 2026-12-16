# 网络与转发配置

frontend/Adapters.jsx 管理网卡展示，ChannelTable.jsx、Channel.jsx 和 DiagramEditor.jsx 管理通道。topology/ 管理画布、节点和连线。Overview.jsx 显示运行回报。backend/service.mjs 负责配置和恢复，adapters.mjs 枚举网卡，transport.mjs 实现套接字，network-log.mjs 写日志。shared/ 同时服务界面与后端。

## 接口与维护

仅本机通道参与收发。保留草稿、保存、应用版本以及非本机示意通道的区分。禁止调试时向真实设备自动发送数据。

## 验证

从工程根目录运行 Test.cmd。重点检查UDP/TCP 回环、拓扑切换、端口冲突、断线重连和重启恢复。涉及页面时重新构建并在浏览器验证。
