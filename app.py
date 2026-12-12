"""
Local Markdown Knowledge Base - Desktop Entry Point (PyWebView + Flask)
"""
from __future__ import annotations

import socket
import threading
import time
import urllib.request

import webview

from backend import VaultManager, create_app


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def wait_for_server(port: int, timeout: float = 5.0) -> None:
    deadline = time.time() + timeout
    url = f"http://127.0.0.1:{port}/api/state"
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=0.5) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.05)


def main() -> None:
    vault = VaultManager()
    app = create_app(vault)
    port = find_free_port()

    server_thread = threading.Thread(
        target=lambda: app.run(
            host="127.0.0.1",
            port=port,
            debug=False,
            use_reloader=False,
            threaded=True,
        ),
        daemon=True,
    )
    server_thread.start()
    wait_for_server(port)

    window = webview.create_window(
        title="LocalKB · 本地 Markdown 知识库",
        url=f"http://127.0.0.1:{port}",
        width=1340,
        height=860,
        min_size=(960, 640),
        text_select=True,
    )
    vault.window = window
    webview.start(debug=False)


if __name__ == "__main__":
    main()
