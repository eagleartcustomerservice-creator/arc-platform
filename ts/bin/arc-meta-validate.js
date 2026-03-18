"use strict";
var _a, _b, _c, _d;
Object.defineProperty(exports, "__esModule", { value: true });
var node_path_1 = require("node:path");
var node_fs_1 = require("node:fs");
var validate_arc_meta_js_1 = require("../src/validate_arc_meta.js");
function resolveExisting(candidates) {
    for (var _i = 0, candidates_1 = candidates; _i < candidates_1.length; _i++) {
        var p = candidates_1[_i];
        if (node_fs_1.default.existsSync(p))
            return p;
    }
    throw new Error("Meta file not found. Tried:\n- ".concat(candidates.join("\n- ")));
}
function defaultMetaPath() {
    var candidates = [
        node_path_1.default.resolve(process.cwd(), "arc-meta.sample.json"),
        node_path_1.default.resolve(process.cwd(), "../arc-meta.sample.json")
    ];
    return resolveExisting(candidates);
}
function parseArgs(argv) {
    var args = {};
    for (var i = 0; i < argv.length; i++) {
        var a = argv[i];
        if (a === "--file")
            args.file = argv[++i];
        if (a === "--schema")
            args.schema = argv[++i];
    }
    return args;
}
var args = parseArgs(process.argv.slice(2));
var metaPath = (_a = args.file) !== null && _a !== void 0 ? _a : defaultMetaPath();
var schemaPath = (_b = args.schema) !== null && _b !== void 0 ? _b : (0, validate_arc_meta_js_1.defaultSchemaPath)();
var validate = (0, validate_arc_meta_js_1.buildArcMetaValidator)(schemaPath);
var raw = node_fs_1.default.readFileSync(metaPath, "utf-8");
var obj;
try {
    obj = JSON.parse(raw);
}
catch (e) {
    console.error("FAIL: invalid JSON");
    console.error(String(e));
    process.exit(1);
}
var ok = validate(obj);
if (!ok) {
    console.error("FAIL: schema validation failed");
    for (var _i = 0, _e = (_c = validate.errors) !== null && _c !== void 0 ? _c : []; _i < _e.length; _i++) {
        var err = _e[_i];
        console.error("- ".concat(err.instancePath || "/", " ").concat((_d = err.message) !== null && _d !== void 0 ? _d : "").trim());
    }
    process.exit(1);
}
console.log("PASS: schema validation ok");
process.exit(0);
