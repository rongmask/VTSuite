# 环境状态

frontend/Site.jsx 显示当前测试位置，backend/site.mjs 接收 env.b4，按型号和测试任务 ID 更新 location 和 b4.location。使用公共表单样式。

## 接口与维护

使用 interfaces/selection.mjs 切换当前任务，保留并发版本检查。不得覆盖其他任务或网络配置。

## 验证

从工程根目录运行 Test.cmd。重点检查环境位置同步、过期写入、未登录请求。涉及页面时重新构建并在浏览器验证。
