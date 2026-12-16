# 公共接口

operations.mjs 声明请求归属，navigation.mjs 汇总菜单与插件路由，selection.mjs 管理当前测试选择，projectRoot.mjs 统一工程根目录解析。

## 接口与维护

跨模块调整先检查调用方和现有数据，修改接口时同步更新接口文档和测试。

## 验证

从工程根目录运行 Test.cmd。重点检查contracts.test.mjs 及调用模块回归。涉及页面时重新构建并在浏览器验证。
