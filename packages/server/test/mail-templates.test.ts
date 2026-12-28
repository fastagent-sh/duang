import { expect, test } from "vitest";
import { invitationMail, signInCodeMail } from "../src/teams/mail-templates";

test("invitation mail escapes HTML in team and inviter names and uses the product name", () => {
  const rendered = invitationMail({
    productName: "duang cloud",
    teamName: 'Acme <script>alert("x")</script> & Co',
    inviterName: "Alice <b>Owner</b>",
    email: "bob@example.test",
    role: "owner",
    link: "https://console.example.test/invitations/inv_123",
    expiresInDays: 7,
  });

  expect(rendered.subject).toBe(
    'Join Acme <script>alert("x")</script> & Co on duang cloud',
  );
  expect(rendered.text).toContain("duang cloud");
  expect(rendered.text).toContain("Sign in or create an account");
  expect(rendered.text).toContain(
    "https://console.example.test/invitations/inv_123",
  );
  expect(rendered.html).not.toContain("<script>");
  expect(rendered.html).not.toContain("<b>Owner</b>");
  expect(rendered.html).toContain(
    "Acme &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; Co",
  );
  expect(rendered.html).toContain("Alice &lt;b&gt;Owner&lt;/b&gt;");
  expect(rendered.html).toContain(
    'href="https://console.example.test/invitations/inv_123"',
  );
});

test("sign-in code mail includes the product name and code in both text and HTML", () => {
  const rendered = signInCodeMail({
    productName: "duang cloud",
    otp: "654321",
    expiresInMinutes: 5,
  });

  expect(rendered.subject).toBe("Your duang cloud sign-in code");
  expect(rendered.text).toContain("654321");
  expect(rendered.text).toContain("duang cloud");
  expect(rendered.html).toContain("654321");
  expect(rendered.html).toContain("duang cloud");
});
