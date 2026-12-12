"""
Local Markdown Knowledge Base - Backend & File Indexer
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Any

from flask import Flask, jsonify, render_template, request

IGNORED_DIRS = {
    ".git",
    ".svn",
    ".hg",
    ".obsidian",
    ".trash",
    "node_modules",
    "__pycache__",
    ".venv",
    "venv",
    "dist",
    "build",
}

CONFIG_DIR = Path.home() / ".md-kb"
CONFIG_FILE = CONFIG_DIR / "config.json"
SAMPLE_VAULT_DIR = CONFIG_DIR / "sample-vault"

# Regex patterns for metadata extraction
FRONTMATTER_RE = re.compile(r"^---\s*\r?\n(.*?)\r?\n---\s*(?:\r?\n|$)", re.DOTALL)
FENCED_CODE_RE = re.compile(r"```[\s\S]*?```|~~~[\s\S]*?~~~")
INLINE_CODE_RE = re.compile(r"`[^`\n]+`")
H1_RE = re.compile(r"^#\s+(.+?)\s*$", re.MULTILINE)
WIKILINK_RE = re.compile(r"\[\[([^\]|#\n]+)(?:#[^\]|\n]+)?(?:\|[^\]]+)?\]\]")
MD_LINK_RE = re.compile(r"\[[^\]]*\]\(([^)\n]+\.md)(?:#[^)\n]+)?\)")
INLINE_TAG_RE = re.compile(r"(?:^|[\s(])#([A-Za-z0-9_\-\u4e00-\u9fff/]+)")


def resource_path(relative_path: str) -> Path:
    """Resolve resource path for both dev mode and PyInstaller bundle."""
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return base / relative_path


def ensure_sample_vault() -> Path:
    """Create a starter sample vault if user has no workspace yet."""
    if SAMPLE_VAULT_DIR.exists() and any(SAMPLE_VAULT_DIR.glob("*.md")):
        return SAMPLE_VAULT_DIR

    SAMPLE_VAULT_DIR.mkdir(parents=True, exist_ok=True)
    sub = SAMPLE_VAULT_DIR / "指南"
    sub.mkdir(exist_ok=True)

    samples = {
        "欢迎使用.md": """---
tags: [入门, 知识库]
---

# 欢迎使用本地 Markdown 知识库

这是一个轻量、离线可用的本地 Markdown 知识库桌面应用。你可以随时打开电脑上的任意文件夹作为知识库。

## 核心特性

- **极速检索**：按下 `Ctrl + K` 呼出命令面板，毫秒级搜索文件名、标签与正文片段。
- **双链与图谱**：使用 `[[快速上手]]` 或 `[[语法与公式示例]]` 建立文档关联，点击右上角「图谱」可视化知识网络。
- **阅读与轻量编辑**：默认专注阅读，点击顶部「分栏」或「编辑」即可随时修改并 `Ctrl + S` 保存。
- **富文本渲染**：原生支持代码高亮、Mermaid 流程图与 LaTeX 数学公式。

## 推荐目录结构

```text
my-notes/
├── 欢迎使用.md
├── 指南/
│   ├── 快速上手.md
│   └── 语法与公式示例.md
└── 随手记.md
```

试试点击右侧大纲跳转，或者在左侧切换到 [[快速上手]]！
""",
        "指南/快速上手.md": """---
tags: [入门, 快捷键]
---

# 快速上手

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + K` | 打开全局搜索命令面板 |
| `Ctrl + S` | 保存当前编辑的文档 |
| `Ctrl + E` | 切换阅读 / 编辑模式 |
| `Ctrl + \\` | 折叠 / 展开左侧目录树 |

## 标签与双链

1. 在文档顶部 YAML Frontmatter 中写 `tags: [标签A, 标签B]`，或在正文中直接使用 `#标签名`。
2. 在正文中输入 `[[文档名]]` 即可建立双向链接，查看 [[欢迎使用]] 或 [[语法与公式示例]]。

#效率工具 #Markdown
""",
        "指南/语法与公式示例.md": """---
tags: [Markdown, 示例]
---

# 语法与公式示例

这里展示了常见技术文档元素的渲染效果，关联文档：[[欢迎使用]]。

## 代码高亮

```python
def fibonacci(n: int) -> list[int]:
    seq = [0, 1]
    while len(seq) < n:
        seq.append(seq[-1] + seq[-2])
    return seq[:n]

print(fibonacci(8))
```

