# BNMB-desktop · 变にまび 桌面版

日语动词活用训练「变にまび」的桌面端，基于 **Tauri 2 + React + Vite**。
前端从 [BNMB-android](https://github.com/kenaut/BNMB-android) 搬移，去掉安卓原生桥，改为左侧常驻菜单栏的桌面布局；学习数据默认全部保存在本机，离线可用。

## 功能

- 12 种活用形训练：辞书形、ます、ない、て、た、可能、意向、命令、条件（ば）、受身、使役、使役受身
- 五段 / 一段 / サ变 / カ变及 行く、ある 等不规则变化；597 词 JLPT N5–N1 词库
- 变形训练、形辩训练、语法活用训练、自选范围练习、错题本与错题重练
- 学习统计、连胜日历、XP、排行榜（日 / 周 / 月 / 总）、好友与关注
- 内置教程、活用速查表与离线视频；12 种音效实时合成
- TTS 开箱即用：默认走系统语音（无需 Key、离线可用），也可切换云端 AI TTS
- 多主题（跟随系统 / 浅色 / 深色 / 暖白纸张 / 极光蓝 / 暮紫 / 墨绿）、字体与字号设置（内置思源宋体 / 系统字体 / 本机任意字体，85%–130% 缩放，一键恢复默认）、液态玻璃外观、做题偏好
- 备份 JSON 导出 / 导入：桌面端使用系统文件对话框选择保存位置
- 可选云端账号与增量同步；未配置后端时直接使用「本地账户」即可完整练习

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `src/` | React 前端（从安卓端搬移，已去除安卓专属代码） |
| `src/App.tsx` | 桌面端主框架与左侧菜单栏 |
| `src/desktop/bridge.ts` | Tauri 原生能力适配：文件对话框、外链、版本 |
| `src-tauri/` | Tauri 2 Rust 工程、窗口 / 打包配置、图标 |
| `.github/workflows/build-desktop.yml` | Windows / Linux 双平台 CI 打包 |

## 本地开发

需要 Node.js 20+、Rust 1.77+。Linux 还需 WebKitGTK 等系统依赖（见下方）。

```bash
npm install
npm run dev          # 浏览器预览，端口 1420
npm run tauri dev    # Tauri 桌面调试窗口
npm test             # 单元测试
npm run build        # 类型检查 + 构建前端到 dist/
```

## 打包

```bash
# Windows：生成 MSI 与 NSIS 安装包
npm run tauri build -- --bundles msi,nsis

# Linux：生成 DEB、AppImage、RPM
npm run tauri build -- --bundles deb,appimage,rpm
```

在 Windows 本机可直接双击运行 `scripts/build-windows.bat`，或手动执行：

```bash
npm run tauri build -- --bundles nsis,msi
```

输出：
- `nsis/*.exe`：普通用户安装程序（推荐）
- `msi/*.msi`：企业部署用

产物位于 `src-tauri/target/release/bundle/`。`tauri.conf.json` 中 `identifier` 为
`com.kenaut.bnmb.desktop`，与安卓端 `com.kenaut.bnmb` 相互独立。

发布流程：推送 `v1.0.0` 这类标签后，CI 会自动同步 `package.json`、`package-lock.json`
和 `tauri.conf.json` 的版本号，构建 Windows（MSI + NSIS）与 Linux（DEB + AppImage + RPM）
安装包，并上传到 GitHub Releases。应用内「检查更新」会读取最新 Release 并打开发布页。

Linux（Fedora）：

```bash
sudo dnf install webkit2gtk4.1-devel javascriptcoregtk4.1-devel \
  gtk3-devel libayatana-appindicator-gtk3-devel librsvg2-devel \
  rpm-build dpkg fakeroot
```

Linux（Debian / Ubuntu）：

```bash
sudo apt install build-essential curl wget file libwebkit2gtk-4.1-dev \
  libjavascriptcoregtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev \
  libssl-dev libxdo-dev rpm
```

系统语音为可选增强：Linux 安装 `espeak-ng` 或 `speech-dispatcher` 后，即使 WebView 不支持语音合成也能朗读；Windows 建议安装日语语音包。

Fedora 上可一次打出 deb / rpm / AppImage（需先 `sudo dnf install dpkg`）：
```bash
npm run tauri build -- --bundles deb,rpm,appimage
```
生成的 deb 依赖较新的 glibc，正式发布若需要兼容 Ubuntu 22.04，可改用 Ubuntu CI 产物。

## 云端账号

核心练习无需后端。桌面端默认使用网页端的 Pages 代理入口 `https://bnmb-apf.pages.dev`：
`/api/*` 由 Cloudflare 边缘函数内部转发到 Worker，国内网络可直接访问。
请求通过 Tauri 原生 HTTP 客户端发出，会话 Cookie 由 Rust 侧 Cookie Jar 持久化，
不经过 WebView 的跨站 Cookie 与 CORS 限制，因此无需修改 Worker 的 `APP_ORIGIN`。
本地账户模式下所有数据仍只保存在本机。

如需改用其他后端，构建时覆盖：

```bash
VITE_API_BASE_URL=https://bnmb-api.liuhuiquan12022.workers.dev npm run tauri build -- --bundles deb,appimage,rpm
```

自定义域名需同步加入 `src-tauri/capabilities/default.json` 的 `http:default` scope。
TTS API Key 只写入本机 `bnmb-tts`，不会随备份导出。

## 与安卓端的差异

- 导航从底部栏改为左侧菜单栏，练习时自动隐藏以沉浸答题
- 安卓本地 TTS 改为跨平台的「系统语音」：WebView 语音合成优先，Linux/macOS 回退到 `spd-say` / `espeak-ng` / `say`，Windows 回退到 SAPI
- 去掉系统通知、APK 更新、原生状态栏颜色等安卓平台专属功能
- 数据导入 / 导出改为系统文件对话框；外部链接由系统默认浏览器打开
- 保留云同步、排行榜、好友、语法、统计等全部共用功能

## License

MIT
