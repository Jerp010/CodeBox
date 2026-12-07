#!/usr/bin/env node
/**
 * Stages a self-contained runtime server bundle into apps/host/src-tauri/server-bundle/
 * so the packaged Tauri desktop app (Windows & Linux) can auto-start the CodeBox server
 * with zero separate Node.js install required by end users.
 *
 * Uses root node_modules (offline-friendly) and copies only the 4 runtime server packages
 * (express, ws, dotenv, @ngrok/ngrok) plus their transitive/native dependencies.
 */

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT_DIR = path.resolve(__dirname, "..");
const BUNDLE_DIR = path.join(ROOT_DIR, "apps", "host", "src-tauri", "server-bundle");
const ROOT_NODE_MODULES = path.join(ROOT_DIR, "node_modules");

const RUNTIME_ROOT_PACKAGES = ["express", "ws", "dotenv", "@ngrok/ngrok"];

function runNpmScript(scriptName) {
    const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
    console.log(`[stage-server] Running npm run ${scriptName}...`);
    execFileSync(npmCmd, ["run", scriptName], {
        cwd: ROOT_DIR,
        stdio: "inherit",
    });
}

function cleanBundleDir() {
    fs.mkdirSync(BUNDLE_DIR, { recursive: true });
    const entries = fs.readdirSync(BUNDLE_DIR);
    for (let i = 0; i < entries.length; i++) {
        const name = entries[i];
        if (name === ".gitkeep") continue;
        fs.rmSync(path.join(BUNDLE_DIR, name), { recursive: true, force: true });
    }
}

function copyDirectoryFiltered(srcDir, destDir, shouldSkip) {
    if (!fs.existsSync(srcDir)) {
        throw new Error(`Missing required source path: ${srcDir}`);
    }
    fs.mkdirSync(destDir, { recursive: true });
    const entries = fs.readdirSync(srcDir, { withFileTypes: true });

    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const srcPath = path.join(srcDir, entry.name);
        const destPath = path.join(destDir, entry.name);

        if (shouldSkip && shouldSkip(entry.name, srcPath)) {
            continue;
        }

        if (entry.isDirectory()) {
            copyDirectoryFiltered(srcPath, destPath, shouldSkip);
        } else if (entry.isSymbolicLink()) {
            const realTarget = fs.realpathSync(srcPath);
            const stat = fs.statSync(realTarget);
            if (stat.isDirectory()) {
                copyDirectoryFiltered(realTarget, destPath, shouldSkip);
            } else {
                fs.copyFileSync(realTarget, destPath);
            }
        } else if (entry.isFile()) {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

function getHostLibc() {
    if (process.platform !== "linux") {
        return null;
    }
    try {
        const report = process.report && typeof process.report.getReport === "function"
            ? process.report.getReport()
            : null;
        if (report && report.header && report.header.glibcVersionRuntime) {
            return "glibc";
        }
    } catch {
        // Fall through to musl detection fallback below.
    }
    return "musl";
}

function matchesNpmConstraint(allowedList, currentValue) {
    if (!Array.isArray(allowedList) || allowedList.length === 0 || !currentValue) {
        return true;
    }

    let hasPositive = false;
    let matchedPositive = false;

    for (let i = 0; i < allowedList.length; i++) {
        const entry = allowedList[i];
        if (typeof entry !== "string" || !entry) continue;

        if (entry.startsWith("!")) {
            if (entry.slice(1) === currentValue) {
                return false;
            }
        } else {
            hasPositive = true;
            if (entry === currentValue) {
                matchedPositive = true;
            }
        }
    }

    return !hasPositive || matchedPositive;
}

function isPackageCompatibleWithHost(pkgJson, hostLibc) {
    if (!pkgJson || typeof pkgJson !== "object") {
        return true;
    }
    if (!matchesNpmConstraint(pkgJson.os, process.platform)) {
        return false;
    }
    if (!matchesNpmConstraint(pkgJson.cpu, process.arch)) {
        return false;
    }
    if (process.platform === "linux" && !matchesNpmConstraint(pkgJson.libc, hostLibc)) {
        return false;
    }
    return true;
}

function copyRuntimeNodeModules() {
    const destNodeModules = path.join(BUNDLE_DIR, "node_modules");
    fs.mkdirSync(destNodeModules, { recursive: true });

    const hostLibc = getHostLibc();
    const visited = new Set();
    let copiedCount = 0;
    const queue = [];

    for (let i = 0; i < RUNTIME_ROOT_PACKAGES.length; i++) {
        queue.push(RUNTIME_ROOT_PACKAGES[i]);
    }

    while (queue.length > 0) {
        const pkgName = queue.shift();
        if (visited.has(pkgName)) continue;

        const srcPkgDir = path.join(ROOT_NODE_MODULES, pkgName);
        if (!fs.existsSync(srcPkgDir)) {
            continue;
        }

        let pkgJson = null;
        const pkgJsonPath = path.join(srcPkgDir, "package.json");
        if (fs.existsSync(pkgJsonPath)) {
            try {
                pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
            } catch {
                pkgJson = null;
            }
        }

        if (!isPackageCompatibleWithHost(pkgJson, hostLibc)) {
            visited.add(pkgName);
            console.log(`[stage-server] Skipping incompatible package for this host: ${pkgName}`);
            continue;
        }

        visited.add(pkgName);
        copiedCount += 1;
        const destPkgDir = path.join(destNodeModules, pkgName);
        copyDirectoryFiltered(srcPkgDir, destPkgDir, (name) => {
            return name === ".bin" || name === "test" || name === "tests" || name === "__tests__";
        });

        if (!pkgJson) continue;

        const depGroups = [pkgJson.dependencies, pkgJson.optionalDependencies];
        for (let g = 0; g < depGroups.length; g++) {
            const group = depGroups[g];
            if (!group || typeof group !== "object") continue;
            const depNames = Object.keys(group);
            for (let d = 0; d < depNames.length; d++) {
                const depName = depNames[d];
                if (!visited.has(depName)) {
                    queue.push(depName);
                }
            }
        }
    }

    console.log(`[stage-server] Copied ${copiedCount} runtime npm packages.`);
}

function copyNodeRuntimeBinary() {
    const sourceNode = process.env.CODEBOX_NODE_BIN || process.execPath;
    if (!fs.existsSync(sourceNode)) {
        throw new Error(`Node runtime binary not found at: ${sourceNode}`);
    }

    const runtimeDir = path.join(BUNDLE_DIR, "runtime");
    fs.mkdirSync(runtimeDir, { recursive: true });

    const binaryName = process.platform === "win32" ? "node.exe" : "node";
    const destNode = path.join(runtimeDir, binaryName);
    const resolvedSource = fs.realpathSync(sourceNode);

    fs.copyFileSync(resolvedSource, destNode);
    if (process.platform !== "win32") {
        fs.chmodSync(destNode, 0o755);
    }

    console.log(`[stage-server] Bundled Node runtime from ${resolvedSource}`);
    if (process.platform === "linux" && resolvedSource === "/usr/bin/node") {
        console.log(
            "[stage-server] Note: /usr/bin/node is fine for local testing on this machine; " +
            "use GitHub Actions (official nodejs.org binary) for cross-distro Linux releases."
        );
    }
}

function findBinaryOnPath(binaryName) {
    const rawPath = process.env.PATH || "";
    const dirs = rawPath.split(path.delimiter);
    for (let i = 0; i < dirs.length; i++) {
        const dir = dirs[i];
        if (!dir) continue;
        const candidate = path.join(dir, binaryName);
        if (fs.existsSync(candidate)) {
            return candidate;
        }
    }
    return null;
}

function copyCloudflaredBinary() {
    const binaryName = process.platform === "win32" ? "cloudflared.exe" : "cloudflared";
    let sourceBin = null;

    if (process.env.CODEBOX_CLOUDFLARED_BIN) {
        const explicit = path.resolve(process.env.CODEBOX_CLOUDFLARED_BIN);
        if (!fs.existsSync(explicit)) {
            throw new Error(`CODEBOX_CLOUDFLARED_BIN not found at: ${explicit}`);
        }
        sourceBin = explicit;
    } else {
        sourceBin = findBinaryOnPath(binaryName);
    }

    if (!sourceBin) {
        console.log(
            `[stage-server] ${binaryName} not found locally; skipping bundled Cloudflare tunnel ` +
            "(GitHub Actions release workflow downloads and bundles it automatically)."
        );
        return;
    }

    const runtimeDir = path.join(BUNDLE_DIR, "runtime");
    fs.mkdirSync(runtimeDir, { recursive: true });

    const destBin = path.join(runtimeDir, binaryName);
    const resolvedSource = fs.realpathSync(sourceBin);
    fs.copyFileSync(resolvedSource, destBin);
    if (process.platform !== "win32") {
        fs.chmodSync(destBin, 0o755);
    }

    console.log(`[stage-server] Bundled Cloudflare Quick Tunnel runtime from ${resolvedSource}`);
}

function writeMinimalPackageJson() {
    const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));
    const runtimePkg = {
        name: "codebox-server-runtime",
        version: rootPkg.version || "1.0.0",
        private: true,
        type: "commonjs",
    };
    fs.writeFileSync(
        path.join(BUNDLE_DIR, "package.json"),
        `${JSON.stringify(runtimePkg, null, 2)}\n`,
        "utf8"
    );
}

