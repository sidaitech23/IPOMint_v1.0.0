import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { ADMIN_HTML } from "./admin/adminHtml.js";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// ─── Custom Security Hardening Middlewares ───────────────────────────────────

// 1. Helmet Headers Mock (Dependency-free security headers)
function helmetHeaders(req: any, res: any, next: any) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  res.setHeader("Content-Security-Policy", "default-src 'self'");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
}
app.use(helmetHeaders);

// 2. HTTPS Redirection (Enforced in production)
function enforceHttps(req: any, res: any, next: any) {
  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction && req.headers["x-forwarded-proto"] !== "https") {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
}
app.use(enforceHttps);

// 3. Custom Whitelisted CORS
const allowedOrigins = [
  "http://localhost:8081",
  "http://localhost:8082",
  "http://localhost:19000",
  "https://ipomint.pages.dev",
];
app.use(cors({
  origin: (origin, callback) => {
    // Mobile clients (Expo/RN apps) often don't send Origin header (origin is undefined)
    if (
      !origin ||
      allowedOrigins.includes(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/.test(origin)
    ) {
      callback(null, true);
    } else {
      logger.warn({ origin }, "CORS blocked request");
      callback(new Error("Not allowed by CORS"));
    }
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  credentials: false,
}));

app.set("trust proxy", true);

// 4. Custom Rate Limiting
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
function rateLimiter(req: any, res: any, next: any) {
  const rawForwarded = req.headers["x-forwarded-for"];
  const forwardedIp = Array.isArray(rawForwarded) ? rawForwarded[0] : (typeof rawForwarded === "string" ? rawForwarded.split(",")[0].trim() : null);
  const ip = forwardedIp || req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute
  const limit = 180; // 180 requests per minute

  let record = rateLimitMap.get(ip);
  if (!record || now > record.resetTime) {
    record = { count: 0, resetTime: now + windowMs };
  }
  
  record.count++;
  rateLimitMap.set(ip, record);

  if (record.count > limit) {
    logger.warn({ ip, count: record.count }, "Rate limit exceeded");
    return res.status(429).json({
      error: "Too many requests from this IP. Please try again in 1 minute."
    });
  }
  next();
}
app.use(rateLimiter);

import path from "path";

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/public", express.static(path.join(__dirname, "../../public")));

app.use("/api", router);

// Admin panel — self-contained HTML served at /admin
app.get("/admin", (_req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(ADMIN_HTML);
});

// 5. Global internal error logger & response sanitizer (no stack trace leak)
app.use((err: any, req: any, res: any, next: any) => {
  const statusCode = err.statusCode || (err.status && typeof err.status === "number" ? err.status : 500);
  const errorCode = err.code || "INTERNAL_SERVER_ERROR";
  const isOperational = err.isOperational || statusCode < 500;

  logger.error(
    {
      code: errorCode,
      statusCode,
      path: req.path,
      method: req.method,
      message: err.message,
    },
    "Express error caught"
  );

  res.status(statusCode).json({
    success: false,
    error: isOperational ? err.message : "Internal Server Error",
    code: errorCode,
  });
});

export default app;
