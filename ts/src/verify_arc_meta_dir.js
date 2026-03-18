"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.verifyArcMetaDir = verifyArcMetaDir;
var node_fs_1 = require("node:fs");
var node_path_1 = require("node:path");
var verify_arc_meta_js_1 = require("./verify_arc_meta.js");
function walk(dir, recursive) {
    var out = [];
    for (var _i = 0, _a = node_fs_1.default.readdirSync(dir, { withFileTypes: true }); _i < _a.length; _i++) {
        var e = _a[_i];
        var p = node_path_1.default.join(dir, e.name);
        if (e.isDirectory() && recursive)
            out.push.apply(out, walk(p, recursive));
        else if (e.isFile())
            out.push(p);
    }
    return out;
}
function verifyArcMetaDir(opts) {
    var _a, _b;
    var recursive = (_a = opts.recursive) !== null && _a !== void 0 ? _a : true;
    var pattern = (_b = opts.pattern) !== null && _b !== void 0 ? _b : /\.json$/i;
    var allFiles = walk(opts.dir, recursive);
    var matched = allFiles.filter(function (p) { return pattern.test(p); }).sort();
    var results = matched.map(function (file) {
        var r = (0, verify_arc_meta_js_1.verifyArcMeta)({ file: file, pubkey: opts.pubkey, verifyScriptPath: opts.script, schema: opts.schema });
        return r.ok ? { file: file, ok: true, stage: "ok", audit: r.audit } : { file: file, ok: false, stage: r.stage, errors: r.errors, audit: r.audit };
    });
    return { filesFound: allFiles.length, filesMatched: matched.length, results: results, failedCount: results.filter(function (r) { return !r.ok; }).length };
}
