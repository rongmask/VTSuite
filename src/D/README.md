# 遥测监视

entry.mjs 提供遥测路由，frontend/telemetry.jsx 管理遥测订阅、实时概览和趋势绘制，styles/telemetry.css 维护布局。原 telemetry 和 monitoring 插件提供服务。

## 接口与维护

保留样本游标、切换型号后的取消逻辑以及 GH01 示例限制。新增解码流程需要先确认 A2 交付接口。

## 验证

从工程根目录运行 Test.cmd。重点检查遥测菜单、切换型号、暂停及恢复显示。涉及页面时重新构建并在浏览器验证。
