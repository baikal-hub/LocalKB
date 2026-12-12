(() => {
  "use strict";

  const state = {
    root: "",
    rootName: "",
    tree: [],
    tags: [],
    currentPath: null,
    currentContent: "",
    dirty: false,
    mode: "read", // read | split | edit
    theme: localStorage.getItem("mdkb-theme") || "light",
    collapsedFolders: new Set(),
    cmdSelectedIdx: 0,
    cmdResults: [],
  };

  const els = {
    html: document.documentElement,
    hljsTheme: document.getElementById("hljs-theme"),
    btnTheme: document.getElementById("btn-theme"),
    iconSun: document.getElementById("icon-sun"),
    iconMoon: document.getElementById("icon-moon"),
    sidebar: document.getElementById("sidebar"),
    rightPanel: document.getElementById("right-panel"),
    btnToggleSidebar: document.getElementById("btn-toggle-sidebar"),
    btnToggleToc: document.getElementById("btn-toggle-toc"),
    btnVaultMenu: document.getElementById("btn-vault-menu"),
    vaultMenu: document.getElementById("vault-menu"),
    vaultName: document.getElementById("vault-name"),
    recentVaultsList: document.getElementById("recent-vaults-list"),
    btnOpenFolder: document.getElementById("btn-open-folder"),
    btnNewNote: document.getElementById("btn-new-note"),
    treeFilter: document.getElementById("tree-filter"),
    docCountBadge: document.getElementById("doc-count-badge"),
    fileTree: document.getElementById("file-tree"),
    tagsCloud: document.getElementById("tags-cloud"),
    mainArea: document.getElementById("main-area"),
    emptyState: document.getElementById("empty-state"),
    docWorkspace: document.getElementById("doc-workspace"),
    editorPath: document.getElementById("editor-path"),
    mdEditor: document.getElementById("md-editor"),
    btnSave: document.getElementById("btn-save"),
    saveStatus: document.getElementById("save-status"),
    docBreadcrumb: document.getElementById("doc-breadcrumb"),
    docTags: document.getElementById("doc-tags"),
    docWordCount: document.getElementById("doc-word-count"),
    mdPreview: document.getElementById("md-preview"),
    tocList: document.getElementById("toc-list"),
    backlinksList: document.getElementById("backlinks-list"),
    btnCmdPalette: document.getElementById("btn-cmd-palette"),
    cmdModal: document.getElementById("cmd-modal"),
    cmdInput: document.getElementById("cmd-input"),
    cmdResults: document.getElementById("cmd-results"),
    btnGraph: document.getElementById("btn-graph"),
    graphModal: document.getElementById("graph-modal"),
    btnCloseGraph: document.getElementById("btn-close-graph"),
    btnGraphReset: document.getElementById("btn-graph-reset"),
    graphShowTags: document.getElementById("graph-show-tags"),
    graphCanvas: document.getElementById("graph-canvas"),
    graphTooltip: document.getElementById("graph-tooltip"),
    graphStats: document.getElementById("graph-stats"),
    uiDialogModal: document.getElementById("ui-dialog-modal"),
    uiDialogTitle: document.getElementById("ui-dialog-title"),
    uiDialogMessage: document.getElementById("ui-dialog-message"),
    uiDialogInput: document.getElementById("ui-dialog-input"),
    uiDialogCancel: document.getElementById("ui-dialog-cancel"),
    uiDialogConfirm: document.getElementById("ui-dialog-confirm"),
    toastContainer: document.getElementById("toast-container"),
  };

  function showToast(message, type = "info") {
    const div = document.createElement("div");
    div.className = `toast ${type}`;
    div.textContent = message;
    els.toastContainer.appendChild(div);
    setTimeout(() => div.remove(), 3200);
  }

  function showDialog({
    title = "提示",
    message = "",
    hasInput = false,
    defaultValue = "",
    placeholder = "",
    confirmText = "确定",
    danger = false,
  }) {
    return new Promise((resolve) => {
      els.uiDialogTitle.textContent = title;
      els.uiDialogMessage.textContent = message;
      els.uiDialogMessage.classList.toggle("hidden", !message);

      els.uiDialogInput.classList.toggle("hidden", !hasInput);
      els.uiDialogInput.value = defaultValue;
      els.uiDialogInput.placeholder = placeholder;

      els.uiDialogConfirm.textContent = confirmText;
      els.uiDialogConfirm.className = danger ? "btn-danger-sm" : "btn-primary-sm";
      els.uiDialogModal.classList.remove("hidden");

      const cleanup = (result) => {
        els.uiDialogModal.classList.add("hidden");
        els.uiDialogConfirm.onclick = null;
        els.uiDialogCancel.onclick = null;
        els.uiDialogModal.onclick = null;
        els.uiDialogInput.onkeydown = null;
        document.removeEventListener("keydown", onEsc);
        resolve(result);
      };

      const onConfirm = () => cleanup(hasInput ? els.uiDialogInput.value : true);
      const onCancel = () => cleanup(hasInput ? null : false);
      const onEsc = (e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      };

      els.uiDialogConfirm.onclick = onConfirm;
      els.uiDialogCancel.onclick = onCancel;
      els.uiDialogModal.onclick = (e) => {
        if (e.target === els.uiDialogModal) onCancel();
      };
      els.uiDialogInput.onkeydown = (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onConfirm();
        }
      };
      document.addEventListener("keydown", onEsc);

      if (hasInput) {
        els.uiDialogInput.focus();
        els.uiDialogInput.select();
      } else {
        els.uiDialogConfirm.focus();
      }
    });
  }

  async function api(url, options = {}) {
    const resp = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    return resp.json();
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let mermaidLoadPromise = null;
  function ensureMermaidLoaded() {
    if (window.mermaid) {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: state.theme === "dark" ? "dark" : "default",
        securityLevel: "loose",
      });
      return Promise.resolve(window.mermaid);
    }
    if (!mermaidLoadPromise) {
      mermaidLoadPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/static/vendor/mermaid.min.js";
        script.onload = () => {
          window.mermaid.initialize({
            startOnLoad: false,
            theme: state.theme === "dark" ? "dark" : "default",
            securityLevel: "loose",
          });
          resolve(window.mermaid);
        };
        script.onerror = reject;
        document.head.appendChild(script);
      });
    }
    return mermaidLoadPromise;
  }

  function applyTheme(theme) {
    state.theme = theme;
    localStorage.setItem("mdkb-theme", theme);
    els.html.setAttribute("data-theme", theme);
    els.hljsTheme.href =
      theme === "dark"
        ? "/static/vendor/hljs/github-dark.min.css"
        : "/static/vendor/hljs/github.min.css";
    els.iconSun.classList.toggle("hidden", theme === "light");
    els.iconMoon.classList.toggle("hidden", theme === "dark");

    if (window.mermaid) {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: theme === "dark" ? "dark" : "default",
        securityLevel: "loose",
      });
    }
    if (state.currentPath) {
      renderMarkdown(els.mdEditor.value);
    }
  }

  function setMode(mode) {
    state.mode = mode;
    els.mainArea.classList.remove("mode-read", "mode-split", "mode-edit");
    els.mainArea.classList.add(`mode-${mode}`);
    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === mode);
    });
    if (mode !== "edit" && state.currentPath) {
      renderMarkdown(els.mdEditor.value);
    }
  }

  function updateSaveStatus(dirty) {
    state.dirty = dirty;
    if (!state.currentPath) {
      els.saveStatus.classList.add("hidden");
      return;
    }
    els.saveStatus.classList.remove("hidden");
    els.saveStatus.classList.toggle("dirty", dirty);
    els.saveStatus.textContent = dirty ? "未保存" : "已保存";
  }

  async function loadVaultState(openFirst = false) {
    const data = await api("/api/state");
    state.root = data.root;
    state.rootName = data.root_name;
    state.tree = data.tree || [];
    state.tags = data.tags || [];

    els.vaultName.textContent = data.root_name || data.root;
    els.docCountBadge.textContent = data.doc_count || 0;

    renderRecentVaults(data.recent_roots || []);
    renderTree();
    renderTagsCloud();

    if (openFirst || !state.currentPath) {
      const firstFile = findFirstFile(state.tree);
      if (firstFile) {
        await openFile(firstFile.path);
      } else {
        showEmptyState();
      }
    }
  }

  function findFirstFile(nodes) {
    for (const node of nodes) {
      if (node.type === "file") return node;
      if (node.type === "folder" && node.children) {
        const found = findFirstFile(node.children);
        if (found) return found;
      }
    }
    return null;
  }

  function showEmptyState() {
    state.currentPath = null;
    els.emptyState.classList.remove("hidden");
    els.docWorkspace.classList.add("hidden");
    els.tocList.innerHTML = "";
    els.backlinksList.innerHTML = "";
    updateSaveStatus(false);
  }

  function renderRecentVaults(recents) {
    els.recentVaultsList.innerHTML = "";
    recents.forEach((p) => {
      const btn = document.createElement("button");
      btn.className = "dropdown-item";
      btn.title = p;
      btn.textContent = p;
      btn.onclick = async () => {
        els.vaultMenu.classList.add("hidden");
        await switchVault(p);
      };
      els.recentVaultsList.appendChild(btn);
    });
  }

  async function switchVault(folderPath = null) {
    const res = await api("/api/open-folder", {
      method: "POST",
      body: JSON.stringify(folderPath ? { path: folderPath } : {}),
    });
    if (res.cancelled || res.error) {
      if (res.error) showToast(res.error, "error");
      return;
    }
    state.currentPath = null;
    await loadVaultState(true);
  }

  function renderTree() {
    const keyword = els.treeFilter.value.trim().toLowerCase();
    els.fileTree.innerHTML = "";

    function buildNodes(nodes, container) {
      for (const node of nodes) {
        if (node.type === "folder") {
          const folderWrap = document.createElement("div");
          const row = document.createElement("div");
          row.className = "tree-folder-row";
          const isCollapsed = !keyword && state.collapsedFolders.has(node.path);
          row.innerHTML = `
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="transform: rotate(${isCollapsed ? "-90deg" : "0deg"}); transition: transform 0.12s;">
              <polyline points="6 9 12 15 18 9"/>
            </svg>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
            </svg>
            <span class="tree-label">${escapeHtml(node.name)}</span>
          `;

          const childrenWrap = document.createElement("div");
          childrenWrap.className = "tree-children";
          if (isCollapsed) childrenWrap.classList.add("hidden");

          buildNodes(node.children || [], childrenWrap);
          if (keyword && childrenWrap.children.length === 0) continue;

          row.onclick = () => {
            if (state.collapsedFolders.has(node.path)) {
              state.collapsedFolders.delete(node.path);
            } else {
              state.collapsedFolders.add(node.path);
            }
            renderTree();
          };
          folderWrap.appendChild(row);
          folderWrap.appendChild(childrenWrap);
          container.appendChild(folderWrap);
        } else if (node.type === "file") {
          if (
            keyword &&
            !node.title.toLowerCase().includes(keyword) &&
            !node.name.toLowerCase().includes(keyword) &&
            !node.path.toLowerCase().includes(keyword)
          ) {
            continue;
          }
          const row = document.createElement("div");
          row.className = `tree-file-row ${state.currentPath === node.path ? "active" : ""}`;
          row.title = node.path;
          row.innerHTML = `
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            <span class="tree-label">${escapeHtml(node.title || node.stem)}</span>
            <span class="tree-actions">
              <button class="tree-action-btn rename" title="重命名">✎</button>
              <button class="tree-action-btn delete" title="删除">✕</button>
            </span>
          `;
          row.onclick = (e) => {
            if (e.target.closest(".tree-action-btn")) return;
            openFile(node.path);
          };
          row.querySelector(".rename").onclick = (e) => {
            e.stopPropagation();
            renameFilePrompt(node.path);
          };
          row.querySelector(".delete").onclick = (e) => {
            e.stopPropagation();
            deleteFileConfirm(node.path);
          };
          container.appendChild(row);
        }
      }
    }

    buildNodes(state.tree, els.fileTree);
  }

  function renderTagsCloud() {
    els.tagsCloud.innerHTML = "";
    state.tags.slice(0, 30).forEach((t) => {
      const btn = document.createElement("button");
      btn.className = "tag-pill";
      btn.innerHTML = `#${escapeHtml(t.name)} <span style="opacity:0.6">${t.count}</span>`;
      btn.onclick = () => openCommandPalette(`#${t.name}`);
      els.tagsCloud.appendChild(btn);
    });
  }

  async function openFile(relPath) {
    if (state.dirty && state.currentPath && state.currentPath !== relPath) {
      await saveCurrentFile();
    }
    const data = await api(`/api/file?path=${encodeURIComponent(relPath)}`);
    if (data.error) {
      showToast(data.error, "error");
      return;
    }
    state.currentPath = data.path;
    state.currentContent = data.content;

    els.emptyState.classList.add("hidden");
    els.docWorkspace.classList.remove("hidden");

    els.editorPath.textContent = data.path;
    els.mdEditor.value = data.content;
    els.docBreadcrumb.textContent = data.path;
    els.docWordCount.textContent = `${data.word_count} 字`;

    els.docTags.innerHTML = "";
    (data.tags || []).forEach((tag) => {
      const pill = document.createElement("button");
      pill.className = "tag-pill";
      pill.textContent = `#${tag}`;
      pill.onclick = () => openCommandPalette(`#${tag}`);
      els.docTags.appendChild(pill);
    });

    renderBacklinks(data.backlinks || []);
    renderTree();
    updateSaveStatus(false);

    if (state.mode !== "edit") {
      await renderMarkdown(data.content);
    }
    document.getElementById("reader-pane").scrollTop = 0;
  }

  function renderBacklinks(backlinks) {
    els.backlinksList.innerHTML = "";
    if (!backlinks.length) {
      els.backlinksList.innerHTML = `<div style="font-size:12px;color:var(--text-muted)">暂无反向链接</div>`;
      return;
    }
    backlinks.forEach((bl) => {
      const div = document.createElement("div");
      div.className = "backlink-item";
      div.textContent = bl.title || bl.path;
      div.title = bl.path;
      div.onclick = () => openFile(bl.path);
      els.backlinksList.appendChild(div);
    });
  }

  function stripFrontmatter(md) {
    return md.replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, "");
  }

  function preprocessWikilinks(md) {
    // Protect fenced code blocks from wikilink replacement
    const blocks = [];
    let safe = md.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, (m) => {
      blocks.push(m);
      return `@@CODEBLOCK_${blocks.length - 1}@@`;
    });

    safe = safe.replace(/\[\[([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (_, target, alias) => {
      const label = (alias || target).trim();
      const cleanTarget = target.split("#")[0].trim();
      return `<a href="#" class="wikilink" data-wikilink="${escapeHtml(cleanTarget)}">${escapeHtml(label)}</a>`;
    });

    return safe.replace(/@@CODEBLOCK_(\d+)@@/g, (_, idx) => blocks[Number(idx)]);
  }

  async function renderMarkdown(rawMd) {
    const bodyMd = preprocessWikilinks(stripFrontmatter(rawMd));
    const renderer = new window.marked.Renderer();

    window.marked.setOptions({
      gfm: true,
      breaks: false,
      renderer,
    });

    els.mdPreview.innerHTML = window.marked.parse(bodyMd);

    // Code highlighting & Mermaid extraction
    const mermaidNodes = [];
    els.mdPreview.querySelectorAll("pre code").forEach((block) => {
      if (block.classList.contains("language-mermaid")) {
        const div = document.createElement("div");
        div.className = "mermaid";
        div.textContent = block.textContent;
        block.parentElement.replaceWith(div);
        mermaidNodes.push(div);
      } else {
        if (window.hljs) {
          window.hljs.highlightElement(block);
        }
        const pre = block.parentElement;
        if (pre && !pre.querySelector(".copy-code-btn")) {
          const btn = document.createElement("button");
          btn.className = "copy-code-btn";
          btn.textContent = "复制";
          btn.onclick = () => {
            navigator.clipboard.writeText(block.textContent);
            btn.textContent = "已复制";
            setTimeout(() => (btn.textContent = "复制"), 1500);
          };
          pre.appendChild(btn);
        }
      }
    });

    // Render Mermaid (lazy-loaded on first diagram)
    if (mermaidNodes.length) {
      try {
        const mermaid = await ensureMermaidLoaded();
        await mermaid.run({ nodes: mermaidNodes });
      } catch (err) {
        console.warn("Mermaid render error:", err);
      }
    }

    // Render KaTeX Math
    if (window.renderMathInElement) {
      window.renderMathInElement(els.mdPreview, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true },
        ],
        throwOnError: false,
      });
    }

    // Build TOC
    buildToc();
  }

  function buildToc() {
    els.tocList.innerHTML = "";
    const headings = els.mdPreview.querySelectorAll("h1, h2, h3, h4");
    if (!headings.length) {
      els.tocList.innerHTML = `<div style="font-size:12px;color:var(--text-muted)">暂无大纲</div>`;
      return;
    }
    headings.forEach((h, idx) => {
      const id = `heading-${idx}`;
      h.id = id;
      const lvl = Number(h.tagName.substring(1));
      const item = document.createElement("div");
      item.className = `toc-item lvl-${lvl}`;
      item.textContent = h.textContent;
      item.title = h.textContent;
      item.onclick = () => h.scrollIntoView({ behavior: "smooth", block: "start" });
      els.tocList.appendChild(item);
    });
  }

  async function saveCurrentFile() {
    if (!state.currentPath) return;
    const content = els.mdEditor.value;
    const res = await api("/api/file", {
      method: "POST",
      body: JSON.stringify({ path: state.currentPath, content }),
    });
    if (res.ok) {
      state.currentContent = content;
      updateSaveStatus(false);
      els.docWordCount.textContent = `${res.word_count} 字`;
      await loadVaultState(false);
    }
  }

  async function createNewNote() {
    const name = await showDialog({
      title: "新建笔记",
      message: "输入新笔记文件名（可含子目录，例如 随笔/想法.md）：",
      hasInput: true,
      placeholder: "例如：随笔/想法.md",
      confirmText: "创建",
    });
    if (!name || !name.trim()) return;
    const res = await api("/api/file/create", {
      method: "POST",
      body: JSON.stringify({ path: name.trim() }),
    });
    if (res.error) {
      showToast(res.error, "error");
      return;
    }
    await loadVaultState(false);
    await openFile(res.path);
    setMode("split");
  }

  async function renameFilePrompt(oldPath) {
    const newPath = await showDialog({
      title: "重命名 / 移动文档",
      hasInput: true,
      defaultValue: oldPath,
      confirmText: "保存",
    });
    if (!newPath || newPath.trim() === oldPath) return;
    const res = await api("/api/file/rename", {
      method: "POST",
      body: JSON.stringify({ old_path: oldPath, new_path: newPath.trim() }),
    });
    if (res.error) {
      showToast(res.error, "error");
      return;
    }
    if (state.currentPath === oldPath) {
      state.currentPath = res.path;
    }
    await loadVaultState(false);
    if (state.currentPath) await openFile(state.currentPath);
  }

  async function deleteFileConfirm(relPath) {
    const ok = await showDialog({
      title: "删除文档",
      message: `确定删除文档 "${relPath}" 吗？此操作不可撤销。`,
      confirmText: "删除",
      danger: true,
    });
    if (!ok) return;
    const res = await api("/api/file/delete", {
      method: "POST",
      body: JSON.stringify({ path: relPath }),
    });
    if (res.error) {
      showToast(res.error, "error");
      return;
    }
    if (state.currentPath === relPath) {
      state.currentPath = null;
    }
    await loadVaultState(true);
  }

  // Command Palette (Ctrl+K)
  let searchTimer = null;
  function openCommandPalette(initialQuery = "") {
    els.cmdModal.classList.remove("hidden");
    els.cmdInput.value = initialQuery;
    els.cmdInput.focus();
    runSearch(initialQuery);
  }

  function closeCommandPalette() {
    els.cmdModal.classList.add("hidden");
  }

  async function runSearch(raw) {
    let q = raw.trim();
    let tag = "";
    if (q.startsWith("#")) {
      const parts = q.split(/\s+/);
      tag = parts[0].substring(1);
      q = parts.slice(1).join(" ");
    }
    const res = await api(
      `/api/search?q=${encodeURIComponent(q)}&tag=${encodeURIComponent(tag)}`
    );
    state.cmdResults = res.results || [];
    state.cmdSelectedIdx = 0;
    renderCmdResults();
  }

  function renderCmdResults() {
    els.cmdResults.innerHTML = "";
    if (!state.cmdResults.length) {
      els.cmdResults.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted)">没有找到匹配的文档</div>`;
      return;
    }
    state.cmdResults.forEach((item, idx) => {
      const div = document.createElement("div");
      div.className = `cmd-item ${idx === state.cmdSelectedIdx ? "selected" : ""}`;
      div.innerHTML = `
        <div class="cmd-item-head">
          <span class="cmd-item-title">${escapeHtml(item.title)}</span>
          <span class="cmd-item-path">${escapeHtml(item.path)}</span>
        </div>
        <div class="cmd-item-snippet">${escapeHtml(item.snippet || "")}</div>
      `;
      div.onclick = () => {
        closeCommandPalette();
        openFile(item.path);
      };
      els.cmdResults.appendChild(div);
    });
  }

  // Knowledge Graph (Force-directed Canvas)
  const graph = {
    nodes: [],
    edges: [],
    animId: null,
    camX: 0,
    camY: 0,
    zoom: 1,
    draggingNode: null,
    panning: false,
    lastMouse: { x: 0, y: 0 },
    hoverNode: null,
    moved: false,
  };

  async function openGraph() {
    els.graphModal.classList.remove("hidden");
    const data = await api("/api/graph");
    const rect = els.graphCanvas.parentElement.getBoundingClientRect();
    els.graphCanvas.width = rect.width * window.devicePixelRatio;
    els.graphCanvas.height = rect.height * window.devicePixelRatio;

    const w = rect.width;
    const h = rect.height;
    graph.camX = w / 2;
    graph.camY = h / 2;
    graph.zoom = 1;

    graph.nodes = (data.nodes || []).map((n, i) => {
      const angle = (i / Math.max(1, data.nodes.length)) * Math.PI * 2;
      const r = Math.min(w, h) * 0.25;
      return {
        ...n,
        x: Math.cos(angle) * r + (Math.random() - 0.5) * 30,
        y: Math.sin(angle) * r + (Math.random() - 0.5) * 30,
        vx: 0,
        vy: 0,
      };
    });
    const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
    graph.edges = (data.edges || [])
      .map((e) => ({
        ...e,
        src: nodeMap.get(e.source),
        dst: nodeMap.get(e.target),
      }))
      .filter((e) => e.src && e.dst);

    els.graphStats.textContent = `${graph.nodes.length} 篇文档 · ${graph.edges.length} 条关联`;
    if (graph.animId) cancelAnimationFrame(graph.animId);
    tickGraph();
  }

  function closeGraph() {
    els.graphModal.classList.add("hidden");
    if (graph.animId) {
      cancelAnimationFrame(graph.animId);
      graph.animId = null;
    }
  }

  function tickGraph() {
    const showTags = els.graphShowTags.checked;
    const nodes = graph.nodes;
    const edges = showTags ? graph.edges : graph.edges.filter((e) => e.kind === "link");

    // Simple force simulation
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      // Center gravity
      a.vx -= a.x * 0.0025;
      a.vy -= a.y * 0.0025;
      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist2 = dx * dx + dy * dy + 0.01;
        if (dist2 < 45000) {
          const force = 900 / dist2;
          const dist = Math.sqrt(dist2);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }
    }

    for (const e of edges) {
      const dx = e.dst.x - e.src.x;
      const dy = e.dst.y - e.src.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetLen = e.kind === "link" ? 110 : 145;
      const k = e.kind === "link" ? 0.018 : 0.006;
      const f = (dist - targetLen) * k;
      const fx = (dx / dist) * f;
      const fy = (dy / dist) * f;
      e.src.vx += fx;
      e.src.vy += fy;
      e.dst.vx -= fx;
      e.dst.vy -= fy;
    }

    for (const n of nodes) {
      if (n === graph.draggingNode) {
        n.vx = 0;
        n.vy = 0;
        continue;
      }
      n.vx *= 0.84;
      n.vy *= 0.84;
      n.x += n.vx;
      n.y += n.vy;
    }

    drawGraph(nodes, edges);
    graph.animId = requestAnimationFrame(tickGraph);
  }

  function drawGraph(nodes, edges) {
    const ctx = els.graphCanvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    const w = els.graphCanvas.width / dpr;
    const h = els.graphCanvas.height / dpr;
    const isDark = state.theme === "dark";

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.translate(graph.camX, graph.camY);
    ctx.scale(graph.zoom, graph.zoom);

    const accent = isDark ? "#3b82f6" : "#2563eb";
    const mutedEdge = isDark ? "rgba(148, 163, 184, 0.25)" : "rgba(100, 116, 139, 0.28)";
    const textColor = isDark ? "#e8ecf3" : "#181a1f";

    // Draw edges
    for (const e of edges) {
      const isHighlight =
        graph.hoverNode && (e.src === graph.hoverNode || e.dst === graph.hoverNode);
      ctx.beginPath();
      ctx.setLineDash(e.kind === "tag" ? [4, 4] : []);
      ctx.strokeStyle = isHighlight
        ? accent
        : e.kind === "link"
        ? isDark
          ? "rgba(96, 165, 250, 0.45)"
          : "rgba(37, 99, 235, 0.4)"
        : mutedEdge;
      ctx.lineWidth = isHighlight ? 2 : 1.2;
      ctx.moveTo(e.src.x, e.src.y);
      ctx.lineTo(e.dst.x, e.dst.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Draw nodes
    for (const n of nodes) {
      const isCurrent = n.id === state.currentPath;
      const isHover = n === graph.hoverNode;
      const radius = Math.min(14, 6 + Math.sqrt(n.degree || 0) * 2.5);

      ctx.beginPath();
      ctx.arc(n.x, n.y, radius + (isHover ? 2 : 0), 0, Math.PI * 2);
      ctx.fillStyle = isCurrent ? accent : isHover ? "#0ea5e9" : isDark ? "#64748b" : "#94a3b8";
      ctx.fill();

      if (isCurrent || isHover) {
        ctx.strokeStyle = isDark ? "#fff" : "#181a1f";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      ctx.font = `${isHover || isCurrent ? "600" : "400"} 12px -apple-system, sans-serif`;
      ctx.fillStyle = textColor;
      ctx.textAlign = "center";
      ctx.fillText(n.title, n.x, n.y + radius + 14);
    }

    ctx.restore();
  }

  function screenToWorld(clientX, clientY) {
    const rect = els.graphCanvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - graph.camX) / graph.zoom,
      y: (clientY - rect.top - graph.camY) / graph.zoom,
    };
  }

  function findNodeAt(wx, wy) {
    for (let i = graph.nodes.length - 1; i >= 0; i--) {
      const n = graph.nodes[i];
      const r = Math.min(14, 6 + Math.sqrt(n.degree || 0) * 2.5) + 4;
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= r * r) return n;
    }
    return null;
  }

  // Event Bindings
  els.btnTheme.onclick = () => applyTheme(state.theme === "dark" ? "light" : "dark");
  els.btnToggleSidebar.onclick = () => els.sidebar.classList.toggle("collapsed");
  els.btnToggleToc.onclick = () => els.rightPanel.classList.toggle("collapsed");

  els.btnVaultMenu.onclick = (e) => {
    e.stopPropagation();
    els.vaultMenu.classList.toggle("hidden");
  };
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".vault-dropdown-wrap")) {
      els.vaultMenu.classList.add("hidden");
    }
  });

  els.btnOpenFolder.onclick = () => {
    els.vaultMenu.classList.add("hidden");
    switchVault(null);
  };
  els.btnNewNote.onclick = createNewNote;
  els.treeFilter.oninput = renderTree;

  document.querySelectorAll(".seg-btn").forEach((btn) => {
    btn.onclick = () => setMode(btn.dataset.mode);
  });

  let previewTimer = null;
  els.mdEditor.addEventListener("input", () => {
    updateSaveStatus(true);
    if (state.mode === "split") {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => renderMarkdown(els.mdEditor.value), 160);
    }
  });

  els.mdEditor.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = els.mdEditor.selectionStart;
      const end = els.mdEditor.selectionEnd;
      els.mdEditor.value =
        els.mdEditor.value.substring(0, start) + "  " + els.mdEditor.value.substring(end);
      els.mdEditor.selectionStart = els.mdEditor.selectionEnd = start + 2;
      updateSaveStatus(true);
    }
  });

  els.btnSave.onclick = saveCurrentFile;

  // Handle internal wikilink & relative .md link clicks
  els.mdPreview.addEventListener("click", async (e) => {
    const wiki = e.target.closest("a.wikilink");
    if (wiki) {
      e.preventDefault();
      const target = wiki.dataset.wikilink;
      const res = await api(
        `/api/resolve-link?source=${encodeURIComponent(state.currentPath || "")}&target=${encodeURIComponent(target)}`
      );
      if (res.resolved) {
        openFile(res.resolved);
      } else if (
        await showDialog({
          title: "创建关联文档",
          message: `文档 "${target}" 尚不存在，是否立即创建？`,
          confirmText: "创建",
        })
      ) {
        const created = await api("/api/file/create", {
          method: "POST",
          body: JSON.stringify({ path: `${target}.md` }),
        });
        if (created.ok) {
          await loadVaultState(false);
          await openFile(created.path);
          setMode("split");
        }
      }
      return;
    }

    const link = e.target.closest("a");
    if (link && link.getAttribute("href")) {
      const href = link.getAttribute("href");
      if (href.endsWith(".md") && !href.startsWith("http")) {
        e.preventDefault();
        const res = await api(
          `/api/resolve-link?source=${encodeURIComponent(state.currentPath || "")}&target=${encodeURIComponent(href)}`
        );
        if (res.resolved) openFile(res.resolved);
      }
    }
  });

  // Command Palette events
  els.btnCmdPalette.onclick = () => openCommandPalette("");
  els.cmdModal.onclick = (e) => {
    if (e.target === els.cmdModal) closeCommandPalette();
  };
  els.cmdInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(els.cmdInput.value), 120);
  });
  els.cmdInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (state.cmdResults.length) {
        state.cmdSelectedIdx = (state.cmdSelectedIdx + 1) % state.cmdResults.length;
        renderCmdResults();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (state.cmdResults.length) {
        state.cmdSelectedIdx =
          (state.cmdSelectedIdx - 1 + state.cmdResults.length) % state.cmdResults.length;
        renderCmdResults();
      }
    } else if (e.key === "Enter") {
      const picked = state.cmdResults[state.cmdSelectedIdx];
      if (picked) {
        closeCommandPalette();
        openFile(picked.path);
      }
    } else if (e.key === "Escape") {
      closeCommandPalette();
    }
  });

  // Graph events
  els.btnGraph.onclick = openGraph;
  els.btnCloseGraph.onclick = closeGraph;
  els.graphModal.onclick = (e) => {
    if (e.target === els.graphModal) closeGraph();
  };
  els.btnGraphReset.onclick = openGraph;

  els.graphCanvas.addEventListener("mousedown", (e) => {
    const world = screenToWorld(e.clientX, e.clientY);
    const hit = findNodeAt(world.x, world.y);
    graph.moved = false;
    graph.lastMouse = { x: e.clientX, y: e.clientY };
    if (hit) {
      graph.draggingNode = hit;
    } else {
      graph.panning = true;
    }
  });

  window.addEventListener("mousemove", (e) => {
    if (els.graphModal.classList.contains("hidden")) return;
    if (graph.draggingNode) {
      graph.moved = true;
      const world = screenToWorld(e.clientX, e.clientY);
      graph.draggingNode.x = world.x;
      graph.draggingNode.y = world.y;
    } else if (graph.panning) {
      graph.moved = true;
      graph.camX += e.clientX - graph.lastMouse.x;
      graph.camY += e.clientY - graph.lastMouse.y;
      graph.lastMouse = { x: e.clientX, y: e.clientY };
    } else {
      const world = screenToWorld(e.clientX, e.clientY);
      const hit = findNodeAt(world.x, world.y);
      graph.hoverNode = hit;
      if (hit) {
        const rect = els.graphCanvas.getBoundingClientRect();
        els.graphTooltip.classList.remove("hidden");
        els.graphTooltip.style.left = `${e.clientX - rect.left + 12}px`;
        els.graphTooltip.style.top = `${e.clientY - rect.top + 12}px`;
        els.graphTooltip.textContent = `${hit.title} (${hit.id})`;
      } else {
        els.graphTooltip.classList.add("hidden");
      }
    }
  });

  window.addEventListener("mouseup", () => {
    if (graph.draggingNode && !graph.moved) {
      const targetId = graph.draggingNode.id;
      closeGraph();
      openFile(targetId);
    }
    graph.draggingNode = null;
    graph.panning = false;
  });

  els.graphCanvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      const rect = els.graphCanvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      graph.camX = mx - (mx - graph.camX) * factor;
      graph.camY = my - (my - graph.camY) * factor;
      graph.zoom = Math.max(0.25, Math.min(3.5, graph.zoom * factor));
    },
    { passive: false }
  );

  // Global keyboard shortcuts
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openCommandPalette("");
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveCurrentFile();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
      e.preventDefault();
      setMode(state.mode === "read" ? "split" : "read");
    } else if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
      e.preventDefault();
      els.sidebar.classList.toggle("collapsed");
    } else if (e.key === "Escape") {
      closeCommandPalette();
      closeGraph();
    }
  });

  // Init
  applyTheme(state.theme);
  loadVaultState(true);
})();
