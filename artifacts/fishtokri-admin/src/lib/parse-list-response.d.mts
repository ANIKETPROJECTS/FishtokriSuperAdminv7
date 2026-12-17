export function parseListResponse<T = unknown>(
  payload: unknown,
  resourceName: string,
  resourceKeys?: readonly string[],
): T[];
