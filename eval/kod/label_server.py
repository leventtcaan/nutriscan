"""Serve the labelling pages and the listed photos, and nothing else, to this computer or to phones on the same Wi-Fi."""
import http.server
import socket
import urllib.parse

from .labels import ROOT, load_photos

PAGES = ("index.html", "uzlasma.html", "fotolar.js")


def allowed_paths(photos):
    return {f"/eval/etiketleme/{page}" for page in PAGES} | {"/" + p["dosya"] for p in photos}


def serve(port, lan):
    allowed = allowed_paths(load_photos())

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=ROOT, **kwargs)

        def send_head(self):
            if urllib.parse.unquote(self.path.partition("?")[0]) not in allowed:
                self.send_error(404)
                return None
            return super().send_head()

    with http.server.ThreadingHTTPServer(("0.0.0.0" if lan else "127.0.0.1", port), Handler) as server:
        host = socket.gethostname() if lan else "localhost"
        print(f"http://{host}:{port}/eval/etiketleme/index.html  (kapatmak için Ctrl+C)", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
