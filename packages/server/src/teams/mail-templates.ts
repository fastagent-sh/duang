import type { Role } from "./role";

export interface RenderedMail {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

const ROLE_LABEL: Record<Role, string> = {
  owner: "an owner",
  member: "a member",
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function layout(productName: string, body: string): string {
  const safeProduct = escapeHtml(productName);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeProduct}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f6f6f7;color:#111827;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;line-height:1.5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:10px;">
    <tr>
      <td style="padding:28px 32px;">
        <p style="margin:0 0 16px;font-size:14px;font-weight:600;color:#4b5563;">${safeProduct}</p>
        ${body}
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function invitationMail(input: {
  readonly productName: string;
  readonly teamName: string;
  readonly inviterName: string;
  readonly email: string;
  readonly role: Role;
  readonly link: string;
  readonly expiresInDays: number;
}): RenderedMail {
  const {
    productName,
    teamName,
    inviterName,
    email,
    role,
    link,
    expiresInDays,
  } = input;
  const roleLabel = ROLE_LABEL[role];
  const subject = `Join ${teamName} on ${productName}`;
  const text = [
    `${inviterName} invited you to join ${teamName} on ${productName} as ${roleLabel}.`,
    "",
    `Sign in or create an account with ${email}, then open the link below to accept:`,
    link,
    "",
    `This invitation expires in ${expiresInDays} days.`,
  ].join("\n");

  const safeTeam = escapeHtml(teamName);
  const safeInviter = escapeHtml(inviterName);
  const safeEmail = escapeHtml(email);
  const safeLink = escapeHtml(link);
  const safeProduct = escapeHtml(productName);
  const html = layout(
    productName,
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">Join ${safeTeam}</h1>
<p style="margin:0 0 16px;font-size:15px;color:#374151;">${safeInviter} invited you to join <strong>${safeTeam}</strong> on ${safeProduct} as ${roleLabel}.</p>
<p style="margin:0 0 20px;font-size:14px;color:#4b5563;">Sign in or create an account with <strong>${safeEmail}</strong> to accept this invitation.</p>
<p style="margin:0 0 24px;">
  <a href="${safeLink}" style="display:inline-block;padding:10px 18px;background-color:#111827;color:#ffffff;text-decoration:none;border-radius:6px;font-size:14px;font-weight:600;">Accept invitation</a>
</p>
<p style="margin:0 0 8px;font-size:12px;color:#6b7280;">If the button does not work, copy and open this link:</p>
<p style="margin:0 0 16px;font-size:12px;word-break:break-all;color:#374151;">${safeLink}</p>
<p style="margin:0;font-size:12px;color:#6b7280;">This invitation expires in ${expiresInDays} days.</p>`,
  );

  return { subject, text, html };
}

export function signInCodeMail(input: {
  readonly productName: string;
  readonly otp: string;
  readonly expiresInMinutes: number;
}): RenderedMail {
  const { productName, otp, expiresInMinutes } = input;
  const subject = `Your ${productName} sign-in code`;
  const text = [
    `Your ${productName} sign-in code is ${otp}.`,
    "",
    `It expires in ${expiresInMinutes} minutes. If you did not request it, ignore this message.`,
  ].join("\n");

  const safeOtp = escapeHtml(otp);
  const html = layout(
    productName,
    `<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">Your sign-in code</h1>
<p style="margin:0 0 16px;font-size:15px;color:#374151;">Enter this code to continue:</p>
<p style="margin:0 0 20px;padding:12px 16px;background-color:#f3f4f6;border-radius:6px;font-size:24px;font-weight:700;letter-spacing:4px;text-align:center;color:#111827;">${safeOtp}</p>
<p style="margin:0;font-size:12px;color:#6b7280;">This code expires in ${expiresInMinutes} minutes. If you did not request it, you can ignore this message.</p>`,
  );

  return { subject, text, html };
}
