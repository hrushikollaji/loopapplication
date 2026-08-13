import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const workspace = await prisma.workspace.upsert({
    where: { slug: "demo" },
    update: {},
    create: { name: "Demo Workspace", slug: "demo" },
  });

  const passwordHash = await bcrypt.hash("password123", 10);

  const roles: { email: string; name: string; role: Role }[] = [
    { email: "admin@loop.dev", name: "Admin User", role: "ADMIN" },
    { email: "analyst@loop.dev", name: "Analyst User", role: "ANALYST" },
    { email: "viewer@loop.dev", name: "Viewer User", role: "VIEWER" },
  ];

  for (const r of roles) {
    const user = await prisma.user.upsert({
      where: { email: r.email },
      update: {},
      create: { email: r.email, name: r.name, passwordHash },
    });
    await prisma.membership.upsert({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: user.id } },
      update: { role: r.role },
      create: { workspaceId: workspace.id, userId: user.id, role: r.role },
    });
  }

  console.log("Seeded workspace 'demo' with admin/analyst/viewer users (password: password123)");
}

main().finally(() => prisma.$disconnect());
