import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { hash } from "bcryptjs";
import { getEndpointLimiter } from "@/lib/middleware-rate-limit";

const resetPasswordLimiter = getEndpointLimiter("POST /api/auth/reset-password", {
  maxRequests: 5,
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(1, "Token wajib diisi"),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter")
    .max(100, "Password maksimal 100 karakter"),
});

export async function POST(req: NextRequest) {
  const rateLimitResponse = resetPasswordLimiter(req);
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const body = await req.json().catch(() => null);
    const parsed = resetPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Token dan password tidak valid" },
        { status: 400 }
      );
    }

    const { token, password } = parsed.data;
    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { token },
    });

    if (!resetToken || resetToken.used || resetToken.expires < new Date()) {
      return NextResponse.json({ error: "Token tidak valid atau kadaluwarsa" }, { status: 400 });
    }

    const hashedPassword = await hash(password, 12);

    // Atomic TOCTOU-safe token consumption
    const consumed = await prisma.$transaction(async (tx) => {
      const updated = await tx.passwordResetToken.updateMany({
        where: {
          id: resetToken.id,
          used: false,
          expires: { gt: new Date() },
        },
        data: { used: true },
      });

      if (updated.count === 0) {
        return false;
      }

      await tx.user.update({
        where: { email: resetToken.email },
        data: { password: hashedPassword },
      });

      return true;
    });

    if (!consumed) {
      return NextResponse.json({ error: "Token sudah digunakan atau kadaluwarsa" }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: "Password berhasil direset" });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
