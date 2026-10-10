import type { Request } from "express";
import { Prisma } from "../generated/prisma/client.js";

export function logError(error: unknown, req: Request): void {
  console.error("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.error("❌ REQUEST FAILED");
  console.error("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");

  console.error("Method:      ", req.method);
  console.error("Path:        ", req.originalUrl);
  console.error("Timestamp:   ", new Date().toISOString());

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    console.error("Type:        ", "Prisma Database Error");
    console.error("Code:        ", error.code);
    console.error("Message:     ", error.message);
    console.error("Metadata:    ", error.meta);

    if (error.code === "P2003") {
      console.error("Explanation: Foreign key constraint violated.");
      console.error("Action:      Check whether the referenced record exists.");
    } else if (error.code === "P2002") {
      console.error("Explanation: A unique constraint was violated.");
      console.error(
        "Action:      Check for an existing record with the same unique value.",
      );
    } else if (error.code === "P2025") {
      console.error("Explanation: A required record was not found.");
      console.error("Action:      Check the record ID and database state.");
    }
  } else if (error instanceof Error) {
    console.error("Type:        ", error.name);
    console.error("Message:     ", error.message);
    console.error("Stack:       ", error.stack);
  } else {
    console.error("Unknown error:", error);
  }

  console.error("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");
}
