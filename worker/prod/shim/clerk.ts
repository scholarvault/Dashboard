/**
 * auth(), currentUser() and clerkClient() for the ported routes. The signed-in user comes from the Worker's own
 * Clerk check. Account details come from Clerk when this Clerk instance knows the id; otherwise from user_profiles
 * (local dev runs as the admin's production id, which the test instance doesn't hold).
 */
import { createClerkClient } from "@clerk/backend";
import { scope } from "./context";

type Email = { emailAddress: string; verification: { status: string } };
type UserLike = { id: string; fullName: string | null; firstName: string | null; lastName: string | null; imageUrl: string | null; primaryEmailAddress: Email | null; emailAddresses: Email[]; publicMetadata: Record<string, unknown> };

export async function auth() {
  return { userId: scope().userId };
}

function fromProfile(id: string, p: { name?: string | null; email?: string | null } | null): UserLike | null {
  if (!p) return null;
  const email = p.email ? { emailAddress: p.email, verification: { status: "verified" } } : null;
  const [first, ...rest] = (p.name ?? "").split(" ");
  return { id, fullName: p.name ?? null, firstName: first || null, lastName: rest.join(" ") || null, imageUrl: null, primaryEmailAddress: email, emailAddresses: email ? [email] : [], publicMetadata: {} };
}

async function getUser(id: string): Promise<UserLike> {
  const s = scope();
  const key = s.env.CLERK_SECRET_KEY as string | undefined;
  if (key) {
    try {
      const u = await createClerkClient({ secretKey: key }).users.getUser(id);
      return u as unknown as UserLike;
    } catch {
      /* not in this instance: fall back to the profile */
    }
  }
  const p = await s.db.from("user_profiles").select("name,email").eq("clerk_id", id).maybeSingle();
  const u = fromProfile(id, p.data);
  if (!u) throw Object.assign(new Error("User not found"), { status: 404 });
  return u;
}

export async function currentUser(): Promise<UserLike | null> {
  const id = scope().userId;
  if (!id) return null;
  return getUser(id).catch(() => null);
}

export async function clerkClient() {
  return {
    users: {
      getUser,
      async getUserList({ emailAddress = [], limit = 10 }: { emailAddress?: string[]; limit?: number }) {
        const s = scope();
        const key = s.env.CLERK_SECRET_KEY as string | undefined;
        if (key) {
          try {
            const r = await createClerkClient({ secretKey: key }).users.getUserList({ emailAddress, limit });
            if (r.data.length) return r as unknown as { data: UserLike[] };
          } catch {
            /* fall through */
          }
        }
        const p = await s.db.from("user_profiles").select("clerk_id,name,email").in("email", emailAddress.map((e) => e.toLowerCase())).limit(limit);
        return { data: (p.data ?? []).map((x) => fromProfile(String(x.clerk_id), x)!).filter(Boolean) };
      },
    },
  };
}