function main() {
    const skipBuilds = process.argv.includes("--skip-builds");
    if (!skipBuilds) {
        runNpmScript("altc4:server:build");
        runNpmScript("player:build");
    }

    cleanBundleDir();
    writeMinimalPackageJson();

    // Server JS & compiled Alt+C4 engine
    copyDirectoryFiltered(
        path.join(ROOT_DIR, "server"),
        path.join(BUNDLE_DIR, "server"),
        (name) => name.endsWith(".test.js")
    );
    copyDirectoryFiltered(
        path.join(ROOT_DIR, "dist-server"),
        path.join(BUNDLE_DIR, "dist-server")
    );

    // Built player portal served by Express
    copyDirectoryFiltered(
        path.join(ROOT_DIR, "apps", "player", "dist"),
        path.join(BUNDLE_DIR, "apps", "player", "dist")
    );

    // CodeBlock runtime files (packs, player ESM, server engine)
    const codeblockDirs = ["data", "player", "server"];
    for (let i = 0; i < codeblockDirs.length; i++) {
        const sub = codeblockDirs[i];
        copyDirectoryFiltered(
            path.join(ROOT_DIR, "games", "codeblock", sub),
            path.join(BUNDLE_DIR, "games", "codeblock", sub)
        );
    }

    // TypeByte runtime files (assets, data, player ESM, server engine, shared ESM)
    const typebyteDirs = ["assets", "data", "player", "server", "shared"];
    for (let i = 0; i < typebyteDirs.length; i++) {
        const sub = typebyteDirs[i];
        copyDirectoryFiltered(
            path.join(ROOT_DIR, "games", "typebyte", sub),
            path.join(BUNDLE_DIR, "games", "typebyte", sub),
            (name) => name.endsWith("-test.html") || name.endsWith("-test.js")
        );
    }

    copyRuntimeNodeModules();
    copyNodeRuntimeBinary();
    copyCloudflaredBinary();

    console.log(`[stage-server] Server bundle ready at ${BUNDLE_DIR}`);
}

main();
