#!/usr/bin/env bash
# Puts the current commit online: sends it to the server, builds the image there, pushes it to the registry
# of the cluster (localhost:5000) and applies deploy/k8s.yaml. Uncommitted changes stay here.
# Usage: deploy/deploy.sh           HOST=another-server deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

HOST="${HOST:-nipoji}"
COMMIT="$(git rev-parse --short HEAD)"
TAG="$(node -p 'require("./package.json").version')-$COMMIT"

[ -z "$(git status --porcelain)" ] || echo "Uncommitted changes are left out: only $COMMIT goes online." >&2

git archive --format=tar.gz HEAD | ssh "$HOST" 'rm -rf ~/tutti-build && mkdir ~/tutti-build && tar xzf - -C ~/tutti-build'

ssh "$HOST" "set -e; export KUBECONFIG=~/.kube/config; cd ~/tutti-build
  docker build -q -f deploy/Dockerfile --build-arg COMMIT=$COMMIT -t localhost:5000/tutti:$TAG .
  docker push -q localhost:5000/tutti:$TAG
  sed 's/IMAGE_TAG/$TAG/' deploy/k8s.yaml | kubectl apply -f -
  kubectl -n tutti rollout status deploy/tutti --timeout=180s"

echo "Online: https://tutti.fabienjegu.fr/ ($TAG)"
