# VTSuite V0.7 · Windows 开发版

接手开发请先看[项目接手说明](docs/项目接手说明.md)，了解工作区、模块边界、验证步骤和后续任务。

这是独立的本地开发工程。原有实例可继续在 18371 运行。本目录的开发服务仅监听 [127.0.0.1:18372](http://127.0.0.1:18372/)，使用自己的账号、登录会话和工作区。请勿同时让两个实例绑定同一通信端口。

## 快速启动

1. 将整个压缩包解压到本地可写目录，例如 D:\dev\VTSuite。双击 **Start.cmd**。首次自动校验依赖、解压并构建，可能需要几分钟。看到页面后保持命令窗口开启，后续启动会跳过已完成的初始化。
2. 第一次登录时，从 [.runtime/dsh-home/vtsuite-local/setup.txt](.runtime/dsh-home/vtsuite-local/setup.txt) 复制本机初始化码，创建主管理员。创建成功后该文件自动删除。开发版不导入现有实例的用户或型号。
3. 进入“测试环境”，新建型号，再新建测试任务。若出现 DeepSeek 登录提示，可按 Esc 关闭。使用在线助手需要自行配置服务。
4. 普通用户初始密码在每个实例首次初始化时独立随机生成，保存在本机 .runtime/dsh-home/vtsuite-local/initial-password.txt。请妥善保管，勿提交或分享该文件。管理员另设密码。
5. 停止开发服务时，在其命令窗口按 Ctrl+C。修改源码后，先停止服务，执行 **Setup.cmd** 重新构建，再执行 **Start.cmd**。新建运行目录时请勿复制其他人的 .runtime。

## 离线使用条件

- Windows x64，建议使用 Windows 10/11 桌面环境，具备 Windows PowerShell 5.1、.NET Framework 4.x、WPF 和系统 C# 编译器。建议预留 3 GB 空间，选择本地短路径。无需单独安装 Python、Node、pnpm 或 Git 即可启动基础工作台。
- 不要在压缩包中直接运行命令。若电脑限制本地脚本，请按单位规定核验来源和签名策略。浏览器未自动打开时，确认命令窗口出现 dsh web 地址后手动访问 127.0.0.1:18372。
- 使用私有仓库时，完整保留 dependencies/offline 下的 6 个二进制分卷和 dependencies/win-x64.sha256。任一分卷缺失会导致新目录无法初始化。无需提交 .offline 缓存和 .runtime。
- Setup.cmd 可手动编译。依赖损坏时关闭本实例并执行 Setup.cmd --repair。Test.cmd 运行自动化测试。新机器应从干净源码和分卷初始化，不复制其他人的运行目录。
- 开发人员如需重新制作完整包，在工程根目录执行 .runtime\bootstrap\python.exe -X utf8 scripts\package-offline.py（首次通过新版 Setup.cmd 初始化后可用）。输出放在工程的上一级目录，包含 ZIP 和 SHA-256 校验文件。发布前复核内容与授权，打包命令不上传文件。

## 目录分工

| 目录 | 内容 |
| --- | --- |
| [src/A/A1](src/A/A1/README.md) | 型号、测试任务、历史及选项 |
| [src/A/A2](src/A/A2/README.md) | 网卡、通道、拓扑、运行概览与网络日志 |
| [src/B](src/B/README.md) | 基线插件入口与 B4 环境状态 |
| [src/C](src/C/README.md)、[src/D](src/D/README.md)、[src/E](src/E/README.md)、[src/F](src/F/README.md) | 控制台、遥测监视、数据库、扩展应用接入与已有本地实现 |
| [src/accounts](src/accounts/README.md)、[src/assistant](src/assistant/README.md) | 用户管理、恢复工具、智能助手接入 |
| [src/framework](src/framework/README.md)、[src/common](src/common/README.md)、[src/interfaces](src/interfaces/README.md) | 工作台、公共组件、模块接口及契约测试 |
| scripts/build.py | 构建工作台、网络后端和账号门户，接入原始插件 |
| 模块目录下的 tests/ | Test.cmd 发现并执行所有 *.test.mjs |
| scripts/、dependencies/ | 初始化、启动、打包、模板、版本锁、离线分卷和校验值 |
| docs/ | A 模块说明、待办与本地验收记录 |
| .offline/ | 启动时自动合并的本地依赖缓存，不提交 |
| .runtime/ | 本机生成的程序、用户、型号、日志及工作区，不提交 |
| src 下的 node_modules/ | 离线解压的构建依赖，不提交 |

## 开发边界

参阅[模块接口与开发分工](docs/模块接口与开发分工.md)。每个模块内有 README.md 与 AGENTS.md。

本工程包含当前工作台定制源码、账号模块、A 模块、测试和构建脚本。基础插件使用 VTSuite 0.6.1，运行环境使用 DSH 0.3.0-rc.1、Node 24.22.3。VTSuite 原生运行时 EXE、DLL、DSH 和第三方库作为依赖提供。开发版未包含这些二进制文件对应的全部上游源码。升级基础版本需同步检查 scripts/build.py 的哈希和补丁定位点。

本地默认单位和位置采用示例值。实际型号、会话、密钥、备份、操作日志及通信地址不随源码分发。项目根目录可在“账户 → 工程设置”中修改。项目启动时不要传入生产环境密钥。共享前还需核实依赖分发许可及内部资料范围。
