export type PaymentGatewayName = "RAZORPAY" | "STRIPE" | "PAYPAL";

export interface GatewayOrder {
  id: string;
  amount: number;
  currency: string;
  publicKey: string;
}

export interface VerifiedGatewayPayment {
  id: string;
  orderId: string;
  amount: number;
  currency: string;
  status: "captured";
}

export interface PaymentProvider {
  gateway: PaymentGatewayName;
  createOrder(input: {
    amount: number;
    currency: string;
    receipt: string;
  }): Promise<GatewayOrder>;
  getOrderId(checkoutData: unknown): string | null;
  verifyPayment(input: {
    orderId: string;
    checkoutData: unknown;
    expectedAmount: number;
    expectedCurrency: string;
  }): Promise<VerifiedGatewayPayment>;
  createRefund(paymentId: string, amount: number): Promise<{ id: string; status: string }>;
  verifyWebhook(rawBody: Buffer, signature: string): boolean;
}