## Mermaid 流程图

```mermaid
flowchart LR
    A[本地 Markdown 文件夹] --> B[实时索引与解析]
    B --> C[阅读与大纲 TOC]
    B --> D[Ctrl+K 全文检索]
    B --> E[双向链接与知识图谱]
```

## LaTeX 数学公式

行内公式：质能方程 $E = mc^2$，欧拉恒等式 $e^{i\\pi} + 1 = 0$。

块级公式：

$$
\\text{Attention}(Q, K, V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V
$$
""",
    }

    for rel, content in samples.items():
        target = SAMPLE_VAULT_DIR / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")

    return SAMPLE_VAULT_DIR


class VaultManager:
    """Manages local Markdown vault state, indexing, search, and graph data."""

    def __init__(self) -> None:
        self.root: Path = self._load_initial_root()
        self.recent_roots: list[str] = self._load_recent_roots()
        self.window: Any = None  # Set by app.py when pywebview window is created

    def _load_config(self) -> dict[str, Any]:
        if CONFIG_FILE.exists():
            try:
                return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
            except Exception:
                return {}
        return {}

    def _save_config(self, data: dict[str, Any]) -> None:
        CONFIG_DIR.mkdir(parents=True, exist_ok=True)
        CONFIG_FILE.write_text(
            json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
        )

    def _load_initial_root(self) -> Path:
        cfg = self._load_config()
        last = cfg.get("last_root")
        if last and Path(last).is_dir():
            return Path(last).resolve()
        return ensure_sample_vault().resolve()

    def _load_recent_roots(self) -> list[str]:
        cfg = self._load_config()
        recents = [p for p in cfg.get("recent_roots", []) if Path(p).is_dir()]
        root_str = str(self.root)
        if root_str not in recents:
            recents.insert(0, root_str)
        return recents[:8]

    def set_root(self, folder_path: str) -> Path:
        target = Path(folder_path).resolve()
        if not target.is_dir():
            raise ValueError(f"目录不存在: {folder_path}")
        self.root = target
        cfg = self._load_config()
        recents = [p for p in cfg.get("recent_roots", []) if Path(p).is_dir() and p != str(target)]
        recents.insert(0, str(target))
        self.recent_roots = recents[:8]
        cfg["last_root"] = str(target)
        cfg["recent_roots"] = self.recent_roots
        self._save_config(cfg)
        return self.root

    def resolve_safe(self, rel_path: str) -> Path:
        clean = rel_path.replace("\\", "/").lstrip("/")
        candidate = (self.root / clean).resolve()
        try:
            candidate.relative_to(self.root)
        except ValueError as exc:
            raise PermissionError("非法路径访问") from exc
        return candidate

    def _extract_metadata(self, rel_path: str, text: str) -> dict[str, Any]:
        tags: list[str] = []
        body = text

        fm_match = FRONTMATTER_RE.match(text)
        if fm_match:
            fm_block = fm_match.group(1)
            body = text[fm_match.end():]
            # Parse tags: [a, b] or YAML list
            inline_list = re.search(r"^tags\s*:\s*\[([^\]]*)\]", fm_block, re.MULTILINE)
            if inline_list:
                for t in inline_list.group(1).split(","):
                    cleaned = t.strip().strip("'\"")
                    if cleaned and cleaned not in tags:
                        tags.append(cleaned)
            else:
                yaml_list = re.search(
                    r"^tags\s*:\s*\r?\n((?:\s*-\s*.+\r?\n?)+)", fm_block, re.MULTILINE
                )
                if yaml_list:
                    for line in yaml_list.group(1).splitlines():
                        cleaned = re.sub(r"^\s*-\s*", "", line).strip().strip("'\"")
                        if cleaned and cleaned not in tags:
                            tags.append(cleaned)

        stripped_body = FENCED_CODE_RE.sub("", body)
        stripped_body = INLINE_CODE_RE.sub("", stripped_body)

        for m in INLINE_TAG_RE.finditer(stripped_body):
            tag = m.group(1).rstrip(".,;:!?)")
            # Ignore pure hex colors like #fff or #123456
            if re.fullmatch(r"[0-9a-fA-F]{3,8}", tag):
                continue
            if tag and tag not in tags:
                tags.append(tag)

        h1 = H1_RE.search(stripped_body)
        title = h1.group(1).strip() if h1 else Path(rel_path).stem

        links: list[str] = []
        for m in WIKILINK_RE.finditer(stripped_body):
            target = m.group(1).strip()
            if target and target not in links:
                links.append(target)
        for m in MD_LINK_RE.finditer(stripped_body):
            target = m.group(1).strip()
            if not target.startswith(("http://", "https://")) and target not in links:
                links.append(target)

        return {
            "title": title,
            "tags": tags,
            "links": links,
            "word_count": len(re.sub(r"\s+", "", body)),
        }

    def scan_vault(self) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]], dict[str, int]]:
        """Walk root and return (tree, docs_by_path, tag_counts)."""
        docs: dict[str, dict[str, Any]] = {}
        tag_counts: dict[str, int] = {}

        def walk_dir(directory: Path) -> list[dict[str, Any]]:
            items: list[dict[str, Any]] = []
            try:
                entries = sorted(
                    directory.iterdir(),
                    key=lambda p: (not p.is_dir(), p.name.lower()),
                )
            except PermissionError:
                return items

            for entry in entries:
                if entry.name.startswith(".") or entry.name in IGNORED_DIRS:
                    continue
                rel = entry.relative_to(self.root).as_posix()
                if entry.is_dir():
                    children = walk_dir(entry)
                    if children:
                        items.append(
                            {
                                "type": "folder",
                                "name": entry.name,
                                "path": rel,
                                "children": children,
                            }
                        )
                elif entry.is_file() and entry.suffix.lower() == ".md":
                    try:
                        text = entry.read_text(encoding="utf-8", errors="replace")
                        mtime = entry.stat().st_mtime
                    except OSError:
                        continue
                    meta = self._extract_metadata(rel, text)
                    for t in meta["tags"]:
                        tag_counts[t] = tag_counts.get(t, 0) + 1
                    doc_info = {
                        "type": "file",
                        "name": entry.name,
                        "stem": entry.stem,
                        "path": rel,
                        "title": meta["title"],
                        "tags": meta["tags"],
                        "links": meta["links"],
                        "word_count": meta["word_count"],
                        "mtime": mtime,
                    }
                    docs[rel] = doc_info
                    items.append(doc_info)
            return items

        tree = walk_dir(self.root)
        return tree, docs, tag_counts

    def _resolve_link_target(
        self, source_path: str, raw_target: str, docs: dict[str, dict[str, Any]]
    ) -> str | None:
        """Resolve [[wikilink]] or relative .md path to an existing doc path."""
        normalized = raw_target.replace("\\", "/").strip()
        if normalized.endswith(".md"):
            # Try relative to source directory first
            source_dir = Path(source_path).parent
            rel_candidate = (source_dir / normalized).as_posix()
            # Normalize .. segments safely
            parts: list[str] = []
            for part in rel_candidate.split("/"):
                if part in ("", "."):
                    continue
                if part == "..":
                    if parts:
                        parts.pop()
                else:
                    parts.append(part)
            joined = "/".join(parts)
            if joined in docs:
                return joined
            if normalized in docs:
                return normalized

        target_lower = normalized.removesuffix(".md").lower()
        # Exact path without .md
        for path in docs:
            if path.removesuffix(".md").lower() == target_lower:
                return path
        # Match by stem or title
        for path, info in docs.items():
            if info["stem"].lower() == target_lower or info["title"].lower() == target_lower:
                return path
        return None

    def get_backlinks(self, target_path: str) -> list[dict[str, str]]:
        _, docs, _ = self.scan_vault()
        backlinks: list[dict[str, str]] = []
        for path, info in docs.items():
            if path == target_path:
                continue
            for link in info["links"]:
                resolved = self._resolve_link_target(path, link, docs)
                if resolved == target_path:
                    backlinks.append({"path": path, "title": info["title"]})
                    break
        return backlinks

    def search(self, query: str = "", tag: str = "") -> list[dict[str, Any]]:
        _, docs, _ = self.scan_vault()
        q = query.strip().lower()
        results: list[dict[str, Any]] = []

        for path, info in docs.items():
            if tag and tag not in info["tags"]:
                continue

            file_path = self.root / path
            try:
                text = file_path.read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue

            if not q:
                results.append(
                    {
                        "path": path,
                        "title": info["title"],
                        "tags": info["tags"],
                        "snippet": text[:140].replace("\n", " "),
                        "line": 1,
                        "score": 1,
                    }
                )
                continue

            score = 0
            if q in info["title"].lower():
                score += 10
            if q in path.lower():
                score += 6
            if any(q in t.lower() for t in info["tags"]):
                score += 5

            snippet = ""
            match_line = 1
            lines = text.splitlines()
            for idx, line in enumerate(lines, start=1):
                pos = line.lower().find(q)
                if pos != -1:
                    score += 3
                    if not snippet:
                        start = max(0, pos - 36)
                        end = min(len(line), pos + len(q) + 64)
                        prefix = "..." if start > 0 else ""
                        suffix = "..." if end < len(line) else ""
                        snippet = f"{prefix}{line[start:end].strip()}{suffix}"
                        match_line = idx

            if score > 0:
                if not snippet and lines:
                    snippet = lines[0][:100]
                results.append(
                    {
                        "path": path,
                        "title": info["title"],
                        "tags": info["tags"],
                        "snippet": snippet,
                        "line": match_line,
                        "score": score,
                    }
                )

        results.sort(key=lambda item: (-item["score"], item["title"].lower()))
        return results[:50]

    def build_graph(self) -> dict[str, Any]:
        _, docs, _ = self.scan_vault()
        nodes: list[dict[str, Any]] = []
        edges: list[dict[str, str]] = []
        edge_keys: set[tuple[str, str, str]] = set()
        degree: dict[str, int] = {p: 0 for p in docs}

        for path, info in docs.items():
            for raw_link in info["links"]:
                target = self._resolve_link_target(path, raw_link, docs)
                if target and target != path:
                    key = (path, target, "link")
                    if key not in edge_keys:
                        edge_keys.add(key)
                        edges.append({"source": path, "target": target, "kind": "link"})
                        degree[path] += 1
                        degree[target] += 1

        # Add weak edges for shared tags when docs share at least one tag
        tag_groups: dict[str, list[str]] = {}
        for path, info in docs.items():
            for t in info["tags"]:
                tag_groups.setdefault(t, []).append(path)

        for t, group in tag_groups.items():
            if len(group) < 2 or len(group) > 15:
                continue
            for i in range(len(group)):
                for j in range(i + 1, len(group)):
                    a, b = sorted((group[i], group[j]))
                    key = (a, b, "tag")
                    if key not in edge_keys and (a, b, "link") not in edge_keys and (b, a, "link") not in edge_keys:
                        edge_keys.add(key)
                        edges.append({"source": a, "target": b, "kind": "tag", "label": f"#{t}"})
                        degree[a] += 1
                        degree[b] += 1

        for path, info in docs.items():
            nodes.append(
                {
                    "id": path,
                    "title": info["title"],
                    "tags": info["tags"],
                    "degree": degree.get(path, 0),
                    "word_count": info["word_count"],
                }
            )

        return {"nodes": nodes, "edges": edges}


def create_app(vault: VaultManager) -> Flask:
    app = Flask(
        __name__,
        template_folder=str(resource_path("templates")),
        static_folder=str(resource_path("static")),
    )
    app.config["JSON_AS_ASCII"] = False

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/api/state")
    def get_state():
        tree, docs, tag_counts = vault.scan_vault()
        return jsonify(
            {
                "root": str(vault.root),
                "root_name": vault.root.name,
                "recent_roots": vault.recent_roots,
                "tree": tree,
                "doc_count": len(docs),
                "tags": [
                    {"name": k, "count": v}
                    for k, v in sorted(tag_counts.items(), key=lambda x: (-x[1], x[0].lower()))
                ],
            }
        )

    @app.post("/api/open-folder")
    def open_folder():
        data = request.get_json(silent=True) or {}
        folder = data.get("path")

        if not folder:
            if vault.window is not None:
                import webview

                selected = vault.window.create_file_dialog(
                    webview.FOLDER_DIALOG, directory=str(vault.root)
                )
                if not selected:
                    return jsonify({"cancelled": True})
                folder = selected[0]
            else:
                return jsonify({"error": "未提供目录路径"}), 400

        try:
            new_root = vault.set_root(folder)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        return jsonify({"root": str(new_root), "root_name": new_root.name})

    @app.get("/api/file")
    def read_file():
        rel_path = request.args.get("path", "")
        if not rel_path:
            return jsonify({"error": "缺少 path 参数"}), 400
        try:
            target = vault.resolve_safe(rel_path)
        except PermissionError as exc:
            return jsonify({"error": str(exc)}), 403

        if not target.is_file():
            return jsonify({"error": "文件不存在"}), 404

        content = target.read_text(encoding="utf-8", errors="replace")
        meta = vault._extract_metadata(rel_path, content)
        backlinks = vault.get_backlinks(rel_path)
        return jsonify(
            {
                "path": rel_path,
                "name": target.name,
                "title": meta["title"],
                "content": content,
                "tags": meta["tags"],
                "links": meta["links"],
                "word_count": meta["word_count"],
                "backlinks": backlinks,
                "mtime": target.stat().st_mtime,
            }
        )

    @app.post("/api/file")
    def save_file():
        data = request.get_json(silent=True) or {}
        rel_path = data.get("path", "")
        content = data.get("content", "")
        if not rel_path:
            return jsonify({"error": "缺少 path 参数"}), 400
        try:
            target = vault.resolve_safe(rel_path)
        except PermissionError as exc:
            return jsonify({"error": str(exc)}), 403

        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        meta = vault._extract_metadata(rel_path, content)
        return jsonify(
            {
                "ok": True,
                "path": rel_path,
                "title": meta["title"],
                "tags": meta["tags"],
                "word_count": meta["word_count"],
                "mtime": target.stat().st_mtime,
            }
        )

    @app.post("/api/file/create")
    def create_file():
        data = request.get_json(silent=True) or {}
        rel_path = (data.get("path") or "").strip()
        if not rel_path:
            return jsonify({"error": "文件名不能为空"}), 400
        if not rel_path.lower().endswith(".md"):
            rel_path += ".md"
        try:
            target = vault.resolve_safe(rel_path)
        except PermissionError as exc:
            return jsonify({"error": str(exc)}), 403

        if target.exists():
            return jsonify({"error": "文件已存在"}), 409

        target.parent.mkdir(parents=True, exist_ok=True)
        stem = target.stem
        default_content = data.get("content") or f"# {stem}\n\n"
        target.write_text(default_content, encoding="utf-8")
        rel = target.relative_to(vault.root).as_posix()
        return jsonify({"ok": True, "path": rel})

    @app.post("/api/file/rename")
    def rename_file():
        data = request.get_json(silent=True) or {}
        old_path = (data.get("old_path") or "").strip()
        new_path = (data.get("new_path") or "").strip()
        if not old_path or not new_path:
            return jsonify({"error": "路径不能为空"}), 400
        if not new_path.lower().endswith(".md"):
            new_path += ".md"
        try:
            src = vault.resolve_safe(old_path)
            dst = vault.resolve_safe(new_path)
        except PermissionError as exc:
            return jsonify({"error": str(exc)}), 403

        if not src.is_file():
            return jsonify({"error": "原文件不存在"}), 404
        if dst.exists():
            return jsonify({"error": "目标文件已存在"}), 409

        dst.parent.mkdir(parents=True, exist_ok=True)
        src.rename(dst)
        return jsonify({"ok": True, "path": dst.relative_to(vault.root).as_posix()})

    @app.post("/api/file/delete")
    def delete_file():
        data = request.get_json(silent=True) or {}
        rel_path = (data.get("path") or "").strip()
        if not rel_path:
            return jsonify({"error": "路径不能为空"}), 400
        try:
            target = vault.resolve_safe(rel_path)
        except PermissionError as exc:
            return jsonify({"error": str(exc)}), 403

        if not target.is_file():
            return jsonify({"error": "文件不存在"}), 404

        target.unlink()
        return jsonify({"ok": True})

    @app.get("/api/search")
    def search_files():
        q = request.args.get("q", "")
        tag = request.args.get("tag", "")
        return jsonify({"results": vault.search(query=q, tag=tag)})

    @app.get("/api/graph")
    def get_graph():
        return jsonify(vault.build_graph())

    @app.get("/api/resolve-link")
    def resolve_link():
        source = request.args.get("source", "")
        target = request.args.get("target", "")
        _, docs, _ = vault.scan_vault()
        resolved = vault._resolve_link_target(source, target, docs)
        return jsonify({"resolved": resolved})

    return app
