import "../loadEnv";
import http from "node:http";
import app from "../app";

const requestedPort = process.env.TEST_PORT ? parseInt(process.env.TEST_PORT, 10) : 0;
const server = http.createServer(app);

server.listen(requestedPort, "127.0.0.1", () => {
  const addr = server.address() as any;
  console.log(`TEST_SERVER_READY:${addr.port}`);
});

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
});

process.on("SIGINT", () => {
  server.close(() => process.exit(0));
});

