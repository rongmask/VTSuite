# 工作台框架

entry.jsx 汇总工作台组件，bridge.js 注入 DSH 的现有插槽，Environment.jsx 选择页面，environment.mjs 校验身份并分发请求，styles.css 统一装配工作台样式。

## 接口与维护

接入代码保持 DSH 插槽名称和请求返回值兼容。业务逻辑放入归属模块。

## 验证

从工程根目录运行 Test.cmd。重点检查全量构建、登录、导航和各模块回归。涉及页面时重新构建并在浏览器验证。
