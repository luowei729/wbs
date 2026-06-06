/**
 * 生成唯一 ID
 * 用于源、场景、滤镜等实体的唯一标识
 */
export function generateId(): string {
  return crypto.randomUUID();
}
