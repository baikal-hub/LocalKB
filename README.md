# LocalKB

<p align="center">
  <img src="assets/icon.png" width="84" alt="LocalKB Logo" />
</p>

<p align="center">
  轻量、完全离线的本地 Markdown 知识库桌面应用
</p>

---

## 特性亮点

- **本地文件夹即知识库**：打开电脑上的任意文件夹，自动扫描目录树、YAML Frontmatter 标签与行内 `#tag`，无需导入导出或迁移格式。
- **专注阅读 + 轻量编辑**：默认专注阅读模式，支持一键切换 `阅读 / 分栏 / 编辑`，支持新建、重命名、删除与 `Ctrl + S` 保存。
- **技术文档全格式支持**：内置离线渲染引擎，支持代码语法高亮与一键复制、Mermaid 流程图、KaTeX 数学公式、大纲目录（TOC）与反向链接。
- **毫秒级全局检索**：按下 `Ctrl + K` 呼出命令面板，实时检索文档标题、标签（支持 `#标签` 过滤）与正文片段。
- **交互式知识图谱**：基于 `[[双链]]`、相对 `.md` 链接与共享标签自动构建力导向知识网络，支持拖拽节点、缩放画布与点击跳转。
- **扁平化现代界面**：支持浅色 / 深色主题无缝切换，零外网依赖。

## 快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + K` | 打开全局搜索命令面板 |
| `Ctrl + S` | 保存当前编辑的文档 |
| `Ctrl + E` | 切换阅读 / 分栏编辑模式 |
| `Ctrl + \` | 折叠 / 展开左侧目录树 |
| `Esc` | 关闭搜索面板或知识图谱 |

## 项目结构

```text
LocalKB/
├── app.py                  # PyWebView 桌面窗口与本地服务入口
├── backend.py              # 目录索引、全文检索、双链与图谱 API
├── assets/                 # 应用图标资源 (icon.ico / icon.png)
├── templates/
│   └── index.html          # 单页主界面模板
├── static/
│   ├── css/style.css       # 扁平化浅/深色主题样式
│   ├── js/app.js           # 前端渲染、编辑器、图谱与交互逻辑
│   └── vendor/             # 离线前端库 (marked / highlight.js / mermaid / katex)
├── requirements.txt
└── LICENSE
```

## 本地运行与打包

### 1. 安装依赖并运行

```bash
pip install -r requirements.txt
python app.py
```

### 2. 打包为独立桌面程序（Windows）

```bash
pyinstaller --noconfirm --onedir --windowed --name LocalKB --icon assets/icon.ico --add-data "templates;templates" --add-data "static;static" --exclude-module PyQt5 --exclude-module PyQt6 --exclude-module PySide2 --exclude-module PySide6 --exclude-module tkinter --exclude-module cryptography --exclude-module bcrypt --exclude-module numpy --exclude-module PIL --exclude-module matplotlib --exclude-module pandas --exclude-module scipy app.py
```

打包产物位于 `dist/LocalKB/LocalKB.exe`。

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
