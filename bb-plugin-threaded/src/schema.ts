// A few lines of Standard Schema, so the backend does not carry a validation library. Backend only.
import type { StandardSchemaV1 } from "@get-bb/plugin-sdk";

/** A schema from a function that returns the value or throws what is wrong with it. */
export function schema<T>(parse: (value: unknown) => T): StandardSchemaV1<T, T> {
  return {
    "~standard": {
      version: 1,
      vendor: "threaded",
      validate: (value) => {
        try {
          return { value: parse(value) };
        } catch (error) {
          return { issues: [{ message: error instanceof Error ? error.message : "Invalid value" }] };
        }
      },
    },
  };
}

export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Expected an object");
  return value as Record<string, unknown>;
}

export const nothing = schema<null>(() => null);
export const empty = schema<Record<string, never>>((value) => (record(value), {}));
/** For what this backend itself returns. */
export const trusted = <T>() => schema<T>((value) => value as T);
