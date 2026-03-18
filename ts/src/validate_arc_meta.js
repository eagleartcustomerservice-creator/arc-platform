"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildArcMetaValidator = buildArcMetaValidator;
exports.defaultSchemaPath = defaultSchemaPath;
var node_fs_1 = require("node:fs");
var node_path_1 = require("node:path");
var _2020_js_1 = require("ajv/dist/2020.js");
var ajv_formats_1 = require("ajv-formats");
function buildArcMetaValidator(schemaPath) {
    var schemaRaw = node_fs_1.default.readFileSync(schemaPath, "utf-8");
    var schema;
    try {
        schema = JSON.parse(schemaRaw);
    }
    catch (e) {
        throw new Error("Schema JSON parse failed: ".concat(e === null || e === void 0 ? void 0 : e.message));
    }
    var ajv = new _2020_js_1.default({ allErrors: true, strict: true, validateFormats: true, allowUnionTypes: true });
    (0, ajv_formats_1.default)(ajv);
    try {
        return ajv.compile(schema);
    }
    catch (e) {
        throw new Error("Schema compile failed: ".concat(e === null || e === void 0 ? void 0 : e.message));
    }
}
function defaultSchemaPath() {
    var candidates = [node_path_1.default.resolve(process.cwd(), "arc-trust/schemas/arc-meta-v1.json"), node_path_1.default.resolve(process.cwd(), "schemas/arc-meta-v1.json")];
    for (var _i = 0, candidates_1 = candidates; _i < candidates_1.length; _i++) {
        var p = candidates_1[_i];
        if (node_fs_1.default.existsSync(p))
            return p;
    }
    throw new Error("Cannot find schema. Tried:\n- ".concat(candidates.join("\n- ")));
}
