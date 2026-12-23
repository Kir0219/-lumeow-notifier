# lumeow 互动与动态提醒工具（lumeow-notifier v2.1）

不用反复点开网页，自动帮你盯着 `lumao.world` 的 **「互动」**（回复/评论）和 **「动态」**（关注作者发布新卡、收藏的卡更新），有新消息第一时间通过 **桌面弹窗、Gmail 邮件、Discord 或 iOS Bark** 提醒你。

本项目同时提供 **两套完整方案**，你可以按习惯二选一（或者搭配使用）：

| 方案 | 目录 | 适合谁 | 优点 | 局限 |
| --- | --- | --- | --- | --- |
| **方案一：浏览器插件（v2.1）** | `chrome-extension/` | 平时电脑常开 Chrome / Edge | 零代码、自动捕获并续期登录态、支持桌面弹窗和邮件、已内置定时器自愈与超时保护 | 电脑关机、休眠或彻底退出浏览器时暂停 |
| **方案二：云端定时脚本** | `cloud-actions/` + `.github/` | 希望关电脑也能 24 小时收邮件 | 完全免费（GitHub Actions），零服务器、手机随时收提醒 | 登录凭证自然过期时需手动更新一次 Secret |

---

## ⚠️ 解压前必看：看不到 `.github` 文件夹怎么办？

压缩包里**已经自带** `.github/workflows/lumeow-monitor.yml`，但电脑默认会隐藏以点（`.`）开头的文件夹：
* **Windows**：打开解压后的 `lumeow-notifier` 文件夹 -> 点击顶部菜单栏 **查看** -> **显示** -> 勾选 **隐藏的项目**。
* **macOS**：在文件夹窗口按快捷键 `Command + Shift + .`（句号）即可显示隐藏文件夹。

---

## 目录结构

```text
lumeow-notifier/
├── chrome-extension/                 # 方案一：Chrome / Edge 浏览器插件（Manifest V3，v2.1.0）
├── cloud-actions/
│   └── monitor.py                    # 方案二：纯标准库 Python 监控脚本（零依赖）
├── .github/workflows/
│   └── lumeow-monitor.yml            # 方案二：GitHub Actions 每 15 分钟定时任务
└── email-bridge/
    └── google-apps-script.gs         # 配套：免费个人邮件发信桥（Google Apps Script）
```

---

## 配套教程：2 分钟免费搭建邮件提醒（Google Apps Script）

无论是方案一还是方案二，只要你想用**邮件收提醒**，都可以先完成这一步（每天 100 封免费额度，不经过任何第三方服务器，也不用交出邮箱密码）。

