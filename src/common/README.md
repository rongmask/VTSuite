# 公共代码

components/forms.jsx 提供 Field 与 Title。date.mjs 提供日期格式化。backend/catalog.mjs 封装必填校验、版本检查、查找和目录变更。styles/ 提供通用表单与响应式布局。

## 接口与维护

保持公共代码与业务模块单向依赖，专用样式放在对应模块中。

## 验证

从工程根目录运行 Test.cmd。重点检查所有复用该组件或函数的模块。涉及页面时重新构建并在浏览器验证。
