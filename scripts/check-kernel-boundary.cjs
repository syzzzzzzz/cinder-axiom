const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const kernel = /^src\/(?:core|physics|sim-core)\//;
const browser = new Set([
  'Audio', 'AudioContext', 'window', 'document', 'navigator', 'Worker', 'self', 'HTMLElement',
  'HTMLCanvasElement', 'WebGLRenderingContext', 'WebGL2RenderingContext', 'localStorage',
]);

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
      if (kernel.test(destination)) return;
      const edge = `${source} -> ${destination}`;
      if (hits.has(edge)) return;
      hits.add(edge);
      errors.push(`kernel host dependency: ${edge}`);
    }
    for (const ref of tree.referencedFiles) {
      const target = relative(path.resolve(path.dirname(file), ref.fileName));
      if (!kernel.test(target)) errors.push(`kernel host reference: ${source} -> ${target}`);
    }
    for (const ref of [...tree.typeReferenceDirectives, ...tree.libReferenceDirectives]) {
      errors.push(`kernel ambient dependency: ${source} -> ${ref.fileName}`);
    }
    function visit(node) {
      if (ts.isIdentifier(node) && browser.has(node.text)) errors.push(`kernel browser global: ${source} -> ${node.text}`);
      if (ts.isElementAccessExpression(node) && node.expression.getText(tree) === 'globalThis' &&
        (!ts.isStringLiteralLike(node.argumentExpression) || browser.has(node.argumentExpression.text))) {
        errors.push(`kernel browser global: ${source} -> ${node.getText(tree)}`);
      }
      if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'URL') {
        inspectSpecifier(node.arguments?.[0]);
      }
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

module.exports = { checkKernelBoundary };

if (require.main === module) {
  const root = path.resolve(__dirname, '..');
  const { config } = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const files = ts.sys.readDirectory(path.join(root, 'src'), ['.ts', '.tsx'], [], ['**/*']);
  const checked = files.filter(f => kernel.test(path.relative(root, f).split(path.sep).join('/')));
  const errors = checkKernelBoundary(root, checked, parsed.options);
  console.log(JSON.stringify({ kernelFiles: checked.length, allowances: 0, errors }));
  if (!checked.length || errors.length || parsed.errors.length) process.exitCode = 1;
}
