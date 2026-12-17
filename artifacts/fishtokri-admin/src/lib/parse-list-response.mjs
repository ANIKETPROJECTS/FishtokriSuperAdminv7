const COMMON_LIST_KEYS = ["data", "result", "items", "results"];

export function parseListResponse(payload, resourceName, resourceKeys = []) {
  let value = payload;
  const visited = new Set();
  const wrapperKeys = [...new Set([...resourceKeys, ...COMMON_LIST_KEYS])];

  for (let depth = 0; depth < 6; depth += 1) {
    if (Array.isArray(value)) return value;
    if (value === null || typeof value !== "object" || visited.has(value)) break;
    visited.add(value);

    const key = wrapperKeys.find(
      (candidate) =>
        Object.prototype.hasOwnProperty.call(value, candidate) &&
        value[candidate] !== null &&
        value[candidate] !== undefined,
    );
    if (!key) break;
    value = value[key];
  }

  throw new Error(`WhatsApp ${resourceName} response did not contain a list.`);
}
