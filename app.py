"""
Local Markdown Knowledge Base - Desktop Entry Point (PyWebView + Flask)
"""
from __future__ import annotations

import threading
from pathlib import Path

import webview
from werkzeug.serving import make_server

from backend import VaultManager, create_app


def main() -> None:
    vault = VaultManager()
    app = create_app(vault)

    # Bind immediately on an ephemeral localhost port (zero polling delay)
    server = make_server("127.0.0.1", 0, app, threaded=True)
    port = server.server_port

    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    window = webview.create_window(
        title="LocalKB · 本地 Markdown 知识库",
        url=f"http://127.0.0.1:{port}",
        width=1340,
        height=860,
        min_size=(960, 640),
        text_select=True,
    )
    vault.window = window

    storage_dir = Path.home() / ".md-kb" / "webview-cache"
    storage_dir.mkdir(parents=True, exist_ok=True)
    webview.start(debug=False, storage_path=str(storage_dir))


if __name__ == "__main__":
    main()
