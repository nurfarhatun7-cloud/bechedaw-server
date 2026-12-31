import type { ErrorRequestHandler, RequestHandler, Response } from "express";

export function fail(res: Response, status: number, message: string) {
  res.status(status).json({ success: false, message });
}

export const notFound: RequestHandler = (req, res) => {
  fail(res, 404, `Route not found: ${req.originalUrl}`);
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  const status = err.status ?? 500;
  fail(res, status, status < 500 ? err.message : "Something went wrong");
};
