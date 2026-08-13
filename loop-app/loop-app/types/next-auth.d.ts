import { Role } from "@prisma/client";
import "next-auth";
import "next-auth/jwt";

interface MembershipClaim {
  workspaceId: string;
  role: Role;
}

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      memberships: MembershipClaim[];
    };
  }
  interface User {
    id: string;
    // Optional here deliberately: @auth/prisma-adapter's built-in AdapterUser methods
    // don't know about this field, so requiring it breaks NextAuthOptions.adapter's
    // type. authorize() below still populates it; Session/JWT (where we actually read
    // it) keep it required.
    memberships?: MembershipClaim[];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    uid: string;
    memberships: MembershipClaim[];
  }
}
