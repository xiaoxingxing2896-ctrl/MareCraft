import { isTestMode, runtimeEnv } from './env';

interface EmailEnv {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_API_URL?: string;
}

function emailEnv(): EmailEnv {
  return runtimeEnv as unknown as EmailEnv;
}

export function isEmailConfigured(): boolean {
  const env = emailEnv();
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function deliverEmail(message: EmailMessage): Promise<{ ok: true } | { ok: false; message: string }> {
  if (isTestMode()) return { ok: true };
  const env = emailEnv();
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    console.error('Email service is not configured');
    return { ok: false, message: '邮件服务未配置，请联系管理员配置 RESEND_API_KEY 与 EMAIL_FROM。' };
  }
  try {
    const response = await fetch(env.EMAIL_API_URL || 'https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.RESEND_API_KEY}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
    });
    if (!response.ok) {
      console.error('Email provider rejected message', response.status);
      return { ok: false, message: '邮件发送失败，请稍后重试。' };
    }
    return { ok: true };
  } catch (error) {
    console.error('Email delivery failed', error);
    return { ok: false, message: '邮件发送失败，请稍后重试。' };
  }
}
