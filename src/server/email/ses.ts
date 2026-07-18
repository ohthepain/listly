import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";

const region = process.env.AWS_REGION || "eu-central-1";
let client: SESClient | null = null;

function getClient(): SESClient {
  if (!client) client = new SESClient({ region });
  return client;
}

const appName = () => process.env.EMAIL_APP_NAME || "Listly.live";

export async function sendTransactionalEmail(args: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const from = process.env.AWS_SES_FROM_EMAIL;
  if (!from) {
    if (process.env.NODE_ENV === "development") {
      console.info("[email] AWS_SES_FROM_EMAIL not set — would send to", args.to, "—", args.subject);
      console.info(args.text);
    }
    return;
  }
  await getClient().send(
    new SendEmailCommand({
      Source: from,
      Destination: { ToAddresses: [args.to] },
      Message: {
        Subject: { Data: args.subject, Charset: "UTF-8" },
        Body: {
          Text: { Data: args.text, Charset: "UTF-8" },
          Html: { Data: args.html, Charset: "UTF-8" },
        },
      },
    }),
  );
}

function emailWrap(bodyHtml: string) {
  return `<!DOCTYPE html><html><body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #222;">
  <p>${bodyHtml}</p>
  <p style="color: #666; font-size: 12px;">— ${appName()}</p>
  </body></html>`;
}

export async function sendMagicLinkEmail(to: string, url: string) {
  const name = appName();
  await sendTransactionalEmail({
    to,
    subject: `Sign in to ${name}`,
    text: `Click the link to sign in: ${url}`,
    html: emailWrap(`Sign in to <strong>${name}</strong> — <a href="${url}">click here</a>.`),
  });
}

export async function sendPasswordResetEmail(to: string, url: string) {
  const name = appName();
  await sendTransactionalEmail({
    to,
    subject: `Reset your ${name} password`,
    text: `Reset password: ${url}`,
    html: emailWrap(`Reset your <strong>${name}</strong> password — <a href="${url}">set a new password</a>.`),
  });
}

export async function sendVerifyEmailEmail(to: string, url: string) {
  const name = appName();
  await sendTransactionalEmail({
    to,
    subject: `Verify your email for ${name}`,
    text: `Verify: ${url}`,
    html: emailWrap(`Verify your email for <strong>${name}</strong> — <a href="${url}">verify</a>.`),
  });
}
