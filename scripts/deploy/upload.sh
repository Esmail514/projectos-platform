#!/usr/bin/env bash
set -Eeuo pipefail
: "${DEPLOY_HOST:?}" "${DEPLOY_USER:?}" "${DEPLOY_PORT:?}" "${DEPLOY_KNOWN_HOSTS:?}"
environment=${1:?}
release=${2:?}
archive=${3:?}
[[ "$environment" =~ ^(production|staging)$ && "$release" =~ ^[a-f0-9]{40}$ && "$DEPLOY_PORT" =~ ^[0-9]+$ ]] || exit 2
[[ "$DEPLOY_HOST" =~ ^[a-zA-Z0-9.-]+$ && "$DEPLOY_USER" =~ ^[a-zA-Z0-9_-]+$ ]] || exit 2
mkdir -p "$HOME/.ssh"
chmod 700 "$HOME/.ssh"
known=$(mktemp)
identity=$(mktemp)
cleanup(){ rm -f "$known" "$identity"; }
trap cleanup EXIT
chmod 600 "$known" "$identity"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$known"
options=(-o BatchMode=yes -o ConnectTimeout=20 -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$known")
if [[ -n "${DEPLOY_SSH_KEY:-}" ]]; then
  printf '%s\n' "$DEPLOY_SSH_KEY" > "$identity"
  options+=(-o IdentitiesOnly=yes -i "$identity")
fi
remote="projectos-$environment-$release.tar.gz"
scp -q -P "$DEPLOY_PORT" "${options[@]}" "$archive" "$DEPLOY_USER@$DEPLOY_HOST:$remote"
# Script and arguments share SSH stdin only for the remote shell script.
ssh -p "$DEPLOY_PORT" "${options[@]}" "$DEPLOY_USER@$DEPLOY_HOST" "bash -s -- '$environment' '$release' \"\$HOME/$remote\"" < scripts/deploy/release.sh
