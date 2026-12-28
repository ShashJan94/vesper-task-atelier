export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message, fields) => new HttpError(400, 'bad_request', message, fields);
export const unauthorized = (message = 'Authentication required') => new HttpError(401, 'unauthorized', message);
export const forbidden = (message = 'Not permitted for this role') => new HttpError(403, 'forbidden', message);
export const notFound = (message = 'Not found') => new HttpError(404, 'not_found', message);
export const conflict = (message, fields) => new HttpError(409, 'conflict', message, fields);
export const unprocessable = (message, fields) => new HttpError(422, 'validation_failed', message, fields);
export const tooMany = (message) => new HttpError(429, 'too_many_requests', message);
