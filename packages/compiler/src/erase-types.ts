import type { Diagnostic } from "@forceps/lockgate-core";
import { blankSourceFile } from "ts-blank-space";
import ts from "typescript";

export interface Erased {
  /** The same text with every type replaced by spaces, so no character moves. */
  javascript: string;
  /** TypeScript syntax that produces code and so cannot be erased. */
  unsupported: Diagnostic[];
}

export function eraseTypes(file: ts.SourceFile): Erased {
  const unsupported: Diagnostic[] = [];
  const javascript = blankSourceFile(file, (node) => {
    unsupported.push({
      line: file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1,
      message: adviceFor(node),
    });
  });
  return { javascript, unsupported };
}

function adviceFor(node: ts.Node): string {
  switch (node.kind) {
    case ts.SyntaxKind.EnumDeclaration:
      return "Enums are not supported. Use a union of string literals or a plain object.";
    case ts.SyntaxKind.ModuleDeclaration:
      return "Namespaces are not supported. Use plain objects and functions.";
    case ts.SyntaxKind.TypeAssertionExpression:
      return "Angle-bracket type assertions are not supported. Write `value as Type`.";
    case ts.SyntaxKind.PrivateKeyword:
    case ts.SyntaxKind.ProtectedKeyword:
    case ts.SyntaxKind.PublicKeyword:
    case ts.SyntaxKind.ReadonlyKeyword:
      return "Constructor parameter properties are not supported. Declare the field and assign it in the constructor.";
    default:
      return "This TypeScript syntax is not supported because it is more than a type annotation.";
  }
}
