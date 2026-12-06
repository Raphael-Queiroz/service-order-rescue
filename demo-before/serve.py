from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=Path(__file__).resolve().parent)
    with ThreadingHTTPServer(("127.0.0.1", 3001), handler) as server:
        print("Ipe Repair Workshop browser-only demo: http://localhost:3001", flush=True)
        server.serve_forever()
