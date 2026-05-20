import express from "express";
import cors from "cors";
import * as trpcExpress from "@trpc/server/adapters/express";
import {
  generateOpenApiDocument,
  createOpenApiExpressMiddleware,
} from "trpc-to-openapi";
import { serverRouter, createContext } from "@repo/trpc/server";
import { env } from "./env";
import { apiReference } from "@scalar/express-api-reference";

const openApiDocument = generateOpenApiDocument(serverRouter, {
  title: "Turborepo API",
  version: "1.0.0",
  baseUrl: env.BASE_URL.concat("/api"),
});

const app: express.Application = express();

const allowedOrigins = env.WEB_ORIGIN.split(",").map((origin) => origin.trim());

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, origin);
      } else {
        callback(new Error(`CORS blocked for origin: ${origin}`));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "trpc-batch-mode",
      "x-trpc-source",
    ],
  }),
);

app.use(express.json());

app.use(
    "/docs",
    apiReference({
      url: "/openapi.json", // spec URL
    }),
  );

app.get("/", (req, res) => {
  return res.json({ message: "Trpc api is up and running..." });
});

app.get("/health", (req, res) => {
  return res.json({ message: "Trpc api is healthy", healthy: true });
});

app.get("/openapi.json", (req, res) => {
  return res.json(openApiDocument);
});

app.use(
  "/api",
  createOpenApiExpressMiddleware({
    router: serverRouter,
    createContext,
  }),
);

app.use(
  "/trpc",
  trpcExpress.createExpressMiddleware({
    router: serverRouter,
    createContext,
  }),
);

export { app };
