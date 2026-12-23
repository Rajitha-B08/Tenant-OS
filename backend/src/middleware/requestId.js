import { randomUUID } from "node:crypto";

// Only accept an incoming ID if it looks safe (letters, numbers, . _ -)
const SAFE_ID = /^[A-Za-z0-9._-]{8,64}$/;

const requestId = (req, res, next) => {
  const incoming = req.get("x-request-id");

  req.id = incoming && SAFE_ID.test(incoming) ? incoming : `req_${randomUUID()}`;
  res.setHeader("X-Request-Id", req.id);

  next();
};

export default requestId;
