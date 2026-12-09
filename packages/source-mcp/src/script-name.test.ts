import { describe, expect, it } from "vitest";
import { identifierFrom, scriptNameFor } from "./script-name.js";

describe("scriptNameFor", () => {
  it("puts the tool under the namespace", () => {
    expect(scriptNameFor("crm", "listCustomers")).toBe("crm.listCustomers");
    expect(scriptNameFor("crm", "list_customers")).toBe("crm.list_customers");
  });

  it("turns names that are not identifiers into camel case", () => {
    expect(scriptNameFor("github", "create-issue")).toBe("github.createIssue");
    expect(scriptNameFor("github", "search code")).toBe("github.searchCode");
    expect(scriptNameFor("files", "2fa-reset")).toBe("files._2faReset");
  });

  it("nests on dots and slashes", () => {
    expect(scriptNameFor("github", "issues.create")).toBe("github.issues.create");
    expect(scriptNameFor("github", "issues/add-comment")).toBe("github.issues.addComment");
  });

  it("refuses a name with nothing to keep", () => {
    expect(() => scriptNameFor("github", "---")).toThrow(/Cannot make a JavaScript name/);
  });

  it("makes a namespace from a server's display name", () => {
    expect(identifierFrom("Acme CRM (v2)")).toBe("AcmeCRMV2");
  });
});
