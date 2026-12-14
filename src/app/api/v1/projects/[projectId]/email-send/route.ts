import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { trackProjectResponse } from "@/lib/project-api-telemetry";

type Context = { params: Promise<{ projectId: string }> };
const attemptedAt: number[] = [];

function smtpConfig() {
  if (!process.env.PROJECTOS_SMTP_URL || !process.env.PROJECTOS_SMTP_FROM) return null;
  try {
    const url = new URL(process.env.PROJECTOS_SMTP_URL);
    if (!["smtp:", "smtps:"].includes(url.protocol) || !url.hostname) return null;
    return { url, from: process.env.PROJECTOS_SMTP_FROM };
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest, { params }: Context) {
  const { projectId } = await params;
  const auth = await requireUser(req, "manage_alerts", { projectId, human: true });
  if (auth.error) return auth.error;

  if (!(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }
  return NextResponse.json({ configured: Boolean(smtpConfig()) });
}

export async function POST(req: NextRequest, { params }: Context) {
  return trackProjectResponse(req, async () => {
    try {
      const { projectId } = await params;
      const auth = await requireUser(req, "manage_alerts", { projectId, human: true });
      if (auth.error) return auth.error;

      if (!(await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } }))) {
        return NextResponse.json({ error: "Project not found." }, { status: 404 });
      }
      const config = smtpConfig();
      if (!config) return NextResponse.json({ error: "SMTP is not configured." }, { status: 503 });
      const { to, subject, text } = (await req.json()) ?? {};
      if (
        typeof to !== "string" ||
        to.length > 254 ||
        !/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to) ||
        typeof subject !== "string" ||
        !subject.trim() ||
        subject.length > 160 ||
        /[\r\n]/.test(subject) ||
        typeof text !== "string" ||
        !text.trim() ||
        text.length > 8_000
      ) {
        return NextResponse.json(
          { error: "A valid email address, subject and message are required." },
          { status: 400 },
        );
      }

      const now = Date.now();
      while (attemptedAt[0] < now - 60_000) attemptedAt.shift();
      if (attemptedAt.length >= 10) return NextResponse.json({ error: "Email rate limit reached." }, { status: 429 });
      attemptedAt.push(now);

      const { url, from } = config;
      const secure = url.protocol === "smtps:";
      const transporter = nodemailer.createTransport({
        host: url.hostname,
        port: Number(url.port) || (secure ? 465 : 587),
        secure,
        requireTLS: !secure && !["127.0.0.1", "localhost"].includes(url.hostname),
        auth: url.username
          ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) }
          : undefined,
        connectionTimeout: 5_000,
        greetingTimeout: 5_000,
        socketTimeout: 10_000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      const info = await transporter.sendMail({ from, to, subject, text });
      if (!info.accepted.length)
        return NextResponse.json({ error: "The SMTP server rejected the message." }, { status: 502 });
      return NextResponse.json({ success: true });
    } catch (error) {
      if (error instanceof SyntaxError) return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
      return NextResponse.json({ error: "The SMTP server could not accept the message." }, { status: 502 });
    }
  });
}
