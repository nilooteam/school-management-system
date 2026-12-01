import { db } from "@/lib/db";
export { bytesToBase64Url, decodeBase64Url, sha256Base64Url, validOpaquePayload, verifyEd25519Proof } from "@/lib/e2ee-crypto";

export type E2EEActor = {
  id: string;
  role: string;
  schoolId: string | null;
};

/** Mirrors the current school messaging policy; it does not grant message-content access. */
export async function canE2EEUsersCommunicate(actor: E2EEActor, recipientId: string): Promise<boolean> {
  if (actor.id === recipientId) return false;
  const recipient = await db.user.findUnique({
    where: { id: recipientId },
    select: { id: true, role: true, schoolId: true, isActive: true },
  });
  if (!recipient?.isActive) return false;

  if (actor.role === "SUPER_ADMIN" || actor.role === "ADMIN") return true;
  if (!actor.schoolId || recipient.schoolId !== actor.schoolId) return false;
  if (actor.role === "STUDENT" && recipient.role === "STUDENT") return false;

  if (actor.role === "PARENT" && recipient.role === "STUDENT") {
    const link = await db.studentParent.findFirst({
      where: { parentUserId: actor.id, student: { userId: recipient.id } },
      select: { id: true },
    });
    return Boolean(link);
  }

  if (actor.role === "STUDENT" && recipient.role === "PARENT") {
    const link = await db.studentParent.findFirst({
      where: { parentUserId: recipient.id, student: { userId: actor.id } },
      select: { id: true },
    });
    return Boolean(link);
  }

  return true;
}