### 1. 部署发信脚本（注意先保存再部署！）
1. 打开 [script.google.com](https://script.google.com/)，点击左上角 **新建项目**。
2. 清空默认代码，把压缩包里 `email-bridge/google-apps-script.gs` 的全部代码粘贴进去。
3. 把 `TO_EMAIL` 改成你用来收提醒的邮箱，把 `SECRET` 改成你随便编的一串暗号（例如 `my-lumeow-2026`）。
4. **先保存代码（关键！）**：按 `Ctrl + S`（或点工具栏的软盘图标）保存。
   * **确认保存成功**：顶部不能提示「未能保存更改」，且左侧 `代码.gs` 前面的**橙色小圆点必须消失**。如果一直提示未能保存，请先检查网络/代理节点是否稳定。
5. 点击右上角蓝色 **部署 -> 新建部署**。
6. **选择部署类型（别点错齿轮！）**：
   * 在弹出的窗口里，点击**左上角「选择类型」旁边的那个小齿轮（⚙️）** -> 选择 **Web 应用（Web app）**。
   * *注意：弹窗正中间那个大齿轮只是提示图标，点它是没反应的。*
7. 配置权限：
   * **执行身份**：我（Me）
   * **谁可以访问**：所有人（Anyone）
8. 点击 **部署** 并完成授权。如果弹出「谷歌尚未验证此应用」，这是你自己新建的私人脚本，直接点 **高级 -> 转至未命名项目（不安全） -> 允许** 即可。
9. 复制生成的 **`https://script.google.com/macros/s/.../exec`** 网址，留着后面填进插件或 GitHub Secrets。

### 2. 防止提醒邮件进入 Gmail 垃圾箱（强烈建议）
第一次发信很容易被 Gmail 归进「垃圾邮件」。顺手建一条永久白名单即可彻底解决：
1. 在 Gmail 顶部搜索框最右侧点 **筛选图标（三条横线带滑块）**。
2. **From（发件人）** 填部署脚本的 Google 邮箱，**Subject（主题）** 填 `[lumeow`。
3. 点 **创建过滤器（Create filter）**，勾选 **绝不将其发送到垃圾邮件（Never send it to Spam）** 后保存。

---

## 方案一：Chrome / Edge 浏览器插件（v2.1.0，最省心）

适合不想手动抓 Token、电脑平时开着浏览器的用户。装好后可以把 `lumao.world` 网页关掉，插件会在浏览器后台自动检查。

### 1. 解压到固定位置
将压缩包解压到一个**不会被误删的文件夹**（例如 `文档/lumeow-notifier`）。不要放在桌面或临时下载目录后又删掉，否则插件会失效。

### 2. 加载插件
1. 在 Chrome 地址栏输入 `chrome://extensions/`（Edge 输入 `edge://extensions/`）回车。
2. 打开右上角的 **开发者模式（Developer mode）**。
3. 点击左上角 **加载已解压的扩展程序（Load unpacked）**。
4. **选对文件夹**：点进解压后的目录，选中里面的 **`chrome-extension`** 文件夹（不要选最外层的 `lumeow-notifier` 总文件夹）。

### 3. 激活与测试
1. 打开 `https://www.lumao.world/notification?tab=activity` 并刷新一次网页（插件会自动捕获登录态）。
2. 点击浏览器右上角的拼图图标，将 **lumeow 互动与动态提醒** 固定到工具栏。
3. 点开插件弹窗，看到绿灯「双板块监听中」以及下方预览出你的最近互动和动态，即代表激活成功。
4. 如需邮件提醒，在弹窗下方填入上一步获取的 **Apps Script 链接** 和 **SECRET 暗号**，点一下「发送测试提醒」，去收件箱（及垃圾箱）确认是否收到测试邮件。

### 4. 旧版本升级到 v2.1.0 说明
v2.1.0 修复了长时间运行或电脑休眠唤醒后定时器偶发停止更新的问题（新增**定时器自愈**机制、**15 秒请求超时保护**与防重复检查锁）：
* 直接用新版的 `chrome-extension` 文件夹覆盖旧目录，然后打开 `chrome://extensions/`（或 `edge://extensions/`），点击插件卡片右下角的 **刷新（🔄）** 图标即可无缝升级，原有配置不会丢失。

---

## 方案二：GitHub Actions 24 小时云端监控（关机也能收）

适合希望电脑关机、出门在外也能 24 小时收到新卡和互动邮件的用户。

### 1. 创建你自己的私有仓库并上传文件
1. 登录 GitHub，点击右上角 `+` -> **New repository**。
2. 填写仓库名（如 `my-lumeow-notifier`），权限务必选择 **Private（私有）**，点击 **Create repository**。
3. 在新建好的空仓库页面，找到并点击蓝色链接 **`uploading an existing file`**。
4. **上传文件（必须保持文件夹层级！）**：
   * 在电脑上打开解压后的 **`lumeow-notifier` 文件夹内部**（先按最上方教程显示隐藏文件，确保能看到 `.github`）。
   * 同时选中 **`.github`** 和 **`cloud-actions`** 这两个文件夹，直接拖进网页的虚线框里。
   * ⚠️ **注意两个新手坑**：不要直接拖最外层的 `lumeow-notifier` 总文件夹；也不要把里面的 `.yml` 和 `.py` 单独拿出来平铺传到根目录！
   * 拉到页面最底部，点击绿色 **`Commit changes`** 保存。

#### ✅ 核对最终目录结构
上传完成后，回到仓库的 **Code** 页面，必须能看到以下**完全一致**的结构（区分大小写）：
```text
你的仓库根目录/
├── .github/
│   └── workflows/
│       └── lumeow-monitor.yml
└── cloud-actions/
    └── monitor.py
```

> **如果传错位置了怎么办？（不用删掉重传）**  
> 在 GitHub 网页的 **Code** 页面点开错位的文件 -> 点右上角 **铅笔图标（Edit this file）** -> 在上方文件名输入框最前面补上路径（例如把 `lumeow-monitor.yml` 改成 `.github/workflows/lumeow-monitor.yml`，把 `monitor.py` 改成 `cloud-actions/monitor.py`） -> 点右上角绿色 **`Commit changes...`** 保存即可。

### 2. 获取你的 `Authorization` 登录凭证
1. 在 Chrome / Edge 打开 `https://www.lumao.world/notification?tab=activity` 并登录。
2. 按 `F12` 打开开发者工具，切到 **Network（网络）** -> 勾选 **Fetch/XHR**，在过滤框输入 `activity`，刷新网页。
3. 点开列表里的 `list?pageSize=20`，在右侧 **Headers -> Request Headers** 中找到 `Authorization`，复制冒号后面的完整内容。

### 3. 在你的私有仓库配置 Secrets
进入你的私有仓库 -> 顶部 **Settings** -> 左侧 **Secrets and variables** -> **Actions** -> **New repository secret**，按需添加：

| Secret 名称 | 是否必填 | 说明 |
| --- | --- | --- |
| `LUMAO_AUTH` | **必填** | 第 2 步复制的 `Authorization` 完整值 |
| `EMAIL_BRIDGE_URL` | 邮件推送必填 | 部署的 Google Apps Script `/exec` 链接 |
| `EMAIL_SECRET` | 邮件推送必填 | 你在 Google Apps Script 里设置的 `SECRET` 暗号 |
| `DISCORD_WEBHOOK_URL` | 可选 | Discord 频道的 Webhook 链接 |
| `BARK_URL` | 可选 | iOS Bark 的推送链接（如 `https://api.day.app/你的Key/`） |

> 至少配置 `EMAIL_BRIDGE_URL`、`DISCORD_WEBHOOK_URL`、`BARK_URL` 中的任意一种推送方式。

### 4. 启动并测试运行
1. 点击仓库顶部的 **Actions** 标签页。
   * *如果页面显示「Get started with GitHub Actions」引导页，说明 `.github/workflows/lumeow-monitor.yml` 没放对路径，请回第 1 步核对目录结构。*
2. 左侧栏点击 **`lumeow 互动与动态监控`**。
3. 点击右上角绿色的 **`Run workflow`** 按钮，在弹出的小框里再点一次 **`Run workflow`** 确认。
   * *提示：列表上方显示的 `Auto-refresh: 30s` 只是网页自动刷新状态的频率，不用管它。*
4. 等待约 20–30 秒后刷新页面，看到该条记录前面变成 **绿色对勾（✅）** 即代表跑通！
5. **如何测试发信**：首次运行会静默记录当前已有消息并自动生成 `seen_uids.json`，不会用旧消息轰炸邮箱；之后产生一条新互动或新动态时，再次点一次 **`Run workflow`**（或等定时自动运行），即可在邮箱收到 `[lumeow ...]` 提醒邮件。

---

## 常见报错排查（纯新手速查）

| 现象 / 报错信息 | 原因 | 解决方法 |
| :--- | :--- | :--- |
| Apps Script 部署窗口点不动、选不了类型 | 点了中间大齿轮，或代码未保存（顶部显示「未能保存更改」） | 先 `Ctrl+S` 保存至橙点消失 -> 点部署窗口**左上角「选择类型」旁的小齿轮** |
| GitHub Actions 页面看不到工作流 | `.yml` 文件放到了根目录，没放进 `.github/workflows/` | 按方案二第 1 步，用网页铅笔图标把路径改为 `.github/workflows/lumeow-monitor.yml` |
| 报错 `No such file or directory: cloud-actions/monitor.py` | `monitor.py` 没放进 `cloud-actions` 文件夹或拼写错误 | 检查文件夹名是否严格为全小写 `cloud-actions`，并用铅笔图标改对路径 |
| 改完文件路径后，点重跑依然报同样的错 | 在旧的失败记录里点了 **`Re-run jobs`**（只会重跑旧代码） | 点左上角返回工作流列表页，重新点击绿色 **`Run workflow`** 发起全新运行 |
| 运行日志里出现黄色警告 `Node.js 20 is deprecated` | GitHub Actions 平台的常规环境升级提示 | **不影响使用，直接忽略即可** |
| 测试邮件没在收件箱看到 | 被 Gmail 自动归入了垃圾邮件箱 | 去垃圾箱找回，并按上文设置 `[lumeow` 永不进垃圾箱过滤器 |

---

## 常见问题 FAQ

- **会被封号吗？**
  脚本与插件默认每 15 分钟仅发两次最基础的只读请求（拉取通知中心第 1 页），不做任何高频并发或写入操作，对服务器压力极低。请勿自行把间隔改到几秒一次。
- **电脑熄屏了插件还能工作吗？**
  仅关闭屏幕不影响插件运行；如果电脑进入睡眠/休眠，检查会暂停，唤醒后 v2.1 插件会自动恢复定时器并补查。若想插电挂机不中断，可在系统电源设置中将「接通电源后进入睡眠」改为「从不」；若希望彻底关机也能收，直接用方案二（GitHub Actions）。
- **登录凭证过期了怎么办？**
  - **插件版**：收到过期提醒后，打开 `lumao.world` 网页刷新或重新登录一次，插件会自动接管新凭证，无需改配置。
  - **云端版**：收到「云端登录态已过期」邮件后，重新按 F12 复制新的 `Authorization`，覆盖 GitHub 里的 `LUMAO_AUTH` 即可。
- **为什么 GitHub Actions 不是严格整 15 分钟发一次？**
  GitHub Actions 免费定时队列在高峰期偶尔会有 3–10 分钟波动，属于平台正常现象。

---

## 隐私与免责声明

- 本工具为第三方开源辅助工具，与 `lumao.world` 官方无任何关联。
- 所有登录凭证仅保存在你本地浏览器（`chrome.storage.local`）或你自己的私有 GitHub Secrets 中，不会上传至任何作者或第三方服务器。
- 请合理控制查询频率，切勿用于批量爬取或滥用平台接口。本项目基于 [MIT License](LICENSE) 开源。
