"""Exercise Caddy against a loopback fixture or the existing public MES read endpoints."""
import argparse
import hashlib
import http.client
import json
import os
import re
import socket
import ssl
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
DOMAIN = "h5.yinjia.soooner.cn"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("caddy", type=Path)
mode = parser.add_mutually_exclusive_group(required=True)
mode.add_argument("--dist", type=Path)
mode.add_argument("--live", action="store_true")
args = parser.parse_args()
EXE = args.caddy.resolve()
if args.dist:
    DIST = args.dist.resolve()
    PAGE = (DIST / "index.html").read_bytes()
    ENTRY = re.search(rb'assets/index-[\w-]+\.js', PAGE)[0].decode()
assert hashlib.sha256(EXE.read_bytes()).hexdigest() == "2622e239c79df700b0eb92cbd950d1edee365e155a7859f358f0e55f002df591"


class MesFixture(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            body = PAGE
        elif self.path == "/" + ENTRY:
            body = (DIST / ENTRY).read_bytes()
        elif self.path == "/api/base/factory/list":
            body = b'{"code":200,"data":[{"code":"YJ"}]}'
        elif self.path == "/echo?item=1%2F2":
            body = json.dumps(dict(self.headers)).encode()
        else:
            self.send_error(403)
            return
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def run(root, upstream):
    os.environ["APPDATA"] = str(root)
    for file in ("Caddyfile", "Caddyfile.public", "mes.caddy"):
        text = (HERE / file).read_text(encoding="utf-8")
        if file == "mes.caddy":
            assert text.count("reverse_proxy 127.0.0.1:8090") == 1
        text = text.replace("C:/Program Files/YinjiaMesH5", root.as_posix())
        (root / file).write_text(text.replace("127.0.0.1:8090", upstream), encoding="utf-8")
    for file in ("Caddyfile", "Caddyfile.public"):
        config = json.loads(subprocess.check_output(
            [EXE, "adapt", "--adapter", "caddyfile", "--config", root / file]))
        assert config["admin"]["disabled"]
        server, = config["apps"]["http"]["servers"].values()
        assert server["routes"][0]["match"] == [{"host": [DOMAIN]}]
        if file == "Caddyfile.public":
            assert server["listen"] == [":443"] and "automatic_https" not in server
            assert "tls" not in config["apps"] and "pki" not in config["apps"]
        else:
            assert server["listen"] == ["127.0.0.1:18443"]
            assert server["automatic_https"]["disable_redirects"]
            assert config["apps"]["pki"]["certificate_authorities"]["local"]["install_trust"] is False
            assert config["apps"]["tls"]["automation"]["policies"][0]["issuers"] == [{"module": "internal"}]
    subprocess.run([EXE, "validate", "--config", root / "Caddyfile"], check=True)
    process = subprocess.Popen([EXE, "run", "--config", root / "Caddyfile"], cwd=root)
    try:
        state = root / "state/preview"
        for _ in range(100):
            if process.poll() is not None:
                raise RuntimeError("Caddy stopped")
            if list(state.glob(f"certificates/local/{DOMAIN}/*.crt")):
                break
            time.sleep(0.1)
        subprocess.run(["node.exe", HERE / "test-proxy.mjs", root], check=True)
        if args.live:
            print("PASS local preview to live MES; production settings unchanged")
            return
        context = ssl.create_default_context(cafile=state / "pki/authorities/local/root.crt")
        conn = http.client.HTTPSConnection(DOMAIN, 18443, context=context, timeout=5)
        with socket.create_connection(("127.0.0.1", 18443), timeout=5) as raw:
            conn.sock = context.wrap_socket(raw, server_hostname=DOMAIN)
            conn.request("GET", "/echo?item=1%2F2", headers={
                "Forwarded": "proto=http", "X-Forwarded-For": "10.0.0.1",
                "X-Forwarded-Proto": "http", "X-Forwarded-Port": "9000"})
            response = conn.getresponse().read()
            conn.close()
        headers = {k.lower(): v for k, v in json.loads(response).items()}
        assert headers["x-forwarded-for"] == headers["x-real-ip"] == "127.0.0.1"
        assert headers["x-forwarded-proto"] == "https"
        assert "forwarded" not in headers and "x-forwarded-port" not in headers
        print("PASS preview TLS, routing, assets, API, client IP and public config (offline)")
    finally:
        process.terminate()
        process.wait(timeout=10)


scratch = HERE.parents[1] / "_scratch"
scratch.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(prefix="mes-h5-", dir=scratch) as tmp:
    if args.live:
        run(Path(tmp), "36.140.66.163:8090")
    else:
        with ThreadingHTTPServer(("127.0.0.1", 0), MesFixture) as fixture:
            threading.Thread(target=fixture.serve_forever, daemon=True).start()
            try:
                run(Path(tmp), f"127.0.0.1:{fixture.server_port}")
            finally:
                fixture.shutdown()
