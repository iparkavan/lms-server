import { Request, Response } from "express";

import { asyncHandler } from "../middlewares/asyncHandler.middleware.js";
import { HTTPSTATUS } from "../config/http.config.js";

import {
  createPaymentService,
  handleRazorpayWebhookService,
  verifyPaymentService,
} from "../services/payment.service.js";
import { BadRequestException, UnauthorizedException } from "../utils/app-error.js";
import { PaymentGatewayName } from "../services/payment-providers/payment-provider.js";

// 1️⃣ Create Order
export const createRazorpayOrderController = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user?.id;
    const { courseId, gateway } = req.body;
    if (!userId) throw new UnauthorizedException();
    if (typeof courseId !== "string" || !courseId.trim()) {
      throw new BadRequestException("courseId is required");
    }
    if (!["RAZORPAY", "STRIPE", "PAYPAL"].includes(gateway)) {
      throw new BadRequestException("A supported payment gateway is required");
    }

    const data = await createPaymentService(userId, courseId, gateway as PaymentGatewayName);

    res.status(HTTPSTATUS.CREATED).json(data);
  },
);

// 2️⃣ Verify Payment
export const verifyPaymentController = asyncHandler(
  async (req: Request, res: Response) => {
    const userId = req.user?.id;
    if (!userId) throw new UnauthorizedException();
    const { gateway, response } = req.body;
    if (!["RAZORPAY", "STRIPE", "PAYPAL"].includes(gateway)) {
      throw new BadRequestException("A supported payment gateway is required");
    }
    if (!response || typeof response !== "object") {
      throw new BadRequestException("Checkout response is required");
    }
    const data = await verifyPaymentService(userId, gateway as PaymentGatewayName, response);
    res.status(HTTPSTATUS.OK).json({
      success: true,
      message: "Payment verified and enrollment completed",
      data,
    });
  },
);

export const razorpayWebhookController = asyncHandler(
  async (req: Request, res: Response) => {
    const signature = req.headers["x-razorpay-signature"] as string;
    const rawBody = req.body; // express.raw() required
    const eventId = req.headers["x-razorpay-event-id"] as string | undefined;
    const result = await handleRazorpayWebhookService(rawBody, signature, eventId);
    res.status(200).json(result);
  },
);

// 3️⃣ Handle Razorpay Webhooks
// export const handleWebhookController = asyncHandler(
//   async (req: Request, res: Response) => {
//     const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET!;
//     const signature = req.headers["x-razorpay-signature"] as string;

//     const body = req.body; // raw body buffer (express.raw)

//     const expectedSignature = crypto
//       .createHmac("sha256", webhookSecret)
//       .update(body)
//       .digest("hex");

//     // Validate signature
//     if (expectedSignature !== signature) {
//       return res.status(400).json({ message: "Invalid webhook signature" });
//     }

//     const event = JSON.parse(body.toString());

//     await handleWebhookEventService(event);

//     res.json({ status: "ok" });
//   }
// );

// export const handleRefundController = asyncHandler(
//   async (req: Request, res: Response) => {
//     const { paymentId } = req.body;

//     const refund = await processRefundService(paymentId);

//     res.json({
//       success: true,
//       message: "Refund processed successfully",
//       refund,
//     });
//   }
// );

// ADMIN PAYMENTS CONTROLLERS

// export const handleGetAllPaymentsController = asyncHandler(
//   async (_req: Request, res: Response) => {
//     const payments = await listAllPaymentsAdminService();

//     res.json({
//       success: true,
//       payments,
//     });
//   }
// );
