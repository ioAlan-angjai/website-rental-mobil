import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { verifyMidtransSignature } from "@/lib/payment-gateway";

function matchesExactOrderId(rejectReason: string | null, orderId: string): boolean {
  if (!rejectReason) return false;
  const marker = `ORDER_ID:${orderId}`;
  return (
    rejectReason === marker ||
    rejectReason.startsWith(`${marker}|`) ||
    rejectReason.startsWith(`${marker} `)
  );
}

export async function POST(req: NextRequest) {
  try {
    const notification = await req.json().catch(() => null);
    if (!notification || typeof notification !== "object") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const orderId = String(notification.order_id || "");
    const statusCode = String(notification.status_code || "");
    const grossAmount = String(notification.gross_amount || "");
    const signatureKey = String(notification.signature_key || "");
    const transactionStatus = String(notification.transaction_status || "");
    const fraudStatus = String(notification.fraud_status || "");
    const currency = notification.currency ? String(notification.currency) : "IDR";
    const paymentMethod = String(notification.payment_type || "MIDTRANS");

    const serverKey = process.env.MIDTRANS_SERVER_KEY || "";

    // Fail-closed signature verification: never bypass when serverKey is missing or mock
    if (!serverKey || serverKey.startsWith("mock-")) {
      console.error("Midtrans webhook rejected: MIDTRANS_SERVER_KEY is not configured for production verification");
      return NextResponse.json({ error: "Webhook verification unavailable" }, { status: 503 });
    }

    const isValid = verifyMidtransSignature(
      orderId,
      statusCode,
      grossAmount,
      serverKey,
      signatureKey
    );

    if (!isValid) {
      console.error("Invalid Midtrans signature for order:", orderId);
      return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
    }

    const candidates = await prisma.payment.findMany({
      where: {
        rejectReason: { contains: `ORDER_ID:${orderId}` },
      },
      include: {
        booking: {
          include: { car: true, user: true },
        },
      },
    });

    const payment = candidates.find((p) => matchesExactOrderId(p.rejectReason, orderId));

    if (!payment) {
      console.warn("No payment record found matching orderId:", orderId);
      return NextResponse.json({ message: "Payment record not found, ignored" });
    }

    const booking = payment.booking;
    const isSuccess =
      transactionStatus === "settlement" ||
      (transactionStatus === "capture" && fraudStatus === "accept");
    const isFailure =
      transactionStatus === "deny" ||
      transactionStatus === "cancel" ||
      transactionStatus === "expire";

    if (isSuccess) {
      // Idempotency guard: ignore duplicate settlement webhooks
      if (payment.status === "VERIFIED") {
        return NextResponse.json({ success: true, message: "Already verified" });
      }

      // Verify amount & currency match expected payment record
      const parsedAmount = Math.round(Number(grossAmount));
      if (!Number.isFinite(parsedAmount) || parsedAmount !== payment.amount || currency !== "IDR") {
        console.error("Midtrans amount/currency mismatch:", {
          orderId,
          expected: payment.amount,
          received: grossAmount,
          currency,
        });
        return NextResponse.json({ error: "Amount or currency mismatch" }, { status: 400 });
      }

      await prisma.$transaction(async (tx) => {
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: "VERIFIED",
            method: paymentMethod.toUpperCase(),
            verifiedAt: new Date(),
            verifiedBy: "MIDTRANS_AUTO",
          },
        });

        if (payment.type === "DP") {
          if (booking.status === "PENDING" || booking.status === "WAITING_DP") {
            await tx.booking.update({
              where: { id: booking.id },
              data: {
                status: "DP_CONFIRMED",
                dpPaid: true,
                paymentMethod: paymentMethod.toUpperCase(),
                paymentVerifiedAt: new Date(),
                paymentVerifiedBy: "MIDTRANS_AUTO",
              },
            });
          }

          if (booking.userId) {
            await tx.notification.create({
              data: {
                userId: booking.userId,
                title: "Pembayaran DP Berhasil Dikonfirmasi",
                message: `Pembayaran DP untuk sewa mobil ${booking.car.name} telah berhasil diverifikasi otomatis oleh sistem.`,
                type: "PAYMENT_VERIFIED",
                link: `/riwayat-booking?id=${booking.id}`,
              },
            });
          }
        } else if (payment.type === "FULL_PAYMENT") {
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              status: "COMPLETED",
              fullPaid: true,
              remainingAmount: 0,
              paymentVerifiedAt: new Date(),
              paymentVerifiedBy: "MIDTRANS_AUTO",
            },
          });

          const otherActiveBookings = await tx.booking.count({
            where: {
              carId: booking.carId,
              id: { not: booking.id },
              status: { in: ["PENDING", "WAITING_DP", "DP_CONFIRMED", "IN_PROGRESS", "WAITING_RETURN", "WAITING_PAYMENT"] },
            },
          });

          if (otherActiveBookings === 0 && booking.car.status !== "MAINTENANCE") {
            await tx.car.update({
              where: { id: booking.carId },
              data: { status: "AVAILABLE" },
            });
          }

          if (booking.userId) {
            await tx.notification.create({
              data: {
                userId: booking.userId,
                title: "Pelunasan Diterima & Sewa Selesai",
                message: `Pelunasan sewa mobil ${booking.car.name} telah lunas. Terima kasih telah mempercayai kami!`,
                type: "RENTAL_COMPLETED",
                link: `/riwayat-booking?id=${booking.id}`,
              },
            });
          }
        }
      });
    } else if (isFailure) {
      // Never overwrite an already VERIFIED payment on late expire/cancel webhook
      if (payment.status === "PENDING") {
        await prisma.payment.update({
          where: { id: payment.id },
          data: {
            status: "REJECTED",
            rejectReason: `ORDER_ID:${orderId}|FAILED:${transactionStatus}`,
          },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Midtrans webhook error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
