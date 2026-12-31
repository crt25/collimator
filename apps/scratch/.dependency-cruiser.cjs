// Which part of the app may import which. The layers, from top to bottom:
//   pages
//   components, containers
//   hooks, contexts, utilities/scratch-student-activities
//   blocks, vm, extensions, permissions, utils
//   types, errors, exceptions, events, i18n.ts, the rest of utilities
const layer5 = "^src/pages/";
const layer4 = "^src/(components|containers)/";
const layer3 = "^src/(hooks|contexts|utilities/scratch-student-activities)/";
const layer2 = "^src/(blocks|vm|extensions|permissions|utils)/";
const layer1 = "^src/(types|errors|exceptions|events)/|^src/i18n\\.ts$|^src/utilities/(?!scratch-student-activities/)";

const testCode = "^src/(__tests__|tests|__mocks__)/";

const upward = (name, from, to) => ({
  name,
  comment: "A part must not import from a higher layer. Type-only imports are allowed.",
  severity: "error",
  from: { path: from },
  to: { path: to.join("|") },
});

module.exports = {
  forbidden: [
    upward("no-upward-from-layer-1", layer1, [layer2, layer3, layer4, layer5]),
    upward("no-upward-from-layer-2", layer2, [layer3, layer4, layer5]),
    upward("no-upward-from-layer-3", layer3, [layer4, layer5]),
    upward("no-upward-from-layer-4", layer4, [layer5]),
    {
      name: "blocks-stand-alone",
      comment: "blocks must not import from vm, extensions, permissions or utils.",
      severity: "error",
      from: { path: "^src/blocks/" },
      to: { path: "^src/(vm|extensions|permissions|utils)/" },
    },
    {
      name: "iframe-rpc-only-in-hooks",
      comment: "Only hooks talk to the platform.",
      severity: "error",
      from: { path: "^src/", pathNot: `^src/hooks/|${testCode}` },
      to: { path: "(^|/)iframe-rpc(-react)?(/|$)" },
    },
    {
      name: "redux-only-in-ui",
      comment: "Only components, containers and hooks use redux.",
      severity: "error",
      from: { path: "^src/", pathNot: `^src/(components|containers|hooks)/|${testCode}` },
      to: { path: "(^|/)node_modules/(redux|react-redux)(/|$)|^(redux|react-redux)$" },
    },
    {
      name: "no-test-code-in-source",
      comment: "Source must not import from tests or mocks.",
      severity: "error",
      from: { path: "^src/", pathNot: testCode },
      to: { path: testCode },
    },
    {
      name: "no-editor-in-layer-1",
      comment: "The embedded editor is for layers 2 to 5.",
      severity: "error",
      from: { path: layer1 },
      to: { path: "^src/scratch-editor/|^@scratch-submodule/" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules|^src/scratch-editor/" },
    tsConfig: { fileName: "tsconfig.json" },
    // Imports that only bring types are gone after compiling, so the rules never see them.
    tsPreCompilationDeps: false,
    preserveSymlinks: true,
  },
};
