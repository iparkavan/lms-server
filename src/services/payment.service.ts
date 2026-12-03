import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/schema.js";
import { config } from "../config/app.config.js";
import { BadRequestException, ConflictException, NotFoundException } from "../utils/app-error.js";
import { PaymentGatewayName, PaymentProvider } from "./payment-providers/payment-provider.js";
import { razorpayProvider } from "./payment-providers/razorpay.provider.js";

const paymentProviders: Partial<Record<PaymentGatewayName, PaymentProvider>> = {
  RAZORPAY: razorpayProvider,
};

function getPaymentProvider(gateway: PaymentGatewayName) {
  const provider = paymentProviders[gateway];
  if (!provider) throw new BadRequestException(`The ${gateway} payment provider is not configured yet`);
  return provider;
}

const toMinorUnits = (amount: number) => Math.round(amount * 100);

export const createPaymentService = async (
  userId: string,
  courseId: string,
  gateway: PaymentGatewayName,
) => {
  const provider = getPaymentProvider(gateway);
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (!course || !course.published) throw new NotFoundException("Published course not found");
  if (!Number.isFinite(course.price) || course.price <= 0) {
    throw new BadRequestException("Course price must be greater than zero to start checkout");
  }

  const existingEnrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId, courseId } },
    select: { id: true },
  });
  if (existingEnrollment) throw new ConflictException("You are already enrolled in this course");

  const currency = "INR";
  const order = await prisma.order.create({
    data: { userId, courseId, amount: course.price, currency, status: "PENDING" },
  });

  try {
    const gatewayOrder = await provider.createOrder({
      amount: toMinorUnits(course.price),
      currency,
      receipt: `course_${order.id}`,
    });

    const savedOrder = await prisma.$transaction(async (tx) => {
      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: { razorpayOrderId: gatewayOrder.id },
      });
      await tx.payment.create({
        data: {
          userId,
          courseId,
          orderId: order.id,
          amount: course.price,
          currency,
          paymentStatus: "PENDING",
          transactionId: `txn_${order.id}`,
          gateway,
          gatewayOrderId: gatewayOrder.id,
        },
      });
      return updatedOrder;
    });

    return {
      order: savedOrder,
      paymentGatewayData: {
        gateway,
        id: gatewayOrder.id,
        amount: gatewayOrder.amount,
        currency: gatewayOrder.currency,
        publicKey: gatewayOrder.publicKey,
      },
    };
  } catch (error) {
    await prisma.order.update({
      where: { id: order.id },
      data: { status: "FAILED" },
    }).catch(() => undefined);
    throw error;
  }
};

export const verifyPaymentService = async (
  userId: string,
  gateway: PaymentGatewayName,
  checkoutData: unknown,
) => {
  const provider = getPaymentProvider(gateway);
  const gatewayOrderId = provider.getOrderId(checkoutData);
  if (!gatewayOrderId) throw new BadRequestException("Checkout response is missing its order ID");

  const payment = await prisma.payment.findFirst({
    where: { gateway, gatewayOrderId },
    include: { order: true },
  });
  if (!payment?.order || payment.userId !== userId) {
    throw new NotFoundException("Payment order not found for this user");
  }
  if (payment.order.razorpayOrderId !== gatewayOrderId) {
    throw new BadRequestException("Payment order does not match the stored order");
  }
  if (payment.paymentStatus === "REFUNDED" || payment.order.status === "REFUNDED") {
    throw new ConflictException("This order has already been refunded");
  }
  const verifiedPayment = await provider.verifyPayment({
    orderId: payment.order.razorpayOrderId,
    checkoutData,
    expectedAmount: toMinorUnits(payment.amount),
    expectedCurrency: payment.currency,
  });

  if (payment.paymentStatus === "SUCCESS") {
    if (payment.gatewayPaymentId !== verifiedPayment.id) {
      throw new ConflictException("A different payment has already completed this order");
    }
    return { success: true, orderId: payment.orderId };
  }

  await prisma.$transaction(async (tx) => {
    const latestPayment = await tx.payment.findUnique({ where: { id: payment.id } });
    if (!latestPayment) throw new NotFoundException("Payment record not found");
    if (latestPayment.paymentStatus === "REFUNDED") {
      throw new ConflictException("This order has already been refunded");
    }
    if (latestPayment.paymentStatus === "SUCCESS" && latestPayment.gatewayPaymentId !== verifiedPayment.id) {
      throw new ConflictException("A different payment has already completed this order");
    }

    await tx.payment.update({
      where: { id: latestPayment.id },
      data: { paymentStatus: "SUCCESS", gatewayPaymentId: verifiedPayment.id },
    });
    await tx.order.update({
      where: { id: payment.orderId! },
      data: { status: "SUCCESS", paymentId: verifiedPayment.id },
    });
    await tx.enrollment.upsert({
      where: { userId_courseId: { userId: payment.userId, courseId: payment.courseId } },
      create: { userId: payment.userId, courseId: payment.courseId },
      update: {},
    });
  });

  return { success: true, orderId: payment.orderId };
};

