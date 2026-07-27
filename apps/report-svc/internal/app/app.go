package app

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/task/report-svc/internal/config"
	"github.com/task/report-svc/internal/report"
	"github.com/task/report-svc/internal/repository/ts"
	grpctransport "github.com/task/report-svc/internal/transport/grpc"
	"google.golang.org/grpc"
	"google.golang.org/grpc/health"
	healthpb "google.golang.org/grpc/health/grpc_health_v1"
)

const shutdownGrace = 15 * time.Second

type App struct {
	cfg    config.Config
	log    *slog.Logger
	redis  *redis.Client
	server *grpc.Server
	health *health.Server
}

func New(cfg config.Config, log *slog.Logger) (*App, error) {
	opts, err := redis.ParseURL(cfg.RedisURL)
	if err != nil {
		return nil, fmt.Errorf("parse redis url: %w", err)
	}

	opts.Protocol = 2

	rdb := redis.NewClient(opts)
	generator := report.NewService(ts.NewRepository(rdb, cfg.RedisTimeout), log)
	server, healthSrv := grpctransport.NewServer(grpctransport.Deps{Logger: log, Generator: generator})

	return &App{cfg: cfg, log: log, redis: rdb, server: server, health: healthSrv}, nil
}

func (a *App) Run(ctx context.Context) error {
	defer func() { _ = a.redis.Close() }()

	pingCtx, cancelPing := context.WithTimeout(ctx, a.cfg.RedisTimeout)
	if err := a.redis.Ping(pingCtx).Err(); err != nil {
		a.log.Warn("redis ping failed at boot; reports will error until it recovers",
			slog.String("error", err.Error()))
	}
	cancelPing()

	lis, err := net.Listen("tcp", a.cfg.Addr())
	if err != nil {
		return fmt.Errorf("listen %s: %w", a.cfg.Addr(), err)
	}

	serveErr := make(chan error, 1)
	go func() {
		a.log.Info("grpc server listening", slog.String("addr", a.cfg.Addr()))
		serveErr <- a.server.Serve(lis)
	}()

	select {
	case err := <-serveErr:
		return fmt.Errorf("grpc serve: %w", err)
	case <-ctx.Done():
		a.log.Info("shutdown signal received")
	}

	a.shutdown()
	return nil
}

func (a *App) shutdown() {
	a.health.SetServingStatus("", healthpb.HealthCheckResponse_NOT_SERVING)

	stopped := make(chan struct{})
	go func() {
		a.server.GracefulStop()
		close(stopped)
	}()

	select {
	case <-stopped:
		a.log.Info("graceful shutdown complete")
	case <-time.After(shutdownGrace):

		a.log.Warn("graceful shutdown timed out, forcing stop")
		a.server.Stop()
	}
}
