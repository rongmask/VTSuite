# 型号和测试任务

frontend/Model.jsx 管理型号，Tests.jsx 维护测试表单与历史查询，Options.jsx 管理阶段和类别。backend/basic.mjs 处理 env.model、env.test、env.options。styles/tests.css 只定义 A1 特有样式。

## 接口与维护

用独立任务 ID 关联记录和轮次。更新时校验 updatedAt，保留旧记录的阶段、类别及型号主目录。

## 验证

从工程根目录运行 Test.cmd。重点检查同日同名任务、重复提交、选项历史和 B4 同步。涉及页面时重新构建并在浏览器验证。
