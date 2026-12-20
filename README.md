# DeepSeek Chat Firefox 扩展

非官方 Firefox 扩展：给 DeepSeek 网页版加上划词引用、Markdown 导出和任意网站悬浮快速问答。

## 功能

- **划词引用**：在 DeepSeek 对话里划选文字（支持跨行 / 跨消息），一键插入 `> ...` 引用；即使输入框为空也可以直接发送。
- **导出 Markdown**：在对话页右上角、分享按钮左侧一键导出当前会话；搜索引用的 `[citation:N]` 会解析成来源链接并附参考来源。
- **HTML 代码块预览**：DeepSeek 回复中的 `html` 代码块默认显示沙箱渲染结果；可切换查看源码、刷新、收起或下载为独立 `.html` 文件。预览会按沙盒内容自动增高，超长页面在沙盒内部滚动；使用无同源权限的 iframe 沙盒，不依赖官方聊天页 iframe。
- **悬浮快速问答**：任意网页右下角的小圆点，悬停展开小窗，沿用 Firefox 里已登录的 DeepSeek 账号。
  - 多轮追问、Markdown 渲染，支持「分析当前网页」「翻译当前网页」或插入当前网址获取页面正文。
  - 设置里可配置默认回答要求（例如“请简短回答”）和最多 4 个快捷问题。
  - 拖动左上角可调整小窗大小，按网站记住尺寸；双击左上角恢复默认大小。

## 安装

### 开发版（当前源码）

当前源码版本是 `2.2.0`，未签名，不能从 `about:addons` 页面直接安装为永久扩展。请使用 Firefox 的临时加载入口：

1. 如果 Firefox 已经安装了旧版同 ID 扩展，先在 `about:addons` 中停用旧版，避免扩展 ID 冲突。
2. 打开 `about:debugging#/runtime/this-firefox`。
3. 点击「临时载入附加组件」，选择本仓库的 `manifest.json`；也可以选择打包后的 `.xpi`。
4. 修改源码后重新临时载入，并刷新已经打开的 DeepSeek 页面；临时扩展会在 Firefox 完全退出后消失。
5. 先登录 `https://chat.deepseek.com/`，扩展会沿用当前浏览器的登录态。

不要在 `about:addons` 中直接双击未签名的开发版 `.xpi`；Firefox 会把它当作正式安装包校验签名，因而安装失败。

### 正式版

签名后的 `.xpi` 安装包会发布在 [Releases](https://github.com/Raing5Days/deepseek-chat-firefox/releases)。正式安装必须使用签名包；仓库源码和本地开发包只用于临时加载。

## 权限与隐私

- 仅在 `chat.deepseek.com` 读取登录态，并用来调用 DeepSeek 网页端接口；登录 token 只保存在本地 `browser.storage.local`，不会发往第三方。
- 悬浮小窗可显示在任意 `http/https` 页面；只有问题包含当前网址、或明确要求分析当前网页时，才会读取当前页可读正文并随问题发送给 DeepSeek。
- 权限仅使用 `storage`、`tabs` 和 `https://chat.deepseek.com/*` 主机权限；设置与小窗尺寸保存在本地浏览器存储中。

## 说明

- 本项目为社区非官方扩展，与 DeepSeek 官方无关；DeepSeek 名称及服务归其权利人所有。
- 原创代码采用 MIT 许可（见 [LICENSE](LICENSE)）。
- `pow-worker.js` 与 `static/` 下的文件来自 DeepSeek 网页运行时，版权归原方，不在 MIT 许可范围内。
