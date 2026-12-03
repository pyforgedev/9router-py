/**
 * The update banner must name the command for the install it is running in.
 *
 * Before this, every install (docker image, npm CLI, source checkout) was told to run
 * `docker compose pull && docker compose up -d`.
 */
import { describe, it, expect } from "vitest";
import { detectInstallSource } from "@/lib/installSource";

const noFiles = () => false;

describe("detectInstallSource", () => {
  it("detects docker from /.dockerenv", () => {
    const r = detectInstallSource({ env: {}, exists: (p) => p === "/.dockerenv", readFile: () => "", appRoot: "/app" });
    expect(r.kind).toBe("docker");
    expect(r.cmd).toBe("docker compose pull && docker compose up -d");
  });

  it("detects docker from /proc/1/cgroup when the file marker is absent", () => {
    const r = detectInstallSource({
      env: {},
      exists: (p) => p === "/proc/1/cgroup",
      readFile: () => "12:cpu:/docker/abc123",
      appRoot: "/app",
    });
    expect(r.kind).toBe("docker");
  });

  it("detects the npm CLI from the launcher marker and uses @latest", () => {
    const r = detectInstallSource({ env: { NINE_INSTALL: "cli" }, exists: noFiles, readFile: () => "", appRoot: "/usr/lib/node_modules/9router-py" });
    expect(r.kind).toBe("cli");
    expect(r.cmd).toBe("npm i -g 9router-py@latest");
  });

  it("detects a source checkout by .git and asks for a rebuild", () => {
    const r = detectInstallSource({
      env: {},
      exists: (p) => p.endsWith("/.git"),
      readFile: () => "",
      appRoot: "/home/ubuntu/projects/9router-py",
    });
    expect(r.kind).toBe("source");
    expect(r.cmd).toBe("git pull && npm ci && npm run build");
  });

  it("docker wins over the CLI marker (a CLI install inside a container is still an image)", () => {
    const r = detectInstallSource({ env: { NINE_INSTALL: "cli" }, exists: (p) => p === "/.dockerenv", readFile: () => "", appRoot: "/app" });
    expect(r.kind).toBe("docker");
  });

  it("returns an empty command when nothing can be detected", () => {
    const r = detectInstallSource({ env: {}, exists: noFiles, readFile: () => "", appRoot: "/srv/unknown" });
    expect(r).toEqual({ kind: "unknown", cmd: "" });
  });

  it("survives an unreadable /proc/1/cgroup", () => {
    const r = detectInstallSource({
      env: {},
      exists: () => true,
      readFile: () => { throw new Error("EACCES"); },
      appRoot: "/app",
    });
    expect(r.kind).toBe("docker"); // exists("/.dockerenv") is true in this stub
  });
});
