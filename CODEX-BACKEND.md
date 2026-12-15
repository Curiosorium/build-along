# 当前后台：Codex app-server

工作台默认 engineMode=codex。UI和目录修复逻辑保持原样，通过Codex CLI的stdio JSON-RPC执行模型会话、文件修改和Rhino MCP调用；默认不会启动OpenCode桌面版。

## 本机配置

- Codex CLI 0.160.1 已发现；程序自动查找原生codex.exe或npm安装入口，也可在app.config.json填写codexPath（codex.exe或codex.js）。
- 当前验证接口：https://ai.meowalive.com/v1，模型gpt-6.1-sol。
- app.config.json仅保存地址、模型和环境变量名称；没有密钥。
- 临时密钥由环境变量STUDIO_CODEX_API_KEY提供，只对当前工作台及其Codex子进程生效。没有改动全局Codex API配置、auth.json或config.toml。
- 工作台托管Rhino MCP Router，通过仅监听127.0.0.1的临时HTTP端口接入Codex。每次启动生成独立Bearer令牌，只通过Codex子进程环境传递；拒绝缺少令牌或携带浏览器Origin的请求。Codex进程的-c参数只声明地址和令牌环境变量名。全局codex mcp list不因此增加服务器。
- 这样桌面Rhino由应用宿主启动，Codex继续使用workspace-write/on-request。无需把Codex改为全权限。Router报告实例启动后，宿主还会实际读取Rhino文档上下文，确认文档接口就绪才返回启动成功，最多等待45秒。
- 默认目标Rhino 9。Rhino 8可改rhinoVersion，但需安装兼容插件并另行实测。

## 启动

双击“启动修复演示.cmd”。如果已有同目录工作台在运行，直接打开页面。否则使用中转接口且当前终端没有密钥时，会提示隐藏输入临时API Key；输入只留在该进程内存和子进程环境，退出后失效，不写入文件或命令历史。

也可在自己已设置STUDIO_CODEX_API_KEY的终端执行 node server.mjs。原始密钥不要填入app.config.json。密钥在服务端被撤销后，需要提供新的有效配置。

如果使用Codex自身登录的官方服务，可将codexBaseUrl和codexModel留空，再按Codex官方方式登录。不要把中转站密钥发送到官方API；中转需要它自己的Responses兼容地址。

“检查环境.cmd”只输出版本、路径、连接和是否配置凭据，不输出密钥。“停止工作台.cmd”停止本目录这份UI、其拥有的Codex app-server和MCP宿主连接，不改其他Codex会话。

## 执行与授权

每个修复任务使用新的Codex thread；同一任务可有多轮turn。真实MCP、文件和命令事件映射到现有记录面板，公开的助手文本可显示，reasoning条目不存入UI任务输出。后台默认workspace-write和on-request，授权请求转发UI，不自动扩大权限。

流程生成/调整只写任务候选。人工存储仍由原来的批准API、内容哈希和不可覆盖版本机制控制，没有交给模型自动保存。

## 验证入口

- node relay-probe.mjs：需要临时环境变量；验证中转站模型、Responses、函数调用及SSE。
- node codex-probe.mjs --turn：验证Codex本身的初始化、Rhino MCP、模型调用。
- npm test：26项测试，包含Codex事件映射、授权拒绝，以及MCP宿主的令牌验证、Origin拒绝和真实stdio消息转发。
- directory-browser-e2e.mjs：实际修复和批准测试。测试目录命名空间可通过STUDIO_TEST_NAMESPACE隔离，避免覆盖之前的原型验证结果。

## 2026-11-03 本机真实联调结果

Codex CLI 0.160.1、gpt-6.1-sol、中转Responses接口和Rhino 9已完成两模型浏览器联调。两个任务保存的folder-repair-response.json均记录backend=codex、modelID=gpt-6.1-sol。

| 模型 | 实际策略 | 验收结果 | 批准后测试版本 |
| --- | --- | --- | --- |
| 01_半圆外壳.3dm | create | 1面变2面，裸边1→0，有效封闭，原曲面采样与边界保持检查通过 | 1.0.0 |
| 02_长方盒.3dm | adapt | 5面变7面，裸边6→0，有效封闭；新增2块平面补面，夹角约17.15°，保留底部转折 | 1.0.1 |

浏览器测试验证：执行结束不自动存储；取消存储不写入；明确批准后才存储；适配候选不覆盖1.0.0，批准后生成1.0.1；旧版repair.py逐字节保持一致。正式目录的流程摘要在测试前后相同。两份原始素材与各自上传副本的SHA-256一致。

此次测试使用repair-demo/directory-tests/flows-codex_switch_0160，未将测试流程写入正式目录。任务ID：

- 半圆：f987d9c9-fc8e-4523-94d5-69b3dd4a054d。
- 折角盒：3940a543-bd93-4751-853c-c270176176d9。

验收报告、模型和响应记录在各任务目录；截图在repair-demo/directory-tests/evidence/first-approved.png、folded-result.png、blank.png，测试摘要为同目录test-run.json。codex-directory-test.log记录浏览器测试通过，codex-directory-test-error.log为空。npm test共26项通过。Rhino 8尚未实测。

导出/跨电脑打包仍单独进行。目标电脑需要Codex CLI、Rhino和对应RhinoAI插件；模型凭据在目标电脑配置，不随软件分发。
