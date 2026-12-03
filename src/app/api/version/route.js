import https from "https";
import pkg from "../../../../package.json" with { type: "json" };
import { detectInstallSource } from "@/lib/installSource";

// Fork build channel: our own tags. Upstream channel: the npm package the
// parent project publishes. Both are advisory — nothing here can update a
// container, the UI only tells the operator what to deploy or merge.
const FORK_REPO = "pyforgedev/9router-py";
const UPSTREAM_PACKAGE = "9router";
const CACHE_TTL_MS = 3600000; // 1h, same as the upstream-only route this replaces

const cache = (global.__versionChannelCache ??= {
  fork: { value: null, at: 0 },
  upstream: { value: null, at: 0 },
});

function fetchJson(url) {
  return new Promise((resolve) => {
    const req = https.get(
      url,
      { timeout: 4000, headers: { accept: "application/json", "user-agent": "9router-py" } },
      (res) => {
        let data = "";
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("error", () => resolve(null));
    req.on("timeout", () => { req.destroy(); resolve(null); });
  });
}

// "0.5.123-py.3" -> { base: [0,5,123], n: 3 }; a plain upstream tag gets n = -1
// so a fork build always outranks the bare upstream version it is based on.
function parseVersion(value) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-py\.(\d+))?$/.exec(String(value || "").trim());
  if (!m) return null;
  return {
    base: [Number(m[1]), Number(m[2]), Number(m[3])],
    n: m[4] == null ? -1 : Number(m[4]),
  };
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa.base[i] !== pb.base[i]) return pa.base[i] > pb.base[i] ? 1 : -1;
  }
  if (pa.n !== pb.n) return pa.n > pb.n ? 1 : -1;
  return 0;
}

async function getForkLatest() {
  if (cache.fork.value && Date.now() - cache.fork.at < CACHE_TTL_MS) return cache.fork.value;
  const tags = await fetchJson(`https://api.github.com/repos/${FORK_REPO}/tags?per_page=30`);
  if (!Array.isArray(tags)) return null;
  const versions = tags
    .map((t) => String(t?.name || "").replace(/^v/, ""))
    .filter((v) => parseVersion(v));
  if (versions.length === 0) return null;
  const latest = versions.sort(compareVersions).pop();
  cache.fork.value = latest;
  cache.fork.at = Date.now();
  return latest;
}

async function getUpstreamLatest() {
  if (cache.upstream.value && Date.now() - cache.upstream.at < CACHE_TTL_MS) return cache.upstream.value;
  const data = await fetchJson(`https://registry.npmjs.org/${UPSTREAM_PACKAGE}/latest`);
  const latest = data?.version || null;
  if (latest) {
    cache.upstream.value = latest;
    cache.upstream.at = Date.now();
  }
  return latest;
}

export async function GET() {
  const [forkLatest, upstreamLatest] = await Promise.all([getForkLatest(), getUpstreamLatest()]);

  // APP_VERSION is baked by the image build (e.g. "0.5.123-py.3"); a source
  // checkout falls back to the package version, which carries no build number.
  const build = process.env.APP_VERSION || pkg.version;
  const forkHasUpdate = forkLatest ? compareVersions(forkLatest, build) > 0 : false;
  const upstreamHasUpdate = upstreamLatest ? compareVersions(upstreamLatest, pkg.version) > 0 : false;

  return Response.json({
    currentVersion: pkg.version,
    build,
    // `latestVersion`/`hasUpdate` keep their old meaning for the sidebar banner.
    latestVersion: forkLatest,
    hasUpdate: forkHasUpdate,
    fork: { latest: forkLatest, hasUpdate: forkHasUpdate },
    upstream: { latest: upstreamLatest, hasUpdate: upstreamHasUpdate },
    // How this instance was installed, so the banner can name the right update command
    // instead of assuming docker.
    install: detectInstallSource(),
  });
}

export const __test__ = { parseVersion, compareVersions };
