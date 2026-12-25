import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { errorMessage } from "./errors.js";

export async function readBody<Schema extends z.ZodType>(
  c: Context,
  schema: Schema,
): Promise<z.output<Schema>> {
  const result = schema.safeParse(await c.req.json().catch(() => null));
  if (!result.success) throw new HTTPException(400, { message: z.prettifyError(result.error) });
  return result.data;
}

export function errorResponse(err: Error, c: Context): Response {
  const status = err instanceof HTTPException ? err.status : 502;
  return c.json({ error: errorMessage(err) }, status);
}
