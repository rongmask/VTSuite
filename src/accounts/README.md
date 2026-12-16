# 用户管理

frontend/ 分为登录、用户、日志、工程设置、备份和通用控件。backend/accounts.mjs 维护会话和鉴权，audit.mjs 查询日志，projectSettings.mjs 处理目录设置。shared/names.mjs 统一姓名和账号规则。recovery-ui/ 及 recovery.mjs 是 Windows 密码重置工具。

## 接口与维护

所有管理操作保留服务端权限校验。前端不导入 Node 服务。测试仅操作临时库，不提交初始化码、密码、密钥和备份。

## 验证

从工程根目录运行 Test.cmd。重点检查权限校验、用户查重、日志、一次性恢复和会话撤销。涉及页面时重新构建并在浏览器验证。
