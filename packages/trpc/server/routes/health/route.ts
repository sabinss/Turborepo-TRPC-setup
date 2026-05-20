import { zodMessageModel } from '../../schema'
import { publicProcedure, router } from "../../trpc";
import { z } from "zod";

export const healthRouter = router({
  getHealth: publicProcedure
    .meta({ openapi: { method: "GET", path: "/health" } })
    .input(zodMessageModel)
    .output(
      z.object({
        status: z.literal("healthy").describe("status of the server"),
        message: z.string().describe("message from the server"),
      }),
    )
    .query(async ({ input }) => {
      return {
        status: "healthy",
        message: input.messages,
      };
    }),
    sendMessage: publicProcedure
    .meta({ openapi: { method: "POST", path: "/health/send-message" } })
    .input(zodMessageModel) // { message: string }
    .output(
      z.object({
        ok: z.boolean(),
        echoed: z.string(),
      }),
    )
    .mutation(async ({ input }) => {
      // Side effect example: log, save to DB, call external API, etc.
      console.log("Received message:", input.messages);
      return {
        ok: true,
        echoed: `Server got: ${input.messages}`,
      };
    }),
});


