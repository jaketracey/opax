import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const source = join(__dirname, '../src');
function files(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory()
      ? files(path)
      : path.endsWith('.tsx')
        ? [path]
        : [];
  });
}

test('every native stack, including the Filters re-export, uses the shared scroll-bar screen layout', () => {
  const stacks: string[] = [];
  const missing: string[] = [];
  for (const path of files(source)) {
    const file = ts.createSourceFile(
      path,
      readFileSync(path, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    function visit(node: ts.Node) {
      if (
        (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
        node.tagName.getText(file) === 'Stack'
      ) {
        stacks.push(relative(source, path));
        const layout = node.attributes.properties.find(
          (attribute) =>
            ts.isJsxAttribute(attribute) &&
            attribute.name.getText(file) === 'screenLayout',
        );
        if (
          !layout ||
          !/\{(?:scrollBarsLayout|titlePinLayout)\}/.test(layout.getText(file))
        )
          missing.push(relative(source, path));
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
  }
  expect(stacks.length).toBeGreaterThanOrEqual(10);
  expect(missing).toEqual([]);
});
