// Enforce repository hygiene without regex-parsing imports or modifying source.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { checkKernelBoundary } = require('./check-kernel-boundary.cjs');

const defaultRoot = path.resolve(__dirname, '..');

function checkHygiene(root = defaultRoot) {
  root = path.resolve(root);
  const src = path.join(root, 'src');
  const entry = path.join(src, 'main.ts');
  const headlessEntry = path.join(src, 'sim-core', 'HeadlessReplay.ts');
  const labEntry = path.join(src, 'ui', 'CollapseViewer.ts');
  const checkpointEntry = path.join(src, 'game', 'SimulationCheckpoint.ts');
  const maxWidth = 120;
  const maxLines = 450;
  const label = (file) => path.relative(root, file).split(path.sep).join('/');
  const files = ts.sys
    .readDirectory(src, ['.ts'])
    .map((p) => path.resolve(p))
    .sort();
  const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
  const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root);
  if (parsed.errors.length)
    throw new Error(
      parsed.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, '\n')).join('\n'),
    );

  const limits = [];
  let longestCode = 0;
  let largest = { file: '', lines: 0 };

  function inspectFile(file) {
    const source = fs.readFileSync(file, 'utf8');
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);

    // Only exempt the text of a standalone long literal part and actual comments.
    // Keep surrounding code (including expressions inside template strings) measurable.
    const spans = [];
    const mark = (pos, end) => spans.push([pos, end]);
    function inspect(node) {
      const children = node.getChildren(tree);
      if (children.length) return children.forEach(inspect);
      for (const comment of ts.getLeadingCommentRanges(source, node.pos) || []) {
        mark(comment.pos, comment.end);
      }
      for (const comment of ts.getTrailingCommentRanges(source, node.end) || []) {
        mark(comment.pos, comment.end);
      }
      if (ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node)) {
        const start = node.getStart(tree);
        if (node.end - start >= 80) mark(start, node.end);
      }
    }
    inspect(tree);
    const exempt = new Uint8Array(source.length);
    for (const [a, b] of spans) exempt.fill(1, a, b);

    const lines = source.split(/\r?\n/);
    if (lines.at(-1) === '') lines.pop();
    if (lines.length > largest.lines) largest = { file: label(file), lines: lines.length };
    if (lines.length > maxLines) limits.push(`${label(file)}: ${lines.length} lines (max ${maxLines})`);
    if (file === path.join(src, 'game', 'GameApp.ts') && lines.length > 120) {
      limits.push(`${label(file)}: composition root must fit in 120 lines`);
    }
    const starts = tree.getLineStarts();
    lines.forEach((line, index) => {
      let code = '';
      for (let col = 0; col < line.length; col++) {
        if (!exempt[starts[index] + col]) code += line[col];
      }
      const width = [...code.trimEnd()].length;
      longestCode = Math.max(longestCode, width);
      if (width > maxWidth)
        limits.push(`${label(file)}:${index + 1}: ${width} code columns (max ${maxWidth})`);
    });
  }
  files.forEach(inspectFile);
  limits.push(...checkKernelBoundary(root, files, parsed.options));

  // Let TypeScript resolve static/dynamic imports, re-exports, type-only edges, aliases,
  // triple-slash references and extensionless/index paths using the application's options.
  // Main game, standalone collapse lab and Node replay are supported program entry points.
  const ambient = parsed.fileNames.filter((file) => file.endsWith('.d.ts'));
  const roots = fs.existsSync(headlessEntry) ? [entry, headlessEntry] : [entry];
  const labPage = path.join(root, 'collapse.html');
  if (fs.existsSync(labPage) && fs.readFileSync(labPage, 'utf8').includes('src="./src/ui/CollapseViewer.ts"')) {
    if (fs.existsSync(labEntry)) roots.push(labEntry);
    else limits.push('collapse.html: missing CollapseViewer.ts entry');
  }
  if (fs.existsSync(checkpointEntry)) roots.push(checkpointEntry);
  const program = ts.createProgram([...roots, ...ambient], parsed.options);
  const reachable = new Set(program.getSourceFiles().map((sf) => path.resolve(sf.fileName)));
  for (const file of files)
    if (!reachable.has(file)) limits.push(`unreachable from src/main.ts: ${label(file)}`);

  return {
    fileCount: files.length,
    largest,
    longestCode,
    unreachable: files.filter((f) => !reachable.has(f)).length,
    limits,
  };
}

module.exports = { checkHygiene };
if (require.main === module) {
  const { fileCount, largest, longestCode, unreachable, limits } = checkHygiene();
  console.log(
    `Hygiene: ${fileCount} files; largest ${largest.file} (${largest.lines} lines); ` +
      `longest code line ${longestCode} columns; ${unreachable} unreachable.`,
  );
  if (limits.length) {
    for (const problem of limits) console.error(problem);
    process.exitCode = 1;
  }
}
