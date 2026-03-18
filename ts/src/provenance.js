"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGitProvenance = getGitProvenance;
exports.getRuntimeProvenance = getRuntimeProvenance;
exports.getAjvVersion = getAjvVersion;
exports.safeRealpath = safeRealpath;
var node_child_process_1 = require("node:child_process");
var node_fs_1 = require("node:fs");
var node_path_1 = require("node:path");
function runGit(args) {
    var _a;
    var r = (0, node_child_process_1.spawnSync)("git", args, { stdio: "pipe", encoding: "utf-8" });
    if (r.status !== 0)
        return null;
    return ((_a = r.stdout) !== null && _a !== void 0 ? _a : "").trim();
}
function getGitProvenance() {
    var commit = runGit(["rev-parse", "HEAD"]);
    var branch = runGit(["rev-parse", "--abbrev-ref", "HEAD"]);
    var status = runGit(["status", "--porcelain"]);
    var isDirty = status ? status.length > 0 : null;
    return {
        commit: commit !== null && commit !== void 0 ? commit : null,
        branch: branch !== null && branch !== void 0 ? branch : null,
        is_dirty: isDirty
    };
}
function getRuntimeProvenance() {
    return {
        node: process.version,
        platform: process.platform,
        arch: process.arch
    };
}
function getAjvVersion() {
    // Resolve from runtime environment (works in ESM)
    try {
        var pkgPath = node_path_1.default.resolve(process.cwd(), "node_modules/ajv/package.json");
        if (!node_fs_1.default.existsSync(pkgPath))
            return null;
        var raw = node_fs_1.default.readFileSync(pkgPath, "utf-8");
        var pkg = JSON.parse(raw);
        return typeof pkg.version === "string" ? pkg.version : null;
    }
    catch (_a) {
        return null;
    }
}
function safeRealpath(p) {
    if (!p)
        return undefined;
    try {
        return node_fs_1.default.realpathSync(p);
    }
    catch (_a) {
        return p; // if it doesn't exist, still record what was provided
    }
}
