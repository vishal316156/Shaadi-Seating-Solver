// Zero-dependency local HTTP wrapper around the exact AWS Lambda handler
import http from "node:http";
import { handler } from "./apiHandler.js";

const PORT = Number(process.env.PORT) || 3001;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://localhost:${PORT}`);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const rawBody = Buffer.concat(chunks).toString("utf8");

  const event = {
    rawPath: url.pathname,
    queryStringParameters: Object.fromEntries(url.searchParams.entries()),
    requestContext: { http: { method: req.method || "GET" } },
    body: rawBody || undefined,
  };

  const result = await handler(event);
  res.writeHead(result.statusCode, result.headers);
  res.end(result.body);
});

server.listen(PORT, () => {
  console.log(`Shaadi Seating Solver local API running on http://localhost:${PORT}`);
});
