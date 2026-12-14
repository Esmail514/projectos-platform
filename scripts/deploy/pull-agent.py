#!/usr/bin/env python3
"""Deploy verified builds of main using outbound GitHub access only."""
import fcntl
import json
import logging
import os
from pathlib import Path
import re
import signal
import subprocess
import tarfile
import tempfile
import threading

REPO = "Esmail514/projectos-platform"
BASE = Path.home() / ".local/share/projectos/production"
STOP = threading.Event()


def api(path):
    result = subprocess.run(["gh", "api", "repos/" + REPO + "/" + path], check=True,
                            capture_output=True, text=True, timeout=30)
    return json.loads(result.stdout)


def candidate(head, runs, jobs_for):
    if not re.fullmatch(r"[a-f0-9]{40}", head):
        raise ValueError("Invalid revision")
    for run in runs:
        if (run.get("head_sha") != head or run.get("head_branch") != "main"
                or run.get("event") not in ("push", "workflow_dispatch")
                or run.get("head_repository", {}).get("full_name") != REPO
                or (run.get("event") == "workflow_dispatch" and run.get("display_title") != "ProjectOS production")):
            continue
        jobs = jobs_for(run["id"])
        verified = any(job.get("name") == "verify" and job.get("conclusion") == "success" for job in jobs)
        if verified:
            return run
    return None


def tick():
    head = api("git/ref/heads/main")["object"]["sha"]
    current = BASE / "current"
    if current.is_symlink() and current.resolve().name == head:
        return
    runs = api("actions/workflows/verify.yml/runs?branch=main&per_page=5")["workflow_runs"]
    run = candidate(head, runs, lambda run_id: api(f"actions/runs/{run_id}/jobs?filter=all")["jobs"])
    if run is None:
        return
    key = str(run["id"]) + ":" + str(run.get("run_attempt", 1))
    failed = BASE / "failed-run"
    if failed.exists() and failed.read_text().strip() == key:
        return
    artifacts = api(f"actions/runs/{run['id']}/artifacts")["artifacts"]
    if not any(item["name"] == "projectos-release" and not item["expired"] for item in artifacts):
        return
    logging.info("Deploying verified release %s from run %s", head, run["id"])
    with tempfile.TemporaryDirectory(prefix="projectos-pull-") as temp:
        subprocess.run(["gh", "run", "download", str(run["id"]), "--repo", REPO,
                        "--name", "projectos-release", "--dir", temp], check=True, timeout=120)
        archive = Path(temp) / "projectos-release.tar.gz"
        with tarfile.open(archive, "r:gz") as bundle:
            member = next(m for m in bundle.getmembers() if m.name.lstrip("./") == "scripts/deploy/release.sh")
            script = Path(temp) / "release.sh"
            script.write_bytes(bundle.extractfile(member).read())
        result = subprocess.run(["bash", str(script), "production", head, str(archive)], timeout=900)
        if result.returncode:
            failed.write_text(key)
            raise RuntimeError("Deployment failed and was rolled back. Rerun the workflow after fixing the cause.")
        failed.unlink(missing_ok=True)
        logging.info("Production is running %s", head)


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    BASE.mkdir(parents=True, exist_ok=True, mode=0o700)
    os.umask(0o077)
    with (BASE / "agent.lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        for sig in (signal.SIGTERM, signal.SIGINT):
            signal.signal(sig, lambda *_: STOP.set())
        while not STOP.is_set():
            try:
                tick()
            except Exception as error:
                logging.error("Deployment cycle failed (%s)", type(error).__name__)
            STOP.wait(20)


if __name__ == "__main__":
    main()
