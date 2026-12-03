import { Router } from "express";
import {
  createRazorpayOrderController,
  verifyPaymentController,
} from "../controllers/payment.controller.js";

const paymentRoutes = Router();

paymentRoutes.post("/initiate", createRazorpayOrderController);
paymentRoutes.post("/verify", verifyPaymentController);
// paymentRoutes.post("/refund", handleRefundController);

// // ADMIN PAYMENTS CONTROLLERS
// paymentRoutes.get("/admin/all", handleGetAllPaymentsController);

export default paymentRoutes;
