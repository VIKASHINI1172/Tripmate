import { AppValidationError } from '../utils/validators.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    ok: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppValidationError) {
    return res.status(err.statusCode || 400).json({
      ok: false,
      message: err.message,
    });
  }

  if (err?.name === 'ValidationError') {
    const firstMsg = Object.values(err.errors || {})[0]?.message || err.message;
    return res.status(400).json({
      ok: false,
      message: firstMsg || 'Validation failed.',
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      ok: false,
      message: `Invalid identifier format for ${err.path || 'resource'}.`,
    });
  }

  if (err?.code === 11000) {
    return res.status(409).json({
      ok: false,
      message: 'A record with that unique value already exists.',
    });
  }

  console.error('[API Error]', err);
  const status = err?.statusCode || 500;
  res.status(status).json({
    ok: false,
    message: status >= 500 ? 'Internal server error. Please try again.' : err.message,
  });
}
