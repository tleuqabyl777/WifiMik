import crypto from 'node:crypto';
import type {
  CheckoutSession,
  PaymentGatewayConfig,
  PaymentMethod,
} from '../src/types.js';

export function createDefaultPaymentGateways(): PaymentGatewayConfig {
  return {
    freedompay: {
      enabled: true,
      merchantId: process.env.FREEDOMPAY_MERCHANT_ID || 'fp_utel_demo_5501',
      secretKey: process.env.FREEDOMPAY_SECRET_KEY || 'fp_secret_utel_sandbox_2026',
      testMode: true,
      callbackUrl: 'https://panel.utel.cc/api/payments/webhook/freedompay',
    },
    bcc: {
      enabled: true,
      merchantId: process.env.BCC_MERCHANT_ID || 'bcc_utel_merchant_7701',
      terminalId: process.env.BCC_TERMINAL_ID || '90014777',
      secretKey: process.env.BCC_SECRET_KEY || 'bcc_secret_utel_sandbox_2026',
      testMode: true,
      callbackUrl: 'https://panel.utel.cc/api/payments/webhook/bcc',
    },
  };
}

export function maskGatewaySecret(secret: string): string {
  if (!secret) return '';
  if (secret.length > 8) {
    return `${secret.slice(0, 4)}••••${secret.slice(-4)}`;
  }
  return '••••••••';
}

export function sanitizePaymentGateways(config: PaymentGatewayConfig): PaymentGatewayConfig {
  return {
    freedompay: {
      ...config.freedompay,
      secretKey: maskGatewaySecret(config.freedompay.secretKey),
      hasSecretKey: Boolean(config.freedompay.secretKey),
    },
    bcc: {
      ...config.bcc,
      secretKey: maskGatewaySecret(config.bcc.secretKey),
      hasSecretKey: Boolean(config.bcc.secretKey),
    },
  };
}

function serializePayload(payload: string | Record<string, unknown>): string {
  if (typeof payload === 'string') {
    return payload;
  }
  return JSON.stringify(payload);
}

export function signPaymentPayload(
  payload: string | Record<string, unknown>,
  secret: string
): string {
  return crypto
    .createHmac('sha256', secret)
    .update(serializePayload(payload), 'utf8')
    .digest('hex');
}

export function verifyPaymentSignature(
  payload: string | Record<string, unknown>,
  signature: string | undefined | null,
  secret: string
): boolean {
  if (!signature || !secret) return false;
  const normalized = signature.trim().replace(/^sha256=/i, '');
  if (!normalized) return false;

  const expected = signPaymentPayload(payload, secret);
  const sigBuf = Buffer.from(normalized, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export function createCheckoutSession(params: {
  gateway: PaymentMethod;
  tenantId: string;
  amountKzt: number;
  invoiceNumber: string;
  gateways: PaymentGatewayConfig;
  paymentId?: string;
  status?: 'pending' | 'completed';
}): CheckoutSession {
  const { gateway, tenantId, amountKzt, invoiceNumber, gateways } = params;
  const paymentId =
    params.paymentId || `pay-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  const createdAt = new Date().toISOString();

  let secret = 'utel-internal-checkout-secret';
  let testMode = true;
  let checkoutUrl = `https://checkout.utel.cc/pay/${encodeURIComponent(paymentId)}?method=${encodeURIComponent(gateway)}&amount=${amountKzt}`;
  let instructions: string[] = [];

  if (gateway === 'freedompay') {
    secret = gateways.freedompay.secretKey || secret;
    testMode = gateways.freedompay.testMode;
  } else if (gateway === 'bcc') {
    secret = gateways.bcc.secretKey || secret;
    testMode = gateways.bcc.testMode;
  }

  const signature = signPaymentPayload(
    { paymentId, gateway, tenantId, amountKzt, invoiceNumber },
    secret
  );

  if (gateway === 'freedompay') {
    const gw = gateways.freedompay;
    checkoutUrl = `https://api.freedompay.kz/payment.php?pg_merchant_id=${encodeURIComponent(gw.merchantId)}&pg_order_id=${encodeURIComponent(invoiceNumber)}&pg_amount=${amountKzt}&pg_currency=KZT&pg_testing_mode=${gw.testMode ? 1 : 0}&pg_sig=${signature.slice(0, 24)}`;
    instructions = [
      `Перейдите на защищённую страницу оплаты Freedom Pay (Merchant: ${gw.merchantId}).`,
      'Поддерживаются карты Visa / Mastercard, Apple Pay, Google Pay и рассрочка банков РК.',
      gw.testMode
        ? 'Включён песочный режим (Sandbox): вы можете подтвердить оплату кнопкой «Подтвердить в Sandbox» или через подписанный webhook.'
        : 'После 3-D Secure подтверждения баланс зачислится автоматически по HMAC-webhook.',
    ];
  } else if (gateway === 'bcc') {
    const gw = gateways.bcc;
    checkoutUrl = `https://epay.bcc.kz/checkout?merchant=${encodeURIComponent(gw.merchantId)}&terminal=${encodeURIComponent(gw.terminalId)}&order=${encodeURIComponent(invoiceNumber)}&amount=${amountKzt}&currency=KZT&test=${gw.testMode ? 1 : 0}&sign=${signature.slice(0, 24)}`;
    instructions = [
      `Оплата через интернет-эквайринг Банк ЦентрКредит (БЦК · Terminal: ${gw.terminalId}).`,
      'Принимаются карты Visa, Mastercard, МИР/UnionPay, а также BCC Pay и Apple/Google Pay.',
      gw.testMode
        ? 'Включён тестовый режим БЦК Sandbox: подтвердите платёж в интерфейсе или через HMAC-webhook.'
        : 'Баланс организации пополнится автоматически сразу после ответа платёжного шлюза БЦК.',
    ];
  } else if (gateway === 'kaspi') {
    checkoutUrl = `https://pay.kaspi.kz/pay/utel?order=${encodeURIComponent(invoiceNumber)}&amount=${amountKzt}`;
    instructions = [
      'Отсканируйте QR-код в приложении Kaspi.kz или перейдите по ссылке оплаты.',
      `Счёт ${invoiceNumber} на сумму ${amountKzt.toLocaleString('ru-RU')} ₸ будет зачислен автоматически.`,
    ];
  } else if (gateway === 'invoice') {
    checkoutUrl = `https://panel.utel.cc/invoices/${encodeURIComponent(invoiceNumber)}.pdf`;
    instructions = [
      `Сформирован счёт на оплату ${invoiceNumber} для юридических лиц и ИП РК.`,
      'После поступления средств на расчётный счёт utel.cc баланс пополняется автоматически.',
    ];
  } else {
    instructions = [
      `Платёжная сессия ${invoiceNumber} (${gateway.toUpperCase()}) на сумму ${amountKzt.toLocaleString('ru-RU')} ₸ сформирована.`,
      'Подтвердите оплату на странице эквайринга для мгновенного зачисления баланса.',
    ];
  }

  return {
    paymentId,
    gateway,
    amountKzt,
    checkoutUrl,
    invoiceNumber,
    signature,
    instructions,
    status: params.status ?? 'pending',
    testMode,
    createdAt,
  };
}