type RazorpayEvent = {
  id?: string;
  event?: string;
  payload?: {
    payment?: { entity?: { id?: string; order_id?: string; amount?: number; currency?: string } };
    order?: { entity?: { id?: string } };
    refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
  };
};

export const handleRazorpayWebhookService = async (
  rawBody: Buffer,
  signature: string,
  eventHeaderId?: string,
) => {
  if (!Buffer.isBuffer(rawBody) || !rawBody.length) {
    throw new BadRequestException("Webhook request body must be the raw JSON payload");
  }
  const provider = getPaymentProvider("RAZORPAY");
  if (!provider.verifyWebhook(rawBody, signature)) {
    throw new BadRequestException("Invalid Razorpay webhook signature");
  }

  let event: RazorpayEvent;
  try {
    event = JSON.parse(rawBody.toString("utf8")) as RazorpayEvent;
  } catch {
    throw new BadRequestException("Invalid webhook JSON payload");
  }
  if (!event.event) throw new BadRequestException("Webhook event name is missing");
  const eventId = eventHeaderId || event.id || null;

  try {
    await prisma.$transaction(async (tx) => {
      if (eventId) {
        const duplicate = await tx.webhookLog.findFirst({ where: { eventId }, select: { id: true } });
        if (duplicate) return;
      }
      await tx.webhookLog.create({ data: { eventId, payload: event as Prisma.InputJsonValue } });

      if (event.event === "payment.captured" || event.event === "order.paid") {
        const gatewayPayment = event.payload?.payment?.entity;
        const gatewayOrderId = gatewayPayment?.order_id || event.payload?.order?.entity?.id;
        const gatewayPaymentId = gatewayPayment?.id;
        if (!gatewayOrderId || !gatewayPaymentId) return;

        const localPayment = await tx.payment.findFirst({
          where: { gateway: "RAZORPAY", gatewayOrderId },
        });
        if (!localPayment || localPayment.paymentStatus === "REFUNDED") return;
        if (
          gatewayPayment?.amount !== toMinorUnits(localPayment.amount) ||
          gatewayPayment?.currency !== localPayment.currency
        ) return;

        await tx.payment.update({
          where: { id: localPayment.id },
          data: { paymentStatus: "SUCCESS", gatewayPaymentId },
        });
        if (!localPayment.orderId) return;
        const order = await tx.order.update({
          where: { id: localPayment.orderId },
          data: { status: "SUCCESS", paymentId: gatewayPaymentId },
        });
        await tx.enrollment.upsert({
          where: { userId_courseId: { userId: order.userId, courseId: order.courseId } },
          create: { userId: order.userId, courseId: order.courseId },
          update: {},
        });
      } else if (event.event === "payment.failed") {
        const gatewayPayment = event.payload?.payment?.entity;
        const gatewayOrderId = gatewayPayment?.order_id;
        if (!gatewayOrderId) return;
        const localPayment = await tx.payment.findFirst({
          where: { gateway: "RAZORPAY", gatewayOrderId },
        });
        if (!localPayment || ["SUCCESS", "REFUNDED"].includes(localPayment.paymentStatus)) return;
        await tx.payment.updateMany({
          where: { id: localPayment.id, paymentStatus: "PENDING" },
          data: { paymentStatus: "FAILED" },
        });
        if (localPayment.orderId) {
          await tx.order.updateMany({
            where: { id: localPayment.orderId, status: "PENDING" },
            data: { status: "FAILED" },
          });
        }
      } else if (event.event === "refund.processed") {
        const refund = event.payload?.refund?.entity;
        if (!refund?.id || !refund.payment_id) return;
        const localPayment = await tx.payment.findFirst({
          where: { gateway: "RAZORPAY", gatewayPaymentId: refund.payment_id },
        });
        if (!localPayment) return;
        const isFullRefund = (refund.amount ?? 0) >= toMinorUnits(localPayment.amount);
        await tx.payment.update({
          where: { id: localPayment.id },
          data: { refundId: refund.id, ...(isFullRefund ? { paymentStatus: "REFUNDED" as const } : {}) },
        });
        if (isFullRefund && localPayment.orderId) {
          const order = await tx.order.update({
            where: { id: localPayment.orderId },
            data: { status: "REFUNDED", refundId: refund.id },
          });
          await tx.enrollment.deleteMany({ where: { userId: order.userId, courseId: order.courseId } });
        }
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && eventId) {
      return { success: true, duplicate: true };
    }
    throw error;
  }

  return { success: true, duplicate: false };
};

export const refundPayment = async (paymentId: string) => {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new NotFoundException("Payment not found");
  if (payment.paymentStatus !== "SUCCESS") throw new BadRequestException("Payment is not successful");
  if (!payment.gatewayPaymentId) throw new BadRequestException("Payment has no gateway transaction ID");

  const provider = getPaymentProvider(payment.gateway as PaymentGatewayName);
  const refund = await provider.createRefund(payment.gatewayPaymentId, toMinorUnits(payment.amount));
  // Final refund state and access revocation are applied by refund.processed webhook.
  return { ...refund, paymentId: payment.id, status: refund.status };
};
