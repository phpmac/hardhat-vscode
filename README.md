# Solidity Language Server (本地构建版)

## 这是什么

[Nomic Foundation 维护的 Solidity 语言服务器](https://github.com/NomicFoundation/hardhat-vscode) 的本地构建版, 通过 LSP (Language Server Protocol) 协议为任意编辑器提供 Solidity 智能补全/跳转定义/重命名/格式化/语法诊断等功能.

本仓库基于上游 fork, 包含:
- LSP 修复 (hover/references fallback 改进)
- 供应链安全加固 (bun 锁定, GitHub Actions SHA 锁定, telemetry 脱敏, subprocess shell 注入防护)
- 本地构建配置, 适合 Cloud Code / 任意 LSP 客户端

**你看到的是 LSP 服务器本身, 不是 VS Code 扩展.** 如果要装 VS Code 扩展, 看 [client/README.md](./client/README.md).

---

## 适用场景

- 适用: Cloud Code / Claude Code (通过 `.lsp.json` 接入)
- 适用: Neovim (通过 nvim-lspconfig)
- 适用: Vim (通过 coc.nvim)
- 适用: 任何支持 LSP 协议的编辑器
- 不适用: VS Code 扩展用户, 直接装 [marketplace 版本](https://marketplace.visualstudio.com/items?itemName=NomicFoundation.hardhat-solidity) 或看 [client/README.md](./client/README.md)

---

## 快速开始 (Cloud Code)

### 第 1 步: 本地构建 LSP 服务器

```bash
cd /Users/a/Downloads/hardhat-vscode

# 1. 安装依赖 (含 macOS native addon: slang, solidity-analyzer)
bun install

# 2. 编译 TypeScript
bun run build

# 3. bundle 入口文件
# env.example 默认是空字符串, bundle.js 会拒绝空值, 必须手动填
cp env.example .env
# 编辑 .env, 把三个值改成非空占位符 (实际不发送遥测):
#   SOLIDITY_GA_SECRET=local
#   SOLIDITY_GOOGLE_TRACKING_ID=local
#   SOLIDITY_SENTRY_DSN=local

cd server
bun run bundle
# 产物: server/out/index.js (~34MB, 单文件可执行)
```

### 第 2 步: 全局链接

```bash
cd /Users/a/Downloads/hardhat-vscode/server
bun link
```

`bun link` 把 `nomicfoundation-solidity-language-server` 命令注册到全局 PATH, Cloud Code 就能直接调用.

**验证:**

```bash
which nomicfoundation-solidity-language-server
# 应输出: /Users/a/.bun/install/global/node_modules/.bin/nomicfoundation-solidity-language-server

nomicfoundation-solidity-language-server --version
# 应输出: 0.8.29
```

### 第 3 步: Cloud Code 插件目录写 .lsp.json

在 Cloud Code 插件目录下创建 `.lsp.json`:

```json
{
  "solidity": {
    "command": "nomicfoundation-solidity-language-server",
    "args": ["--stdio"],
    "extensionToLanguage": {
      ".sol": "solidity"
    }
  }
}
```

插件目录参考路径 (根据你的 Cloud Code 安装位置调整):
- `~/.claude/plugins/solidity-lsp/.lsp.json`
- `~/Downloads/skills/plugins/solidity-lsp/.lsp.json`

完整插件目录应至少包含:
```
solidity-lsp/
├── .lsp.json       # LSP 客户端配置
└── README.md       # 使用说明
```

### 第 4 步: 重启 Cloud Code / 重新加载插件

打开任意 `.sol` 文件, 应该看到:
- 语法高亮
- 智能补全 (输入 `pragma` / `import` / `contract` 等)
- 鼠标悬停显示类型
- `Go to Definition` / `Find References` / `Rename Symbol` 可用

---

## Docker 备选构建 (跨平台)

如果你的目标平台不是 macOS, 用 Docker 跨平台构建:

```bash
cd /Users/a/Downloads/hardhat-vscode

docker run --rm -v $(pwd):/app -w /app node:20 \
  sh -c "bun install --ignore-scripts && cd server && \
  SOLIDITY_GA_SECRET=local \
  SOLIDITY_GOOGLE_TRACKING_ID=local \
  SOLIDITY_SENTRY_DSN=local \
  bun run bundle"
```

**注意**: Docker 产出的 bundle 是纯 JS, 平台无关. 但 `slang` 和 `solidity-analyzer` 是 Rust 编译的 native addon, 必须用 bun 安装目标平台 (macOS) 版本, 否则 LSP 启动会失败.

---

## 安全扫描建议

每次重新构建后, 建议扫描产物:

```bash
# 上传 server/out/index.js 到 VirusTotal
# https://www.virustotal.com/gui/home/upload
# 等待 70+ 引擎扫描完成

# 查询 npm 上游依赖安全
# https://socket.dev/npm/@nomicfoundation/solidity-language-server
# (0.8.25 是已发布的最后版本, 0.8.29 仅在本仓库打包)
```

供应链修复过的内容 (本仓库相比上游):
- `.npmrc` 启用 `ignore-scripts=true` (阻止恶意 install hooks)
- 包管理器统一为 bun, 锁定 `bun@1.3.14`
- 3 个 npm alias (prettier3 / hardhat3 / hardhat3-errors) 通过 `overrides` 锁版本
- GitHub Actions 全部 SHA 锁定, 移除 `secrets: inherit`
- Sentry 集成过滤 Console/Http, anonymization 增加 hashId/anonymizeRequest
- Foundry 子进程调用从 `exec` (shell) 改为 `execFile` (argv), 防止路径注入

---

## 已知限制

### hover 只对部分符号有效 (已修复部分场景)

**影响版本**: 0.8.25 ~ 0.8.29 (所有当前版本)

本仓库修复后, 下列场景 hover 正常工作:
- struct / enum / contract / interface / library 的声明位置
- 跨文件符号定义跳转 (本仓库新增 `searchReferencesByName` fallback)

仍然不工作的场景:
- 变量类型推断 (即 `uint x = 1;` 后悬停 `x` 显示 `uint`)
- 函数调用返回值类型
- import 引入的标识符使用位置

**根因**: 上游 `server/src/services/hover/onHover.ts` 的 `typeNodes[0]` 处理依赖 `usedef` 模块, 上游计划在 [slang](https://github.com/NomicFoundation/slang) 中重写, 替换 60% 代码, 没有时间表.

参考上游 issue:
- #586 Port usedef to slang
- #504 hover/go-to-definition 频繁失同步
- #518 hover 显示错误函数

### references / implementation 跨文件追踪

已修复: 当 `findReferencesFor` 在 `children` 中找不到引用时, 会 fallback 到全树按名字搜索 (`searchReferencesByName`), 覆盖 orphan nodes 场景.

仍受限: 跨文件 import 引入的标识符追踪完整性, 同样受 `usedef` 模块限制.

### documentSymbol 和 goToDefinition

不依赖 `usedef`, 正常工作.

---

## 配置

### .env (遥测占位)

`server/scripts/bundle.js` 强制要求三个环境变量, 不填会报错:

```env
SOLIDITY_GA_SECRET=local
SOLIDITY_GOOGLE_TRACKING_ID=local
SOLIDITY_SENTRY_DSN=local
```

填入 `local` 占位符即可, 实际不发送遥测 (Sentry 在 `anonymization.ts` 中已做 IP/email/header 脱敏).

### Foundry 支持

需要本地安装 `forge`, LSP 启动时会自动检测 `~/.foundry/bin/forge`. 安装方法: <https://book.getfoundry.sh/getting-started/installation>.

---

## 子模块

| 子项目 | 作用 |
|--------|------|
| [server/](./server/) | LSP 服务器核心 (TypeScript + esbuild bundle) |
| [client/](./client/) | VS Code 扩展壳 (本仓库不打包, 直接装 marketplace 版) |
| [coc/](./coc/) | coc.nvim 扩展 (Vim 用户) |
| [test/](./test/) | 单元测试 + 协议测试 + E2E 测试 |

---

## 贡献

欢迎提 issue 或 PR. 仓库地址: <https://github.com/phpmac/hardhat-vscode> (基于 [NomicFoundation/hardhat-vscode](https://github.com/NomicFoundation/hardhat-vscode) fork).

---

## 反馈

- [Hardhat Discord](https://hardhat.org/discord)
- [GitHub Issues](https://github.com/phpmac/hardhat-vscode/issues)
