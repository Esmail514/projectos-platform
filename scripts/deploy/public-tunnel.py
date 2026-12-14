#!/usr/bin/env python3
"""Maintain a public preview URL when inbound traffic is unavailable."""
import os
from pathlib import Path
import re
import signal
import subprocess
import sys

shared = Path.home() / ".local/share/projectos/production/shared"
child = subprocess.Popen(["/usr/local/bin/cloudflared", "tunnel", "--no-autoupdate", "--protocol", "http2",
                          "--url", "http://127.0.0.1:3000"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
signal.signal(signal.SIGTERM, lambda *_: child.terminate())
for line in child.stdout:
    print(line.rstrip(), flush=True)
    match = re.search(r"https://[a-z0-9-]+\.trycloudflare\.com", line)
    if match:
        url = match.group(0)
        os.umask(0o077)
        (shared / "public-url").write_text(url + "\n")
        env = shared / ".env"
        text = re.sub(r'^PROJECTOS_(PUBLIC_URL|COOKIE_SECURE)=.*\n?', '', env.read_text(), flags=re.M)
        env.write_text(text + '\nPROJECTOS_COOKIE_SECURE=true\nPROJECTOS_PUBLIC_URL="' + url + '"\n')
        subprocess.run(["gh", "variable", "set", "DEPLOY_URL", "--repo", "Esmail514/projectos-platform",
                        "--env", "production", "--body", url], check=True, timeout=30)
        print("Production URL registered in GitHub environment", flush=True)
sys.exit(child.wait())
