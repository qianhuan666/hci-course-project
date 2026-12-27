# 人机交互技术课程大作业

南京理工大学计算机科学与工程系

## 校园全天候健康管家

[项目文档总目录](./项目文档/README.md) · [界面设计](./项目文档/03-交互与视觉设计/DESIGN.md) · [安卓真机测试清单](./项目文档/06-测试与验收/校园健康管家-安卓App真机测试清单.md)

当前以 [v0.3 开发基线](./项目文档/04-开发与运行/校园全天候健康管家-开发基线-v0.3.md) 为准，已搭建前端工程和四个模块的基础流程。详细需求见 [v0.3 功能清单](./项目文档/02-产品与需求/校园全天候健康管家-功能清单-v0.3.md)。

### 安卓安装包

在 [Android APK](https://github.com/qianhuan666/hci-course-project/actions/workflows/android.yml) 打开最近一次成功运行，下载 **CampusHealth-Android-编号**，解压后在安卓手机打开 `CampusHealth.apk`。下载构建产物需登录 GitHub，保留 30 天。`unsigned-intermediate` 只用于签名步骤，不能安装。

本地下载的签名安装包统一保存为 `SourceCode/校园健康管家-<工作流编号>.apk`，编号取自 `CampusHealth-Android-<工作流编号>`。例如，第 9 次构建保存为 `SourceCode/校园健康管家-9.apk`。用随包提供的 `CampusHealth.apk.sha256` 校验文件，保留各版本的安装包，不将 APK 提交到 Git。

推送 `SourceCode/` 或安卓工作流变更到 `main` 时自动打包，也可以在该工作流选择 **Run workflow** 并选用 `main`。无需在本机配置 Android SDK。CI 采用 Node.js 24、JDK 21 和 Android SDK 36，使用 `npm run android:sync` 打包本地页面和姿态模型。天气需要联网，摄像头由用户主动授权。请使用较新的 Android System WebView。

应用包名为 `io.github.qianhuan666.campushealth`。每次新运行使用递增的工作流编号作为版本号。更新时请直接覆盖安装，卸载会清除应用数据。浏览器与应用的本地数据相互独立。签名使用仅允许 main 分支的 `android-signing` 环境中的 `ANDROID_STORE_BASE64` 和 `ANDROID_STORE_PASSWORD`，请勿提交密钥或更换签名。

### 网页版

快速启动请使用 Node.js 24.14.0 和 npm 11.9.0：

```sh
cd SourceCode
npm ci
npm run dev
```

Windows 用户也可直接双击项目根目录的[一键启动脚本](./一键启动.bat)。
分步安装、Windows PowerShell 命令、生产构建与部署、常见问题见[启动说明](./项目文档/04-开发与运行/启动说明.md)。工程入口、测试样例与扩展方式见[前端开发指南](./项目文档/04-开发与运行/前端开发指南.md)。

## 小组成员与分工

具体任务、交付日期、报告章节和验收要求见 [四人分工与交付计划](./项目文档/05-项目计划与复盘/校园全天候健康管家-四人分工与交付计划.md)。

- 索南尖措负责全部代码开发、自动化测试和工程交付。
- 要一凡负责用户研究、场景与任务分析、提交材料整理。
- 杨宇航负责两轮可用性评估、数据分析与复测。
- 王蓉负责交互原型、视觉设计、报告排版和视频制作。
