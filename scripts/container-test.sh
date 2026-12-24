#!/bin/bash
set -euo pipefail
IMAGE="${1:?Missing image}"
CID="$(docker run -d "$IMAGE")"
trap 'docker rm -f "$CID" >/dev/null' EXIT
for i in $(seq 1 30); do
  STATUS="$(docker inspect --format '{{.State.Health.Status}}' "$CID")"
  if [[ "$STATUS" == healthy ]]; then break; fi
  sleep 2
done
if [[ "$STATUS" != healthy ]]; then
  docker logs "$CID"
  exit 1
fi
EXPECTED_COMMIT="$(node -p "require('./dist/build-info.json').commit")"
EXPECTED_VERSION="$(node -p "require('./package.json').version")"
docker exec -e EXPECTED_COMMIT="$EXPECTED_COMMIT" -e EXPECTED_VERSION="$EXPECTED_VERSION" "$CID" node --input-type=module -e '
import assert from "node:assert/strict";
const base="http://127.0.0.1:3000";
const health=await fetch(base+"/health").then(r=>r.json());
assert.equal(health.status,"ok");
assert.equal(health.commit,process.env.EXPECTED_COMMIT);
assert.equal(health.version,process.env.EXPECTED_VERSION);
const home=await fetch(base+"/");
assert.equal(home.status,200);
assert.match(await home.text(),/CloudMart/);
const products=await fetch(base+"/api/products").then(r=>r.json());
assert.equal(products.length,6);
const response=await fetch(base+"/api/orders",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:[{id:"cloud",quantity:1}]})});
assert.equal(response.status,201);
assert.equal((await response.json()).total,129000);
console.log("Container smoke test PASSED");
'
