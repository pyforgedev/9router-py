import fs from "node:fs";
import path from "node:path";

const NPM_PACKAGE = "9router-py";

/**
 * Which distribution is this process running from?
 *
 * The sidebar used to tell every install to run `docker compose pull && docker compose up -d`,
 * which is wrong for an npm/CLI install and for a source checkout: the first needs a global npm
 * update, the second needs a pull and a rebuild. The only signal the app had was `APP_VERSION`,
 * which the image build bakes in and a source tree does not carry.
 *
 * `NINE_INSTALL=cli` is set by the CLI launcher when it spawns the server (`cli/cli.js`); without
 * it a global npm install is indistinguishable from a checkout, so the CLI marker is what makes
 * the npm path exact rather than a guess.
 */
export function detectInstallSource({
  env = process.env,
  exists = (p) => fs.existsSync(p),
  readFile = (p) => fs.readFileSync(p, "utf8"),
  appRoot = process.cwd(),
} = {}) {
  let docker = false;
  try {
    docker = exists("/.dockerenv") || readFile("/proc/1/cgroup").includes("docker");
  } catch {
    docker = exists("/.dockerenv");
  }
  if (docker) {
    return { kind: "docker", cmd: "docker compose pull && docker compose up -d" };
  }
  if (env.NINE_INSTALL === "cli") {
    return { kind: "cli", cmd: `npm i -g ${NPM_PACKAGE}@latest` };
  }
  if (exists(path.join(appRoot, ".git"))) {
    return { kind: "source", cmd: "git pull && npm ci && npm run build" };
  }
  return { kind: "unknown", cmd: "" };
}
