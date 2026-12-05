import { describe, expect, it } from "vitest";

import { htmlToText } from "./html";

describe("htmlToText", () => {
  it("decodes Greenhouse-style escaped HTML into plain text", () => {
    const text = htmlToText("&lt;p&gt;Build &amp;amp; ship&lt;/p&gt;&lt;ul&gt;&lt;li&gt;APIs&lt;/li&gt;&lt;/ul&gt;");
    expect(text).toContain("Build & ship");
    expect(text).toContain("APIs");
    expect(text).not.toContain("<p>");
  });

  it("drops scripts and collapses blank lines", () => {
    const text = htmlToText("<style>body{}</style><p>Hello</p><script>alert(1)</script><p>There</p>");
    expect(text).toBe("Hello\nThere");
    expect(text).not.toContain("alert");
  });
});
