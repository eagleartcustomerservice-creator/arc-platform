"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultMetaPath = defaultMetaPath;
exports.defaultPubKeyPath = defaultPubKeyPath;
exports.defaultVerifyScriptPath = defaultVerifyScriptPath;
exports.verifyArcMeta = verifyArcMeta;
var node_path_1 = require("node:path");
var node_child_process_1 = require("node:child_process");
var node_fs_1 = require("node:fs");
var validate_arc_meta_js_1 = require("./validate_arc_meta.js");
function resolveExisting(candidates) {
    for (var _i = 0, candidates_1 = candidates; _i < candidates_1.length; _i++) {
        var p = candidates_1[_i];
        if (node_fs_1.default.existsSync(p))
            return p;
    }
    throw new Error("Path not found. Tried:\n- ".concat(candidates.join("\n- ")));
}
function defaultMetaPath() {
    return resolveExisting([node_path_1.default.resolve(process.cwd(), "../arc-meta.sample.json"), node_path_1.default.resolve(process.cwd(), "arc-meta.sample.json")]);
}
function defaultPubKeyPath() {
    return resolveExisting([node_path_1.default.resolve(process.cwd(), "../arc-trust/registry/publickey.minisign"), node_path_1.default.resolve(process.cwd(), "registry/publickey.minisign")]);
}
function defaultVerifyScriptPath() {
    return resolveExisting([node_path_1.default.resolve(process.cwd(), "../verify-meta.sh"), node_path_1.default.resolve(process.cwd(), "verify-meta.sh")]);
}
function verifyArcMeta(opts) {
    var _a, _b, _c, _d, _e, _f, _g;
    if (opts === void 0) { opts = {}; }
    var metaPath = (_a = opts.file) !== null && _a !== void 0 ? _a : defaultMetaPath();
    var pubKeyPath = (_b = opts.pubkey) !== null && _b !== void 0 ? _b : defaultPubKeyPath();
    var schemaPath = (_c = opts.schema) !== null && _c !== void 0 ? _c : (0, validate_arc_meta_js_1.defaultSchemaPath)();
    var scriptPath = (_d = opts.verifyScriptPath) !== null && _d !== void 0 ? _d : defaultVerifyScriptPath();
    var validate = (0, validate_arc_meta_js_1.buildArcMetaValidator)(schemaPath);
    var schemaOk = false;
    var schemaErrors = [];
    try {
        var raw = node_fs_1.default.readFileSync(metaPath, "utf-8");
        var obj = JSON.parse(raw);
        schemaOk = validate(obj);
        if (!schemaOk)
            schemaErrors = ((_e = validate.errors) !== null && _e !== void 0 ? _e : []).map(function (e) { var _a; return "".concat(e.instancePath || "/", " ").concat((_a = e.message) !== null && _a !== void 0 ? _a : "").trim(); });
    }
    catch (e) {
        schemaErrors = [String((_f = e === null || e === void 0 ? void 0 : e.message) !== null && _f !== void 0 ? _f : e)];
    }
    var env = __assign(__assign({}, process.env), { PUBKEY: pubKeyPath });
    var r = (0, node_child_process_1.spawnSync)(scriptPath, [metaPath], { env: env, stdio: "pipe", encoding: "utf-8" });
    var stdout = (r.stdout || "").trim();
    var stderr = (r.stderr || "").trim();
    var audit = { script_exit_code: (_g = r.status) !== null && _g !== void 0 ? _g : 1, stderr: stderr || undefined, stdout: stdout || undefined };
    if (!schemaOk)
        return { ok: false, stage: "schema", errors: schemaErrors, audit: audit };
    if (r.status === 0 && stdout.includes("PASS"))
        return { ok: true, stage: "ok", output: stdout, audit: audit };
    var combined = (stdout + "\n" + stderr).toLowerCase();
    var failStage = combined.includes("digest") ? "digest" : "signature";
    return { ok: false, stage: failStage, errors: [stdout, stderr].filter(Boolean), audit: audit };
}
