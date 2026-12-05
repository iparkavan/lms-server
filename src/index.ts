import "dotenv/config";
import dotenv from "dotenv";
dotenv.config();

import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.route.js";
import session from "express-session";
import passport from "passport";
import cookieParser from "cookie-parser";
import { errorHandler } from "./middlewares/errorHandler.middleware.js";
import "./config/passport.config.js";
import courseRoutes from "./routes/course.route.js";
import categoryRoutes from "./routes/category.route.js";
import { isAuthenticated } from "./middlewares/isAuthenticated.middleware.js";
import userRoutes from "./routes/user.routes.js";
import paymentRoutes from "./routes/payment.route.js";
import { razorpayWebhookController } from "./controllers/payment.controller.js";
import enrollmentRoutes from "./routes/enrollment.route.js";
import contactUsRoute from "./routes/contact-us.route.js";
import profileSetupRoutes from "./routes/profile-setup.route.js";
import cloudinaryRoutes from "./routes/cloudinary-uploads.route.js";
// import sectionRoutes from "./routes/section.route";
// import lectureRoutes from "./routes/lecture.route";
import { config } from "./config/app.config.js";
import instructorCourseRoutes from "./routes/instructor-course.route.js";
import adminAuthRoutes from "./routes/admin-auth.route.js";
import { errorMiddleware } from "./middlewares/error.middleware.js";
// import lectureRoutes from "./routes/lecture.route";

console.log("🔥 NEW CODE RUNNING 🔥");

const app = express();

const allowedOrigins = [config.LOCAL_FRONTEND_ORIGIN, config.FRONTEND_ORIGIN];

// app.use(
//   cors({
//     origin: (origin, cb) => {
//       if (!origin || allowedOrigins.includes(origin)) {
//         cb(null, true);
//       } else {
//         cb(new Error("CORS blocked: " + origin));
//       }
//     },
//     credentials: true,
//   })
// );

app.use(
  cors({
    origin: allowedOrigins, // 👈 your deployed frontend
    credentials: true, // 👈 critical for cookies
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(cookieParser());

// Keep the raw body available for Razorpay HMAC validation; webhooks are public.
app.post(
  `${config.BASE_PATH}/payment/webhook`,
  express.raw({ type: "application/json" }),
  razorpayWebhookController,
);

// ✅ Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const sessionSecret =
  process.env.SESSION_SECRET ??
  (config.NODE_ENV === "development"
    ? "learnify-local-session-secret"
    : undefined);

if (!sessionSecret) {
  throw new Error("SESSION_SECRET is missing from environment variables");
}

app.use(
  session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: config.NODE_ENV === "production",
      sameSite: config.NODE_ENV === "production" ? "none" : "lax",
    },
  }),
);

// ✅ Passport initialization
app.use(passport.initialize());

app.get(`${config.BASE_PATH}/ping`, (req, res) => {
  res.status(200).json({ message: "pong" });
});

app.get(`${config.BASE_PATH}/health`, (req, res) => {
  res.json({ status: "ok", uptime: process.uptime() });
});

app.use(`${config.BASE_PATH}/auth`, authRoutes);

app.use(
  `${config.BASE_PATH}/profile-setup`,
  isAuthenticated,
  profileSetupRoutes,
);

app.use(`${config.BASE_PATH}/user`, isAuthenticated, userRoutes);

app.use(`${config.BASE_PATH}/courses`, courseRoutes);
app.use(`${config.BASE_PATH}/categories`, categoryRoutes);
app.use(`${config.BASE_PATH}/admin/auth`, adminAuthRoutes);

app.use(
  `${config.BASE_PATH}/instructor`,
  isAuthenticated,
  instructorCourseRoutes,
);

// app.use(
//   `${config.BASE_PATH}/instructor`,
//   isAuthenticated,
//   instructorSectionRoutes,
// );

// app.use(`${config.BASE_PATH}/section`, sectionRoutes);

// app.use(`${config.BASE_PATH}/lectures`, lectureRoutes);

app.use(`${config.BASE_PATH}/payment`, isAuthenticated, paymentRoutes);

app.use(`${config.BASE_PATH}/enrollments`, isAuthenticated, enrollmentRoutes);

app.use(`${config.BASE_PATH}/contact-us`, contactUsRoute);

app.use(`${config.BASE_PATH}`, cloudinaryRoutes);

// app.use(errorHandler);

app.use(errorMiddleware);

app.listen(config.PORT, async () => {
  console.log(
    `✅ Server is listening on port ${config.PORT} in ${config.NODE_ENV} http://localhost:${config.PORT}`,
  );
});
