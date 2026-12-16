#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
environment=${1:?Environment required}
release=${2:?Commit required}
archive=${3:?Archive required}
[[ "$environment" =~ ^(production|staging)$ && "$release" =~ ^[a-f0-9]{40}$ ]] || exit 2
base="$HOME/.local/share/projectos/$environment"
shared="$base/shared"
[[ -f "$shared/.env" ]] || { echo 'Provision shared/.env before deploying' >&2; exit 1; }
database_url=$(python3 - "$shared/.env" <<'PY'
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
url = ""
for raw in Path(sys.argv[1]).read_text().splitlines():
    line = raw.strip()
    if not line or line.startswith("#") or "=" not in line:
        continue
    key, value = line.split("=", 1)
    if key.strip() != "DATABASE_URL":
        continue
    value = value.strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        value = value[1:-1]
    url = value
    break
if not url.startswith(("postgresql://", "postgres://")):
    sys.exit(1)
parts = urlsplit(url)
query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if k != "schema"]
print(urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment)))
PY
) || { echo 'DATABASE_URL must be a PostgreSQL URL in shared/.env' >&2; exit 1; }
command -v pg_dump >/dev/null || { echo 'pg_dump is required for PostgreSQL releases' >&2; exit 1; }
command -v pg_restore >/dev/null || { echo 'pg_restore is required for PostgreSQL releases' >&2; exit 1; }
mkdir -p "$base/releases" "$shared/snapshots" "$HOME/.config/systemd/user"
exec 9>"$base/deploy.lock"
flock -w 600 9
app="projectos-$environment"
worker="$app-worker"
next="$base/releases/$release"
previous=$(readlink -f "$base/current" || true)
[[ "$previous" == "$base/current" ]] && previous=''
if [[ "$previous" == "$next" ]]; then
  echo "Release $release is already current"
  curl --fail --silent --max-time 10 "http://127.0.0.1:$(cat "$shared/port")/api/health"
  exit
fi
[[ ! -e "$next" ]] || rm -rf "$next"
mkdir "$next"
tar -xzf "$archive" -C "$next"
ln -s "$shared/.env" "$next/.env"
printf '%s\n' "$release" > "$next/RELEASE"
printf 'PROJECTOS_RELEASE=%s\n' "$release" > "$next/.release.env"
cd "$next"
npm ci --include=dev --no-audit --no-fund
npm run prisma:generate
node_bin=$(command -v node)
port=$(cat "$shared/port")
[[ "$port" =~ ^[0-9]+$ ]] || exit 2
for component in web worker; do
  unit="$app"
  command="$node_bin --env-file=$shared/.env $base/current/node_modules/next/dist/bin/next start --hostname 0.0.0.0 --port $port"
  if [[ "$component" == worker ]]; then
    unit="$worker"
    command="$node_bin --env-file=$shared/.env --import tsx $base/current/scripts/worker.ts"
  fi
  cat > "$HOME/.config/systemd/user/$unit.service" <<UNIT
[Unit]
Description=ProjectOS $environment $component
After=network-online.target
[Service]
Type=simple
WorkingDirectory=$base/current
Environment=NODE_ENV=production
EnvironmentFile=$base/current/.release.env
Environment=PATH=$(dirname "$node_bin"):/usr/local/bin:/usr/bin:/bin
ExecStart=$command
Restart=on-failure
RestartSec=5
TimeoutStopSec=45
KillSignal=SIGTERM
UMask=0077
NoNewPrivileges=true
[Install]
WantedBy=default.target
UNIT
 done
systemctl --user daemon-reload
rollback() {
  trap - ERR
  systemctl --user stop "$worker.service" "$app.service" 2>/dev/null || true
  if [[ "$snapshot_ready" == true ]]; then
  pg_restore --clean --if-exists --no-owner --no-acl --single-transaction --exit-on-error --dbname "$database_url" "$snapshot/database.dump" || echo 'Database restore failed; inspect the dump manually.' >&2
  if [[ -f "$next/scripts/adopt-project-schemas.ts" ]]; then
    "$node_bin" --env-file="$shared/.env" --import tsx "$next/scripts/adopt-project-schemas.ts" || echo 'Project schema ownership adoption failed; run scripts/adopt-project-schemas.ts manually.' >&2
  fi
  python3 - "$shared" "$snapshot" <<'PY'
import sys,shutil,pathlib
shared,snapshot=map(pathlib.Path,sys.argv[1:])
for name in ['backups','.env']:
 p=shared/name
 if p.is_dir():shutil.rmtree(p)
 elif p.exists():p.unlink()
 saved=snapshot/name
 if saved.is_dir():shutil.copytree(saved,p)
 elif saved.exists():shutil.copy2(saved,p)
PY
  fi
  if [[ -n "$previous" ]]; then
    ln -sfn "$previous" "$base/current.next"
    mv -Tf "$base/current.next" "$base/current"
    systemctl --user restart "$app.service" "$worker.service" || true
  fi
  rm -rf "$next"
  echo 'Deployment failed. Previous data and release restored.' >&2
  exit 1
}
snapshot_ready=false
trap rollback ERR
systemctl --user stop "$worker.service" "$app.service" 2>/dev/null || true
snapshot="$shared/snapshots/$release-$(date +%Y%m%d%H%M%S)-$$"
mkdir "$snapshot"
python3 - "$shared" "$snapshot" <<'PY'
import sys,pathlib,shutil
shared,snapshot=map(pathlib.Path,sys.argv[1:])
for name in ['backups','.env']:
 p=shared/name
 if not p.exists(): continue
 if p.is_dir(): shutil.copytree(p,snapshot/name)
 else: shutil.copy2(p,snapshot/name)
PY
pg_dump --format=custom --no-owner --no-acl --file="$snapshot/database.dump" "$database_url"
snapshot_ready=true
npm run upgrade
if rg_admin=$(python3 - "$shared/.env" <<'PYENV'
import sys,re
print('yes' if re.search(r'^PROJECTOS_ADMIN_EMAIL=',open(sys.argv[1]).read(),re.M) else 'no')
PYENV
); [[ "$rg_admin" == yes ]]; then
  "$node_bin" --env-file="$shared/.env" seed-users.js
  python3 - "$shared/.env" <<'PYENV'
import pathlib,re,sys
p=pathlib.Path(sys.argv[1]);p.write_text(re.sub(r'^PROJECTOS_ADMIN_(EMAIL|PASSWORD|NAME)=.*\n?', '',p.read_text(),flags=re.M))
PYENV
fi
ln -sfn "$next" "$base/current.next"
mv -Tf "$base/current.next" "$base/current"
systemctl --user enable "$app.service" "$worker.service" >/dev/null
systemctl --user restart "$app.service"
healthy=false
for attempt in {1..30}; do
  if curl --fail --silent --max-time 3 "http://127.0.0.1:$port/api/health" | RELEASE="$release" python3 -c 'import json,sys,os; d=json.load(sys.stdin); assert d["status"]=="ok" and d["release"]==os.environ["RELEASE"]' 2>/dev/null; then
    healthy=true
    break
  fi
  sleep 2
done
[[ "$healthy" == true ]]
systemctl --user restart "$worker.service"
systemctl --user is-active --quiet "$worker.service"
trap - ERR
rm -f "$archive"
echo "Deployed $environment $release"
