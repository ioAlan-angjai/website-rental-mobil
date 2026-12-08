import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getMidtransTransactionStatus } from "@/lib/payment-gateway";

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ error: "Silakan login terlebih dahulu" }, { status: 401 });
    }

    const body = await req.json().catch(() => null);
    const bookingId = body?.bookingId;
    const paymentType = body?.paymentType || "DP";
    const orderId = body?.orderId;

    if (!bookingId || !orderId || typeof orderId !== "string") {
      return NextResponse.json(
        { error: "bookingId dan orderId wajib diisi untuk verifikasi ke Midtrans" },
        { status: 400 }
      );
    }

    const booking = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: { car: true, payments: true },
    });

    if (!booking) {
      return NextResponse.json({ error: "Booking tidak ditemukan" }, { status: 404 });
    }

    const currentUserId = (session.user as { id?: string }).id;
    const isUserAdmin = (session.user as { role?: string }).role === "ADMIN";
    if (!isUserAdmin && (!booking.userId || booking.userId !== currentUserId)) {
      return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
    }

    // Verify directly with Midtrans server — never trust client-supplied result
    const midtransStatus = await getMidtransTransactionStatus(orderId);
    if (!midtransStatus.success) {
      return NextResponse.json(
        { error: midtransStatus.message || "Gagal memverifikasi transaksi ke Midtrans" },
        { status: 502 }
      );
    }

    const isPaid =
      midtransStatus.transactionStatus === "settlement" ||
      (midtransStatus.transactionStatus === "capture" && midtransStatus.fraudStatus === "accept");

    if (!isPaid) {
      return NextResponse.json(
        { error: `Status transaksi belum lunas (${midtransStatus.transactionStatus})` },
        { status: 400 }
      );
    }

    const paymentMethod = (midtransStatus.paymentType || "MIDTRANS").toUpperCase();
    const verifiedGross = Math.round(Number(midtransStatus.grossAmount || 0));

    if (paymentType === "DP") {
      if (verifiedGross !== booking.dpAmount) {
        return NextResponse.json({ error: "Nominal pembayaran DP tidak sesuai" }, { status: 400 });
      }
      if (booking.dpPaid) {
        return NextResponse.json({
          success: true,
          message: "Pembayaran DP sudah terverifikasi sebelumnya",
          booking: { id: booking.id, status: booking.status, dpPaid: booking.dpPaid },
        });
      }

      const updatedBooking = await prisma.$transaction(async (tx) => {
        const existingPayment = await tx.payment.findFirst({
          where: { bookingId: booking.id, type: "DP" },
        });

        if (existingPayment) {
          await tx.payment.update({
            where: { id: existingPayment.id },
            data: {
              status: "VERIFIED",
              method: paymentMethod,
              amount: booking.dpAmount,
              verifiedAt: new Date(),
              verifiedBy: "MIDTRANS_AUTO",
            },
          });
        } else {
          await tx.payment.create({
            data: {
              bookingId: booking.id,
              amount: booking.dpAmount,
              type: "DP",
              method: paymentMethod,
              status: "VERIFIED",
              verifiedAt: new Date(),
              verifiedBy: "MIDTRANS_AUTO",
            },
          });
        }

        const updated = await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: "DP_CONFIRMED",
            dpPaid: true,
            paymentMethod,
            paymentVerifiedAt: new Date(),
            paymentVerifiedBy: "MIDTRANS_AUTO",
          },
          select: { id: true, status: true, dpPaid: true, fullPaid: true },
        });

        if (booking.userId) {
          await tx.notification.create({
            data: {
              userId: booking.userId,
              title: "Pembayaran DP Berhasil Dikonfirmasi",
              message: `Pembayaran DP sebesar Rp ${booking.dpAmount.toLocaleString("id-ID")} untuk rental ${booking.car.name} telah berhasil diverifikasi oleh sistem.`,
              type: "PAYMENT_VERIFIED",
              link: `/riwayat-booking?id=${booking.id}`,
            },
          });
        }

        return updated;
      });

      return NextResponse.json({
        success: true,
        message: "Pembayaran DP berhasil dikonfirmasi",
        booking: updatedBooking,
      });
    }

    if (paymentType === "FULL_PAYMENT") {
      if (booking.fullPaid) {
        return NextResponse.json({
          success: true,
          message: "Pelunasan sudah terverifikasi sebelumnya",
          booking: { id: booking.id, status: booking.status, fullPaid: booking.fullPaid },
        });
      }

      const verifiedPayments = await prisma.payment.findMany({
        where: { bookingId, status: "VERIFIED" },
      });
      const totalVerified = verifiedPayments.reduce((s, p) => s + p.amount, 0);
      const totalBill =
        booking.totalPrice + (booking.penaltyAmount || 0) + (booking.extraCost || 0);
      const remainingAmount = Math.max(0, totalBill - totalVerified);
      const expectedAmount = remainingAmount > 0 ? remainingAmount : totalBill;

      if (verifiedGross !== expectedAmount) {
        return NextResponse.json({ error: "Nominal pelunasan tidak sesuai" }, { status: 400 });
      }

      const updatedBooking = await prisma.$transaction(async (tx) => {
        await tx.payment.create({
          data: {
            bookingId: booking.id,
            amount: expectedAmount,
            type: "FULL_PAYMENT",
            method: paymentMethod,
            status: "VERIFIED",
            verifiedAt: new Date(),
            verifiedBy: "MIDTRANS_AUTO",
          },
        });

        const updated = await tx.booking.update({
          where: { id: booking.id },
          data: {
            status: "COMPLETED",
            fullPaid: true,
            remainingAmount: 0,
            paymentVerifiedAt: new Date(),
            paymentVerifiedBy: "MIDTRANS_AUTO",
          },
          select: { id: true, status: true, dpPaid: true, fullPaid: true },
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
              message: `Pelunasan sewa mobil ${booking.car.name} telah lunas sepenuhnya. Terima kasih atas kepercayaan Anda!`,
              type: "RENTAL_COMPLETED",
              link: `/riwayat-booking?id=${booking.id}`,
            },
          });
        }

        return updated;
      });

      return NextResponse.json({
        success: true,
        message: "Pelunasan berhasil dikonfirmasi dan pesanan selesai",
        booking: updatedBooking,
      });
    }

    return NextResponse.json({ error: "Tipe pembayaran tidak valid" }, { status: 400 });
  } catch (error) {
    console.error("Payment confirm error:", error);
    return NextResponse.json({ error: "Gagal mengonfirmasi pembayaran" }, { status: 500 });
  }
}
