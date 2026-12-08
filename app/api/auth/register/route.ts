import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { hash } from "bcryptjs";
import * as crypto from "crypto";
import { getEndpointLimiter } from "@/lib/middleware-rate-limit";

const registerLimiter = getEndpointLimiter("POST /api/auth/register", { maxRequests: 3 });

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100).optional(),
  email: z
    .string()
    .trim()
    .email("Format email tidak valid")
    .transform((v) => v.toLowerCase()),
  password: z
    .string()
    .min(8, "Password minimal 8 karakter")
    .max(100, "Password maksimal 100 karakter"),
  phone: z.string().trim().max(25).optional(),
});

export async function POST(req: NextRequest) {
  const rateLimitResponse = registerLimiter(req);
  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data registrasi tidak valid" },
        { status: 400 }
      );
    }

    const { name, email, password, phone } = parsed.data;

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "Email sudah terdaftar" },
        { status: 400 }
      );
    }

    const hashedPassword = await hash(password, 12);
    const token = crypto.randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: name || null,
          email,
          password: hashedPassword,
          phone: phone || null,
          role: "USER",
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          createdAt: true,
        },
      });

      await tx.verificationToken.create({
        data: {
          identifier: email,
          token,
          expires,
        },
      });

      return created;
    });

    if (process.env.NODE_ENV !== "production") {
      console.log(`[AUTH] User registered: ${email}. Verification token: ${token}`);
    }

    return NextResponse.json(
      {
        message: "Registrasi berhasil. Silakan login.",
        user,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat registrasi" },
      { status: 500 }
    );
  }
}
