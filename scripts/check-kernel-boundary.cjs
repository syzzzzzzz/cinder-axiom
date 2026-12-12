const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

// Exact pairs are migration debt, not directories or general-purpose exclusions.
const legacy = new Set([
  'src/core/Chemistry.ts -> src/progression/OilIgnitions.ts',
  'src/core/Chemistry.ts -> src/progression/DiscoverySignals.ts',
  'src/core/Combustion.ts -> src/progression/OilIgnitions.ts',
  'src/core/DepthGradient.ts -> src/gameplay/Biomes.ts',
  'src/core/ElementReactions.ts -> src/progression/DiscoverySignals.ts',
  'src/core/GasAdvection.ts -> src/progression/DiscoverySignals.ts',
  'src/core/ThermalEngine.ts -> src/progression/DiscoverySignals.ts',
  'src/core/ThermalEngine.ts -> src/progression/ThermalWitness.ts',
  'src/physics/AtmosphereField.ts -> src/progression/DiscoverySignals.ts',
  'src/physics/ParticlePool.ts -> src/progression/DiscoverySignals.ts',
  'src/physics/SteamPressure.ts -> src/progression/DiscoverySignals.ts',
]);

const kernel = /^src\/(?:core|physics|sim-core)\//;
const host = /^src\/(?:audio|game|gameplay|input|lab|lore|perf|progress|progression|puzzle|render|telemetry|ui)\//;

function checkKernelBoundary(root, files, options, allowances = new Set()) {
  const relative = file => path.relative(root, file).split(path.sep).join('/');
  const remaining = new Set(allowances);
  const hits = new Set();
  const errors = [];
  const cache = ts.createModuleResolutionCache(root, relative, options);
  for (const file of files) {
    const source = relative(file);
    if (!kernel.test(source)) continue;
    const tree = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    function inspectSpecifier(argument) {
      if (!argument || !ts.isStringLiteralLike(argument)) {
        errors.push(`${source}: nonliteral kernel module reference`);
        return;
      }
      const name = argument.text.replace(/\?(?:worker|worker&inline|raw|url)$/, '');
      const module = ts.resolveModuleName(name, file, options, ts.sys, cache).resolvedModule;
      if (!module) {
        errors.push(`${source}: unresolved kernel module reference ${argument.text}`);
        return;
      }
      const destination = relative(module.resolvedFileName);
      if (!host.test(destination)) return;
      const edge = `${source} -> ${destination}`;
      if (hits.has(edge)) return;
      hits.add(edge);
      if (!remaining.delete(edge)) errors.push(`kernel host dependency: ${edge}`);
    }
    function visit(node) {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        if (node.moduleSpecifier) inspectSpecifier(node.moduleSpecifier);
      } else if (ts.isImportTypeNode(node)) {
        inspectSpecifier(ts.isLiteralTypeNode(node.argument) ? node.argument.literal : node.argument);
      } else if (ts.isExternalModuleReference(node)) {
        inspectSpecifier(node.expression);
      } else if (ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          ts.isIdentifier(node.expression) && node.expression.text === 'require')) {
        inspectSpecifier(node.arguments[0]);
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  for (const edge of remaining) errors.push(`remove obsolete kernel migration debt: ${edge}`);
  return errors;
}

module.exports = { checkKernelBoundary, legacy };
