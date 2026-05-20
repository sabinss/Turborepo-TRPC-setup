import { z } from "zod";

// i waht to accep message as input
export const zodMessageModel = z.object({
  messages: z.string().describe("message to be sent"),
});