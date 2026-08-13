import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const SignupSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(120),
  workspaceName: z.string().min(2).max(80),
});

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

async function uniqueSlug(name: string) {
  const base = slugify(name) || "workspace";
  let slug = base;
  let suffix = 2;

  while (await prisma.workspace.findUnique({ where: { slug } })) {
    slug = `${base.slice(0, 35)}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = SignupSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });

  const passwordHash = await bcrypt.hash(parsed.data.password, 10);
  const slug = await uniqueSlug(parsed.data.workspaceName);

  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email,
      passwordHash,
      memberships: {
        create: {
          role: "ADMIN",
          workspace: {
            create: {
              name: parsed.data.workspaceName,
              slug,
            },
          },
        },
      },
    },
    select: { id: true, email: true },
  });

  return NextResponse.json({ user }, { status: 201 });
}
