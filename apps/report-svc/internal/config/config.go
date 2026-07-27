package config

import (
	"fmt"
	"os"
	"strconv"
	"time"
)

type Config struct {
	GRPCPort int

	RedisURL string

	RedisTimeout time.Duration

	ServiceName string
}

func Load() (Config, error) {
	port, err := envInt("GRPC_PORT", 50051)
	if err != nil {
		return Config{}, err
	}
	if port < 1 || port > 65535 {
		return Config{}, fmt.Errorf("GRPC_PORT out of range: %d", port)
	}

	timeoutMs, err := envInt("REDIS_TIMEOUT_MS", 5000)
	if err != nil {
		return Config{}, err
	}

	redisURL := envStr("REDIS_URL", "redis://localhost:6379")
	if redisURL == "" {
		return Config{}, fmt.Errorf("REDIS_URL must not be empty")
	}

	return Config{
		GRPCPort:     port,
		RedisURL:     redisURL,
		RedisTimeout: time.Duration(timeoutMs) * time.Millisecond,
		ServiceName:  envStr("SERVICE_NAME", "report-svc"),
	}, nil
}

func (c Config) Addr() string {
	return fmt.Sprintf(":%d", c.GRPCPort)
}

func envStr(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

func envInt(key string, fallback int) (int, error) {
	v, ok := os.LookupEnv(key)
	if !ok || v == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return 0, fmt.Errorf("%s must be an integer, got %q", key, v)
	}
	return n, nil
}
