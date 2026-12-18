#!/usr/bin/env bash
# Uploads the web's .glb models to an S3-compatible bucket.
#
# Each model is compressed with brotli and uploaded under a key that includes
# a hash of its contents: `<name>.<first 12 hex digits of its SHA-256>.glb`.
#
# A JSON manifest mapping each model's path within the models directory to its
# path in the bucket is also written.
#
# Usage:
#   upload-models.sh <models dir> <manifest>
#     Uploads every new model to the bucket. Fails without uploading if the
#     manifest does not match the models. Models are never overwritten or
#     deleted.
#   upload-models.sh --refresh-manifest <models dir> <manifest>
#     Rewrites the manifest to match the models.
#   upload-models.sh --check-manifest <models dir> <manifest>
#     Fails if the manifest does not match the models.
#
# Uploading reads MODELS_BUCKET, S3_ENDPOINT_URL and the AWS credentials from
# the environment. MODELS_PREFIX is the key prefix within the bucket and
# defaults to "models".
set -euo pipefail

usage() {
  echo "usage: upload-models.sh [--refresh-manifest | --check-manifest] <models dir> <manifest>" >&2
  exit 2
}

mode=upload
case "${1:-}" in
  --refresh-manifest) mode=refresh; shift ;;
  --check-manifest) mode=check; shift ;;
esac
[[ $# -eq 2 ]] || usage
MODELS_DIR="$1"
MANIFEST="$2"

manifest() {
  local name hash
  find "$MODELS_DIR" -type f -name '*.glb' -printf '%P\n' |
    while read -r name; do
      hash="$(sha256sum "$MODELS_DIR/$name" | cut -c1-12)"
      printf '%s\t%s\n' "$name" "${name%.glb}.$hash.glb"
    done | jq -RnS '[inputs | split("\t") | {key: .[0], value: .[1]}] | from_entries'
}

if [[ "$mode" == refresh ]]; then
  manifest > "$MANIFEST"
  echo "Wrote $(jq length "$MANIFEST") models to $MANIFEST."
  exit 0
fi

if [[ "$(manifest | jq -cS .)" != "$(jq -cS . "$MANIFEST")" ]]; then
  echo "ERROR: $MANIFEST does not match the models in $MODELS_DIR." >&2
  echo "       Run: $0 --refresh-manifest $MODELS_DIR $MANIFEST" >&2
  exit 1
fi

if [[ "$mode" == check ]]; then
  exit 0
fi

: "${MODELS_BUCKET:?MODELS_BUCKET must be set}"
: "${S3_ENDPOINT_URL:?S3_ENDPOINT_URL must be set}"
PREFIX="${MODELS_PREFIX:-models}"
PREFIX="${PREFIX%/}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

aws s3api list-objects-v2 --endpoint-url "$S3_ENDPOINT_URL" \
  --bucket "$MODELS_BUCKET" --prefix "$PREFIX/" \
  --query 'Contents[].Key' --output json | jq -r '.[]?' > "$tmp/remote"

jq -r 'to_entries[] | "\(.key)\t\(.value)"' "$MANIFEST" |
  while IFS=$'\t' read -r name key; do
    grep -qxF "$PREFIX/$key" "$tmp/remote" || printf '%s\t%s\n' "$name" "$key"
  done > "$tmp/pending"

echo "$(wc -l < "$tmp/pending") of $(jq length "$MANIFEST") models to upload."

upload() {
  mkdir -p "$(dirname "$tmp/$2")"
  brotli -q 11 -o "$tmp/$2" "$MODELS_DIR/$1"
  aws s3 cp --only-show-errors --endpoint-url "$S3_ENDPOINT_URL" \
    --acl public-read \
    --content-type model/gltf-binary \
    --content-encoding br \
    --cache-control 'public, max-age=31536000, immutable' \
    "$tmp/$2" "s3://$MODELS_BUCKET/$PREFIX/$2"
}
export -f upload
export tmp MODELS_DIR MODELS_BUCKET S3_ENDPOINT_URL PREFIX

xargs -r -P "$(nproc)" -L 1 \
  bash -euo pipefail -c 'upload "$@"' _ < "$tmp/pending"
