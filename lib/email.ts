import { Resend } from 'resend';

function isConfiguredResendKey(key: string | undefined): key is string {
  if (!key) return false;
  const trimmed = key.trim();
  if (trimmed.length < 16) return false;
  if (
    trimmed.startsWith('your_') ||
    trimmed.startsWith('demo') ||
    trimmed.startsWith('mock') ||
    trimmed.includes('placeholder')
  ) {
    return false;
  }
  return true;
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name?: string | null;
  resetUrl: string;
}): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!isConfiguredResendKey(apiKey)) {
    return {
      sent: false,
      reason: 'RESEND_API_KEY belum dikonfigurasi dengan API key asli',
    };
  }

  const from = process.env.EMAIL_FROM || 'RentalMobil Jogja <onboarding@resend.dev>';
  const resend = new Resend(apiKey);
  const greetingName = params.name?.trim() || 'Pelanggan';

  try {
    const { error } = await resend.emails.send({
      from,
      to: params.to,
      subject: 'Reset Password Akun RentalMobil Jogja',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #1a1a1a; background: #ffffff; border: 1px solid #e5e5e5; border-radius: 12px;">
          <h2 style="margin-top: 0; color: #1a1a1a;">Permintaan Reset Password</h2>
          <p>Halo <strong>${greetingName.replace(/[<>&"]/g, '')}</strong>,</p>
          <p>Kami menerima permintaan untuk mengatur ulang password akun RentalMobil Jogja Anda. Klik tombol di bawah ini untuk membuat password baru:</p>
          <p style="margin: 24px 0; text-align: center;">
            <a href="${params.resetUrl}" style="display: inline-block; background: #1a1a1a; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 999px; font-weight: bold; font-size: 14px;">
              Reset Password Sekarang
            </a>
          </p>
          <p style="font-size: 12px; color: #555;">Atau salin tautan berikut ke browser Anda:</p>
          <p style="font-size: 12px; color: #059669; word-break: break-all;">${params.resetUrl}</p>
          <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
          <p style="font-size: 12px; color: #777; margin-bottom: 0;">
            Tautan ini berlaku selama <strong>30 menit</strong>. Jika Anda tidak merasa meminta reset password, abaikan email ini.
          </p>
        </div>
      `,
    });

    if (error) {
      console.error('[EMAIL] Resend error:', error);
      return { sent: false, reason: error.message };
    }

    return { sent: true };
  } catch (err) {
    console.error('[EMAIL] Failed to send password reset email:', err);
    return {
      sent: false,
      reason: err instanceof Error ? err.message : 'Gagal mengirim email',
    };
  }
}
