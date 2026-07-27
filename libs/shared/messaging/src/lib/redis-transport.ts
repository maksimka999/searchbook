export interface RedisTransportOptions {
  host: string;
  port: number;
  username?: string;
  password?: string;
}

export function redisTransportOptions(url: string): RedisTransportOptions {
  const parsed = new URL(url);

  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.username
      ? { username: decodeURIComponent(parsed.username) }
      : {}),
    ...(parsed.password
      ? { password: decodeURIComponent(parsed.password) }
      : {}),
  };
}
