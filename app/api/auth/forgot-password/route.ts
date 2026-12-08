import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import * as crypto from "crypto";
import { getEndpointLimiter } from "@/lib/middleware-rate-limit";

const forgotPasswordLimiter = getEndpointLimiter("POST /api/auth/forgot-password", {
  maxRequests: 5,
});

const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Format email tidak valid")
    .transform((v) => v.toLowerCase()),
});

export async function POST(req: NextRequest) {
  const rateLimitResponse = forgotPasswordLimiter(req);
  if (rateLimitResponse) return rateLimitResponse;

  try {
    const body = await req.json().catch(() => null);
    const parsed = forgotPasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Email tidak valid" },
        { status: 400 }
      );
    }

    const { email } = parsed.data;
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    // Always return generic 200 to prevent user email enumeration
    if (!user) {
      return NextResponse.json({
        success: true,
        message: "Instruksi reset password telah dikirim jika email terdaftar.",
      });
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 30 * 60 * 1000);

    await prisma.$transaction([
      prisma.passwordResetToken.updateMany({
        where: { email, used: false },
        data: { used: true },
      }),
      prisma.passwordResetToken.create({
        data: { email, token, expires },
      }),
    ]);

    if (process.env.NODE_ENV !== "production") {
      console.log(`[AUTH] Password reset requested for ${email}. Token: ${token}`);
    }

    return NextResponse.json({
      success: true,
      message: "Instruksi reset password telah dikirim jika email terdaftar.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json({ error: "Terjadi kesalahan pada server" }, { status: 500 });
  }
}
