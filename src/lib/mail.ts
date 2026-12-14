import nodemailer from "nodemailer";
export async function inviteEmail(to: string, name: string) {
  const url = process.env.PROJECTOS_SMTP_URL,
    from = process.env.PROJECTOS_SMTP_FROM,
    base = process.env.PROJECTOS_PUBLIC_URL;
  if (!url || !from || !base) return false;
  try {
    const transport = nodemailer.createTransport(url, { disableFileAccess: true, disableUrlAccess: true });
    const info = await transport.sendMail({
      to,
      from,
      subject: "ProjectOS · Project invitation",
      text:
        "You have been invited to " +
        name +
        ". Sign in with this email to review the invitation: " +
        new URL("/#account", base).href,
    });
    return !!info.accepted.length;
  } catch {
    return false;
  }
}
