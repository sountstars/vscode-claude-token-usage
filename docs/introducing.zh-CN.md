# 给 Claude Code 写了个 VS Code 状态栏插件：token、费用、5 小时窗口一眼看清

> 开源地址：https://github.com/sountstars/vscode-claude-token-usage
> 零依赖 · 纯本地 · 不联网 · MIT

## 起因

用 Claude Code 写代码久了，有个问题一直没解决：**我今天到底用了多少？**

一天几亿 token 是常态，大部分是缓存读取。想看用量，通常是切到终端跑一下 `ccusage daily`，然后等它把所有会话日志扫一遍——我的机器上要 20 秒左右。看一次还好，想时不时瞄一眼就很烦。

所以干脆写了个 VS Code 插件，把这些数字常驻在状态栏里。

![预览](https://raw.githubusercontent.com/sountstars/vscode-claude-token-usage/main/media/preview.png)

## 它能做什么

### 1. 状态栏：点一下切换五种视图

| 视图 | 状态栏长这样 | 看什么 |
|---|---|---|
| 今日 | `今日 348.0M` 或 `今日 $219` | 今天的 token 或估算费用 |
| 5 小时窗口 | `5h 351.9M 88% · 剩0h38m` | 当前计费窗口用了多少、占上限多少、多久后重置 |
| 会话 | `会话 42% · 554.2M` | 最近活跃会话的上下文占用 |
| 近 7 天 | `7天 1.29B` | 滚动一周 |
| 本月 | `本月 2.24B` | 本月累计 |

token 和费用也可以在同一个菜单里切换。

### 2. 燃烧速度和超限提醒

参考了 [Claude-Code-Usage-Monitor](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor) 的思路：在 5 小时窗口里算每分钟的消耗速度，再推算按这个速度到窗口结束会用到多少。

- 用到上限的 80%，或者预计会超，状态栏变黄
- 超过 100% 变红
- 每个窗口每档只弹一次提醒，不会刷屏
- 会话上下文超过 90% 时提醒你该 `/compact` 了

### 3. 仪表盘

点「打开仪表盘」，能看到近 30 天的情况：

![仪表盘（演示数据）](https://raw.githubusercontent.com/sountstars/vscode-claude-token-usage/main/media/dashboard.png)

- 每日柱状图，可以在 token 和费用之间切换
- 今日 / 近 7 天 / 近 30 天 / 日均 / 缓存命中率
- 按模型、按项目统计：哪个仓库最烧 token 一目了然
- 最近会话列表
- 导出 CSV / JSON，方便自己再分析

跟随 VS Code 明暗主题。

## 几个实现上的小细节

写的时候踩了一些坑，记录一下，也许对写类似工具的人有用。

### 去重：比 ccusage 多想了一步

Claude Code 把每轮对话写在 `~/.claude/projects/**/*.jsonl` 里。同一条消息可能在多个文件里重复出现（比如 resume 会话的时候），所以要按 `message.id + requestId` 去重，这和 ccusage 的规则一致。

但有个坑：如果请求经过网关或中转，日志里的 `requestId` 是空的。Claude Code 又会把一条回复按内容块拆成几行写入、每行带同一份用量——这时只按 `message.id + requestId` 去重等于没去重。我自己某天 ccusage 显示 **951M**，按 `message.id` 去重后实际只有 **422M**，多算了一倍多（公司的用量看板就是按后者算的，一对就对上了）。所以插件在 `requestId` 为空时改按 `message.id` 去重；有 `requestId` 时和 ccusage 完全一致。

### 增量读取：从 3 秒到 44 毫秒

会话日志只会往后追加，不会改写。所以插件给每个文件记了一个「读到第几个字节」，下次刷新只读新增的部分：

- 首次加载 30 天的数据：约 3 秒
- 之后每次刷新：约 **44 毫秒**

有个细节：Claude Code 可能正好写到一半，文件末尾是半行 JSON。所以只把完整的行放进缓存、记进偏移量，末尾那半行下次重读。

另外单个会话文件能到几百 MB，整个读成字符串会超出 V8 的字符串长度上限，所以必须按字节流式切行。

### 费用：1 小时缓存要按 2 倍算

估算费用时有个容易漏的点：**缓存写入有两档价格**，5 分钟缓存是输入价的 1.25 倍，1 小时缓存是 2 倍。

我翻了自己的日志，Claude Code 写入的基本都是 1 小时缓存（日志里 `usage.cache_creation.ephemeral_1h_input_tokens` 有记录）。如果一律按 5 分钟的价格算，费用会被低估。

其他几个处理：

- Haiku 5.5 按单次请求的提示长度分两档计价，按每条记录分别判断
- fast 模式按 2 倍计
- **不认识的模型不瞎算**：显示「无单价」，不计入总额，金额旁边标 `*` 提示不完整
- 走中转站、Bedrock、Vertex 的，可以在设置里按实际价格覆盖

当然，这只是按 API 单价的**估算**，不是账单。订阅用户不是这么收费的，看个相对量就好。

### 5 小时上限为什么用「自己的纪录」

Pro / Max 的官方额度没有按 token 数公布。要拿到真实额度，得用你的登录凭证去调一个没有公开文档的接口——我不想让插件碰凭证。

所以默认的上限是「过去 30 天里你自己最忙的那个窗口」，和 `ccusage blocks --token-limit max` 的做法一样。提醒文案也写的是「超过历史最高窗口」，不会让人误以为是官方额度。知道自己额度的话，可以直接在设置里填数字。

### 零依赖，连打包工具都不用

整个插件就几个原生 JS 文件，没有任何 npm 依赖。

`.vsix` 本质上是一个带清单文件的 zip，所以写了个 `pack.sh` 直接用 `zip` 打包，不需要 `vsce`。（我当时所在的网络连不上 npm，这反而逼出了这个方案。）

## 安装

到 [Releases](https://github.com/sountstars/vscode-claude-token-usage/releases) 下载 `.vsix`，然后：

```bash
code --install-extension claude-token-usage-0.3.2.vsix
```

或者在 VS Code 扩展面板 → `···` → 「从 VSIX 安装…」。装好后重载一下窗口，状态栏左边就会出现。

## 最后

代码不多，欢迎提 Issue、PR 或者需求。

如果它帮你省了几次切终端的功夫，点个 Star 就是很大的鼓励；也欢迎请作者喝杯咖啡 ☕

![支付宝赞助](https://raw.githubusercontent.com/sountstars/vscode-claude-token-usage/main/media/donate-alipay.png)

GitHub：https://github.com/sountstars/vscode-claude-token-usage
