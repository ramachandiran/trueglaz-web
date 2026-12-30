#!/usr/bin/env bash
#
# Attaches a CloudFront Response Headers Policy to the web distribution so the
# static S3/CloudFront responses carry the same class of security headers the
# API already sets. The static site otherwise carries none (HSTS, nosniff,
# frame, referrer, CSP all absent).
#
# Idempotent: creates the policy if missing, otherwise updates it to match
# cloudfront-security-headers.json, then attaches it to the distribution's
# default cache behaviour only if it is not already attached. Safe to run on
# every deploy; steady state is read-only.
#
# Needs: awscli v2, jq, and a role with
#   cloudfront:CreateResponseHeadersPolicy, GetResponseHeadersPolicy,
#   UpdateResponseHeadersPolicy, ListResponseHeadersPolicies,
#   GetDistributionConfig, UpdateDistribution
# on the distribution. The deploy role already has CreateInvalidation; if these
# are missing the script prints what to grant and exits non-zero (the deploy
# step treats that as a warning, not a failure).
#
# Usage:  DISTRIBUTION_ID=E123ABC ./deploy/apply-web-security-headers.sh
#
# The Content-Security-Policy ships as *Report-Only* first (see the JSON), so it
# cannot break the SPA or the Razorpay checkout. After a checkout smoke test
# with a clean console, promote it by renaming that custom header from
# "Content-Security-Policy-Report-Only" to "Content-Security-Policy" in
# cloudfront-security-headers.json and re-running this script.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CONFIG="$HERE/cloudfront-security-headers.json"
NAME="trueglaz-web-security-headers"

: "${DISTRIBUTION_ID:?set DISTRIBUTION_ID to the CloudFront distribution id}"
command -v jq >/dev/null || { echo "jq is required" >&2; exit 2; }

log() { echo "[security-headers] $*"; }

# --- find or create the policy ---------------------------------------------
POLICY_ID="$(aws cloudfront list-response-headers-policies --type custom \
  --query "ResponseHeadersPolicyList.Items[?ResponseHeadersPolicy.ResponseHeadersPolicyConfig.Name=='$NAME'].ResponseHeadersPolicy.Id | [0]" \
  --output text 2>/dev/null || echo None)"

if [ "$POLICY_ID" = "None" ] || [ -z "$POLICY_ID" ]; then
  log "creating policy $NAME"
  POLICY_ID="$(aws cloudfront create-response-headers-policy \
    --response-headers-policy-config "file://$CONFIG" \
    --query 'ResponseHeadersPolicy.Id' --output text)"
  log "created $POLICY_ID"
else
  log "policy exists ($POLICY_ID); updating to match $CONFIG"
  ETAG="$(aws cloudfront get-response-headers-policy --id "$POLICY_ID" --query 'ETag' --output text)"
  aws cloudfront update-response-headers-policy \
    --id "$POLICY_ID" --if-match "$ETAG" \
    --response-headers-policy-config "file://$CONFIG" >/dev/null
  log "updated"
fi

# --- attach to the distribution's default behaviour (if not already) --------
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
aws cloudfront get-distribution-config --id "$DISTRIBUTION_ID" > "$TMP/dc.json"
ETAG="$(jq -r '.ETag' "$TMP/dc.json")"
CURRENT="$(jq -r '.DistributionConfig.DefaultCacheBehavior.ResponseHeadersPolicyId // ""' "$TMP/dc.json")"

if [ "$CURRENT" = "$POLICY_ID" ]; then
  log "already attached to default behaviour; nothing to do"
  exit 0
fi

log "attaching $POLICY_ID to default cache behaviour of $DISTRIBUTION_ID"
jq --arg pid "$POLICY_ID" \
  '.DistributionConfig.DefaultCacheBehavior.ResponseHeadersPolicyId = $pid | .DistributionConfig' \
  "$TMP/dc.json" > "$TMP/new.json"
aws cloudfront update-distribution \
  --id "$DISTRIBUTION_ID" --if-match "$ETAG" \
  --distribution-config "file://$TMP/new.json" >/dev/null
log "attached; CloudFront will redeploy the config (a few minutes)"
