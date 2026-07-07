const js = require("@eslint/js");

// The one rule this whole config exists for: nothing outside
// src/db/prismaClient.js may `require("@prisma/client")` directly.
// Volume 2/3's tenant-isolation model (docs/volume-3-auth-rbac.md §2.1)
// depends on every query going through the extended singleton client so
// schoolId scoping can't be forgotten at a call site — if any module could
// construct its own plain PrismaClient, that guarantee would quietly stop
// being true. Documented convention alone doesn't enforce that; this does.
const restrictPrismaImport = {
  rules: {
    "no-restricted-modules": [
      "error",
      {
        paths: [
          {
            name: "@prisma/client",
            message:
              "Import the singleton from src/db/prismaClient.js instead of requiring @prisma/client directly - see docs/folder-structure.md.",
          },
        ],
      },
    ],
  },
};

module.exports = [
  {
    // public/ is the legacy browser-context frontend (document/window/fetch
    // globals, not Node) — out of scope for this Node-focused config. web/
    // (the new frontend, Phases 10-11+) will need its own browser-globals
    // override when it's actually built; ignored here for the same reason
    // in the meantime, not because it's been solved.
    ignores: ["public/**", "web/**"],
  },
  js.configs.recommended,
  {
    languageOptions: {
      sourceType: "commonjs",
      ecmaVersion: 2022,
      globals: {
        require: "readonly",
        module: "writable",
        exports: "writable",
        process: "readonly",
        __dirname: "readonly",
        __filename: "readonly",
        console: "readonly",
        Buffer: "readonly",
      },
    },
  },
  restrictPrismaImport,
  {
    // The one exception: this file IS the singleton, it has to construct
    // the real client once.
    files: ["src/db/prismaClient.js"],
    rules: {
      "no-restricted-modules": "off",
    },
  },
];
