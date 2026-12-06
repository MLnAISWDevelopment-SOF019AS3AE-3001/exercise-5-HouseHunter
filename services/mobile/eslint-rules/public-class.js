const path = require("node:path");

module.exports = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      defaultExport: "Public classes must be default exported.",
      className: "A public class must have a PascalCase name matching its filename.",
      multiplePublic: "A file may contain only one public class.",
      internalUsage: "Additional classes must be internal and used only by the public class.",
    },
  },
  create(context) {
    const classes = [];
    const namedExports = new Set();
    let defaultName;

    function binding(node) {
      if (node.type === "ClassDeclaration") return node.id?.name;
      if (node.parent.type === "VariableDeclarator" && node.parent.id.type === "Identifier") {
        return node.parent.id.name;
      }
      return undefined;
    }

    function within(node, container) {
      return node.range[0] >= container.range[0] && node.range[1] <= container.range[1];
    }

    function moduleBinding(node) {
      const parent = node.type === "ClassExpression" && node.parent.type === "VariableDeclarator"
        ? node.parent.parent.parent
        : node.parent;
      return parent.type === "Program" || parent.type === "ExportNamedDeclaration" || parent.type === "ExportDefaultDeclaration";
    }

    return {
      ClassDeclaration(node) { classes.push(node); },
      ClassExpression(node) { classes.push(node); },
      ExportNamedDeclaration(node) {
        if (node.source) return;
        for (const specifier of node.specifiers) {
          if (specifier.exported.name === "default") defaultName = specifier.local.name;
          else namedExports.add(specifier.local.name);
        }
      },
      ExportDefaultDeclaration(node) {
        if (node.declaration.type === "Identifier") defaultName = node.declaration.name;
      },
      "Program:exit"() {
        const exported = classes.filter((node) => {
          const name = binding(node);
          const declaration = node.type === "ClassExpression" && node.parent.type === "VariableDeclarator"
            ? node.parent.parent.parent
            : node.parent;
          return declaration.type === "ExportDefaultDeclaration"
            || declaration.type === "ExportNamedDeclaration"
            || (moduleBinding(node) && name && (name === defaultName || namedExports.has(name)));
        });

        if (exported.length > 1) context.report({ node: exported[1], messageId: "multiplePublic" });
        for (const node of exported) {
          const name = binding(node) || node.id?.name;
          const isDefault = node.parent.type === "ExportDefaultDeclaration" || name === defaultName;
          if (!isDefault || namedExports.has(name)) context.report({ node, messageId: "defaultExport" });
          const filename = path.basename(context.filename, path.extname(context.filename));
          if (!name || !/^[A-Z][A-Za-z0-9]*$/.test(name) || filename !== name || (node.id && node.id.name !== name)) {
            context.report({ node, messageId: "className" });
          }
        }

        if (classes.length < 2) return;
        const publicClass = exported.length === 1 ? exported[0] : undefined;
        for (const node of classes) {
          if (node === publicClass || (publicClass && within(node, publicClass))) continue;
          const declaration = node.type === "ClassExpression" && node.parent.type === "VariableDeclarator"
            ? node.parent
            : node;
          const variables = context.sourceCode.getDeclaredVariables(declaration);
          const references = variables.flatMap((variable) => variable.references);
          if (!publicClass
            || !references.some(({ identifier }) => within(identifier, publicClass))
            || references.some(({ identifier }) => !within(identifier, publicClass) && !within(identifier, node))) {
            context.report({ node, messageId: "internalUsage" });
          }
        }
      },
    };
  },
};
