# llm-privacy-proxy

在本机运行的 LLM API 代理。它在转发 JSON 请求前识别邮箱、手机号和凭据等内容，用占位符替换命中项。上游响应返回相同的占位符时，代理会在本地还原，再把 JSON 或 SSE 响应交给客户端。

代理默认监听 `127.0.0.1:8990`。它适合本机应用通过 API 访问模型服务，客户端按下文配置代理地址并继续向上游认证。

## 快速开始

从源码构建和测试建议使用 **Node.js 22.12 或更高版本**。从 GitHub 克隆私有仓库时，请使用已有访问权限的账号。

```sh
git clone https://github.com/bestcarly/llm-privacy-proxy.git
cd llm-privacy-proxy
npm ci
npm run build
node dist/cli.js
```

另开一个终端查看代理状态。

```sh
curl -fsS http://127.0.0.1:8990/health
```

启动后，打开支持自定义 API 地址的客户端，按下表填写 Base URL。

| 客户端 | Base URL |
| --- | --- |
| OpenAI SDK | `http://127.0.0.1:8990/proxy/https://api.openai.com/v1` |
| Anthropic SDK | `http://127.0.0.1:8990/proxy/https://api.anthropic.com` |

以 OpenAI Chat Completions 为例，先在本地设置 `OPENAI_API_KEY`，将请求里的 `YOUR_MODEL` 换成可用模型。请求体使用示例邮箱，便于观察脱敏和还原。

```sh
curl --fail-with-body \
  http://127.0.0.1:8990/proxy/https://api.openai.com/v1/chat/completions \
  -H "Authorization: Bearer ${OPENAI_API_KEY:?请先设置 OPENAI_API_KEY}" \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "YOUR_MODEL",
    "messages": [{"role": "user", "content": "请重复这个邮箱：user@example.com"}]
  }'
```

需要流式响应时，在请求体中加上 `"stream": true`，并为 `curl` 加上 `-N`。代理通过滑动窗口处理同一占位符跨网络分块的情况。

## 转发与扫描范围

- **路径模式**将上游完整 URL 放在 `/proxy/` 后面，可直接用于支持自定义 Base URL 的客户端。
- **请求头模式**保留正常 API 路径，通过 `X-Target-URL` 指定上游。比如请求代理的 `/v1/chat/completions` 时，设置 `X-Target-URL: https://api.openai.com`。

| 请求格式 | 扫描的文本字段 |
| --- | --- |
| OpenAI Chat Completions 兼容格式 | `messages[].content`，包括内容数组中的 `text` |
| Anthropic Messages 格式 | `messages[].content`，包括内容数组中的 `text`，以及字符串形式的 `system` |
| Gemini 格式 | `contents[].parts[].text` |
| 其他 JSON 对象 | 未出现上述格式字段时，递归扫描字符串值 |

脱敏范围取决于规则及上述字段。上游认证头、URL 查询参数和非 JSON 请求体会按原值转发，图片和文件内容也在扫描范围之外。调用端应继续使用上游要求的认证头。目标 URL 会写入代理日志，URL 中应避免放入凭据或敏感内容。

代理允许客户端指定上游地址，目前适用于本机可信客户端。代理没有客户端鉴权和目标白名单，请保持回环地址监听。

## 检测规则

`basic` 预设覆盖邮箱、中国大陆手机号、证件号码、支付卡号、常见令牌及数据库连接字符串。`extended` 是默认预设，增加了更多地区的联系方式、金融标识和凭据类型。[内置规则](src/privacy/rules.ts)

代理转发时会跳过 `bare_password` 和 `high_entropy_string` 两类启发式命中，以减少对普通文本的误判。可用 JSON5 添加业务规则、禁用内置规则，或按规则的 `type` 覆盖同名定义。

把下面内容保存为 `rules.local.json5`。

```json5
{
  extends: "extended",
  disable: ["bare_password", "high_entropy_string"],
  rules: [
    {
      type: "internal_employee_id",
      description: "内部工号",
      riskLevel: "medium",
      pattern: "\\bEMP-[0-9]{6}\\b",
      replacementTemplate: "employee_{seq}",
    },
  ],
}
```

```sh
node dist/cli.js --rules ./rules.local.json5
```

`extends` 可选 `basic`、`extended` 和 `none`，用 `disable` 列出要禁用的规则类型。替换模板支持 `{type}`、`{seq}`、`{ts}` 和 `{pad:N}` 等变量。若模板引用 `{original_prefix:N}` 或 `{original_length}`，上游会看到原值的部分字符或长度。

## 会话与配置

替换映射保存在代理进程内，同一会话把同一个值替换为相同的占位符。默认会话依据目标 Origin 和 `Authorization` 请求头生成，也可用 `X-Privacy-Session` 显式指定。使用同一上游、且只发送 `x-api-key` 的多个客户端，可分别设置不同的会话 ID。默认会话在不活跃约一小时后清理，进程退出时映射随之释放。

| CLI 参数 | 环境变量 | 默认值 |
| --- | --- | --- |
| `-p` / `--port` | `LPP_PORT` | `8990` |
| `-h` / `--host` | `LPP_HOST` | `127.0.0.1` |
| `-r` / `--rules` | `LPP_RULES` | `extended` |
| `-v` / `--verbose` | `LPP_LOG_LEVEL` | `info` |

CLI 参数优先于环境变量。日志级别支持 `debug`、`info`、`warn` 和 `error`。使用 `node dist/cli.js --help` 查看参数。

## 开发

```sh
npm ci
npm run typecheck
npm test
npm run build
```

开发模式使用 `npm run dev`，监听测试使用 `npm run test:watch`。测试套件包含使用本地模拟上游的 JSON 和 SSE 端到端测试，无需模型服务的 API 密钥。

构建结果包含可嵌入 Node.js 应用的库入口，导出 `PrivacyDetector`、`PrivacyReplacer` 和 `createProxyServer` 等接口。[库入口](src/index.ts)

## 许可

[包元数据](package.json) 标注为 MIT。
