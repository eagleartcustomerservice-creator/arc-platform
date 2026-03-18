// ─────────────────────────────────────────────────────────────────
// ARC Platform — ESLint Configuration
//
// Establishes coding standards for new code. Does NOT auto-fix the
// existing codebase — run `npx eslint <file>` on changed files only.
//
// Stack: Node 22 + TypeScript 5.6 + Fastify 5 (backend)
//        Next.js 15 + React 19 (portals under web/)
// ─────────────────────────────────────────────────────────────────

/** @type {import('eslint').Linter.Config} */
module.exports = {
  root: true,

  // ── Global Settings ─────────────────────────────────────────────
  env: {
    node: true,
    es2022: true,
  },
  parser: "@typescript-eslint/parser",
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
  },

  // ── Plugins ─────────────────────────────────────────────────────
  plugins: ["@typescript-eslint"],

  // ── Base Rules (Backend: src/, tests/, scripts/) ────────────────
  extends: [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended",
  ],

  rules: {
    // ── Style (match existing codebase conventions) ─────────────
    "semi": ["warn", "always"],
    "no-trailing-spaces": "warn",
    "eol-last": ["warn", "always"],
    "comma-dangle": ["warn", "always-multiline"],
    "no-multiple-empty-lines": ["warn", { "max": 2, "maxEOF": 1 }],

    // ── Safety ──────────────────────────────────────────────────
    "no-console": ["warn", { allow: ["warn", "error"] }],
    "no-debugger": "error",
    "no-var": "error",
    "prefer-const": "warn",
    "eqeqeq": ["error", "always"],
    "no-eval": "error",
    "no-implied-eval": "error",

    // ── TypeScript ──────────────────────────────────────────────
    "@typescript-eslint/no-unused-vars": ["warn", {
      argsIgnorePattern: "^_",
      varsIgnorePattern: "^_",
      caughtErrorsIgnorePattern: "^_",
    }],
    "@typescript-eslint/no-explicit-any": "off",       // codebase uses `any` intentionally
    "@typescript-eslint/no-require-imports": "off",     // some scripts use require()
    "@typescript-eslint/no-empty-function": "off",      // common in test stubs
    "@typescript-eslint/ban-ts-comment": ["warn", {
      "ts-ignore": "allow-with-description",
      "ts-expect-error": "allow-with-description",
    }],
  },

  // ── Overrides ───────────────────────────────────────────────────
  overrides: [
    // Test files: relax rules
    {
      files: ["tests/**/*.ts", "**/*.test.ts", "**/*.bench.ts", "**/*.spec.ts"],
      rules: {
        "no-console": "off",
        "@typescript-eslint/no-unused-vars": "off",
      },
    },
    // Scripts: allow console
    {
      files: ["scripts/**/*.{js,mjs,cjs,ts}"],
      rules: {
        "no-console": "off",
      },
    },
    // Migration files: SQL strings can be long
    {
      files: ["src/db/migrations/**/*.ts"],
      rules: {
        "no-console": "off",
      },
    },
    // Solidity/Hardhat config
    {
      files: ["hardhat.config.ts", "chain/**/*.ts"],
      rules: {
        "no-console": "off",
      },
    },
  ],

  // ── Ignore Patterns ─────────────────────────────────────────────
  ignorePatterns: [
    "node_modules/",
    "dist/",
    "dist-app/",
    "dist-tests/",
    "coverage/",
    "artifacts/",
    "cache/",
    "typechain-types/",
    "web/",           // web/ has its own ESLint config via Next.js
    "arc-trust/",     // separate package
    "*.js",           // don't lint compiled JS (only .ts source)
    "*.d.ts",
    "*.mjs",
  ],
};
