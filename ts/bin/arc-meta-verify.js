#!/usr/bin/env node
"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
var node_fs_1 = require("node:fs");
var node_path_1 = require("node:path");
var verify_arc_meta_js_1 = require("../src/verify_arc_meta.js");
var verify_arc_meta_dir_js_1 = require("../src/verify_arc_meta_dir.js");
function parseArgs(argv) {
    var out = {};
    for (var i = 0; i < argv.length; i++) {
        var a = argv[i];
        if (a === "--file")
            out.file = argv[++i];
        else if (a === "--dir")
            out.dir = argv[++i];
        else if (a === "--pub")
            out.pub = argv[++i];
        else if (a === "--schema")
            out.schema = argv[++i];
        else if (a === "--script")
            out.script = argv[++i];
        else if (a === "--no-recursive")
            out.noRecursive = true;
        else if (a === "--pattern")
            out.pattern = argv[++i];
        else if (a === "--report")
            out.report = argv[++i];
    }
    return out;
}
function usageAndExit() {
    console.error("Usage:\n  arc-meta-verify --file <meta.json> --pub <pubkey> [--schema <schema.json>] [--script <verify.sh>] [--report <out.json>]\n  arc-meta-verify --dir <dir> --pub <pubkey> [--pattern <regex>] [--no-recursive] [--report <out.json>]");
    process.exit(2);
}
var argv = process.argv.slice(2);
if (argv.includes("--help") || argv.includes("-h"))
    usageAndExit();
var args = parseArgs(argv);
if (!args.pub)
    usageAndExit();
if (!args.file && !args.dir)
    usageAndExit();
var exitCode = 0;
if (args.file) {
    var result = (0, verify_arc_meta_js_1.verifyArcMeta)({ file: args.file, pubkey: args.pub, schema: args.schema, verifyScriptPath: args.script });
    if (result.ok) {
        console.log("PASS: ".concat(args.file));
    }
    else {
        console.log("FAIL: ".concat(args.file, " (stage=").concat(result.stage, ")"));
        exitCode = 1;
    }
    if (args.report) {
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(args.report), { recursive: true });
        node_fs_1.default.writeFileSync(args.report, JSON.stringify(result, null, 2));
    }
}
else if (args.dir) {
    var pattern = args.pattern ? new RegExp(args.pattern) : /\.meta\.json$/i;
    var result = (0, verify_arc_meta_dir_js_1.verifyArcMetaDir)({ dir: args.dir, pubkey: args.pub, script: (_a = args.script) !== null && _a !== void 0 ? _a : "", schema: args.schema, recursive: !args.noRecursive, pattern: pattern });
    console.log("Scanned ".concat(result.filesMatched, " files: ").concat(result.filesMatched - result.failedCount, " passed, ").concat(result.failedCount, " failed"));
    if (result.failedCount > 0) {
        exitCode = 1;
        for (var _i = 0, _b = result.results.filter(function (x) { return !x.ok; }); _i < _b.length; _i++) {
            var r = _b[_i];
            console.log("  FAIL: ".concat(r.file));
        }
    }
    if (args.report) {
        node_fs_1.default.mkdirSync(node_path_1.default.dirname(args.report), { recursive: true });
        node_fs_1.default.writeFileSync(args.report, JSON.stringify(result, null, 2));
    }
}
process.exit(exitCode);
