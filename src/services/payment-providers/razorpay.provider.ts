import crypto from "crypto";
import { config } from "../../config/app.config.js";
import { razorpayConfig } from "../../config/razorpay.config.js";
import { BadRequestException, ConflictException, InternalServerException } from "../../utils/app-error.js";
import { PaymentProvider } from "./payment-provider.js";

function safeCompareHex(expected: string, actual: string) {
  if (!/^[a-f\d]{64}$/i.test(actual)) return false;
  const expectedBuffer = Buffer.from(expected, "hex");
  const actualBuffer = Buffer.from(actual, "hex");
  return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(expectedBuffer, actualBuffer);
}

function hmacSha256(secret: string, content: string | Buffer) {
  return crypto.createHmac("sha256", secret).update(content).digest("hex");
}

export const razorpayProvider: PaymentProvider = {
  gateway: "RAZORPAY",

  getOrderId(checkoutData) {
    if (!checkoutData || typeof checkoutData !== "object") return null;
    const orderId = (checkoutData as { razorpay_order_id?: unknown }).razorpay_order_id;
    return typeof orderId === "string" ? orderId : null;
  },

  async createOrder({ amount, currency, receipt }) {
    const order = await razorpayConfig.orders.create({ amount, currency, receipt });
    return {
      id: order.id,
      amount: Number(order.amount),
      currency: order.currency,
      publicKey: config.RAZORPAY_KEY_ID,
    };
  },

  async verifyPayment({ orderId, checkoutData, expectedAmount, expectedCurrency }) {
    if (!checkoutData || typeof checkoutData !== "object") {
      throw new BadRequestException("Razorpay checkout response is incomplete");
    }
    const response = checkoutData as {
      razorpay_order_id?: unknown;
      razorpay_payment_id?: unknown;
      razorpay_signature?: unknown;
    };
    const paymentId = response.razorpay_payment_id;
    const signature = response.razorpay_signature;
    if (typeof paymentId !== "string" || typeof signature !== "string" || response.razorpay_order_id !== orderId) {
      throw new BadRequestException("Razorpay checkout response does not match the stored order");
    }
    const expectedSignature = hmacSha256(
      config.RAZORPAY_KEY_SECRET,
      `${orderId}|${paymentId}`,
    );
    if (!safeCompareHex(expectedSignature, signature)) {
      throw new BadRequestException("Payment signature is invalid");
    }

    let payment = await razorpayConfig.payments.fetch(paymentId);
    if (payment.order_id !== orderId) {
      throw new BadRequestException("Payment does not belong to this order");
    }
    if (Number(payment.amount) !== expectedAmount || payment.currency !== expectedCurrency) {
      throw new BadRequestException("Payment amount or currency does not match the order");
    }

    if (payment.status === "authorized") {
      payment = await razorpayConfig.payments.capture(paymentId, expectedAmount, expectedCurrency);
    }
    if (payment.status !== "captured") {
      throw new ConflictException("Payment is still processing and has not been captured yet");
    }

    return {
      id: payment.id,
      orderId: payment.order_id,
      amount: Number(payment.amount),
      currency: payment.currency,
      status: "captured",
    };
  },

  async createRefund(paymentId, amount) {
    const refund = await razorpayConfig.payments.refund(paymentId, { amount });
    return { id: refund.id, status: refund.status };
  },

  verifyWebhook(rawBody, signature) {
    const secret = config.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) throw new InternalServerException("RAZORPAY_WEBHOOK_SECRET is not configured");
    if (!signature) return false;
    return safeCompareHex(hmacSha256(secret, rawBody), signature);
  },
};
