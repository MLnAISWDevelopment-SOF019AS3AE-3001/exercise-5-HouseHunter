const { expect, test } = require("bun:test");
const { ESLint, Linter } = require("eslint");
const path = require("node:path");
const publicClass = require("./public-class");

function messages(code, filename = "Widget.js") {
  const linter = new Linter();
  return linter.verify(code, {
    languageOptions: { ecmaVersion: 2022, sourceType: "module" },
    plugins: { mobile: { rules: { "public-class": publicClass } } },
    rules: { "mobile/public-class": "error" },
  }, { filename }).map((message) => message.messageId);
}

test("accepts a default-exported class and its private helper", () => {
  expect(messages("class Helper {} export default class Widget { create() { return new Helper(); } }")).toEqual([]);
  expect(messages("class Widget {} export default Widget;")).toEqual([]);
  expect(messages("const Widget = class {}; export default Widget;")).toEqual([]);
  expect(messages("class Widget { create() { class Helper {} return new Helper(); } } export default Widget;")).toEqual([]);
});

test("rejects named exports, multiple public classes, and mismatched filenames", () => {
  expect(messages("export class Widget {}")).toContain("defaultExport");
  expect(messages("class Widget {} export { Widget };")).toContain("defaultExport");
  expect(messages("export default class Widget {} export class Other {}")).toContain("multiplePublic");
  expect(messages("export default class Widget {}", "widget.js")).toContain("className");
  expect(messages("export default class {}")).toContain("className");
  expect(messages("export const Widget = class {};")).toContain("defaultExport");
  expect(messages("const Widget = class Other {}; export default Widget;")).toContain("className");
});

test("the mobile ESLint configuration checks TypeScript classes", async () => {
  const cwd = path.resolve(__dirname, "..");
  const eslint = new ESLint({ cwd, overrideConfigFile: path.join(cwd, "eslint.config.js") });
  const [result] = await eslint.lintText("export class Widget { value: number = 1; }", {
    filePath: "src/Widget.ts",
  });
  expect(result.messages.some((message) => message.ruleId === "mobile/public-class" && message.messageId === "defaultExport")).toBe(true);
});

test("rejects extra classes used outside the public class", () => {
  expect(messages("class Helper {} export default class Widget {} new Helper();")).toContain("internalUsage");
  expect(messages("class First {} class Second {}")).toContain("internalUsage");
  expect(messages("class Helper {} export default class Widget {}")).toContain("internalUsage");
  expect(messages("class Helper {} export default class Widget { create() { return new Helper(); } } new Helper();")).toContain("internalUsage");
});
