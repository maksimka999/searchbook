package grpc

import (
	"context"
	"errors"
	"log/slog"

	"github.com/task/report-svc/internal/pb"
	"github.com/task/report-svc/internal/report"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const chunkSize = 64 * 1024

type ReportGenerator interface {
	Generate(ctx context.Context, fromMs, toMs, bucketMs int64, services []string) ([]byte, error)
}

type reportHandler struct {
	pb.UnimplementedReportServiceServer
	gen ReportGenerator
	log *slog.Logger
}

func (h *reportHandler) GenerateReport(req *pb.ReportRequest, stream pb.ReportService_GenerateReportServer) error {
	pdf, err := h.gen.Generate(stream.Context(), req.GetFromMs(), req.GetToMs(), req.GetBucketMs(), req.GetServices())
	if err != nil {

		var invalid report.ValidationError
		if errors.As(err, &invalid) {
			return status.Error(codes.InvalidArgument, invalid.Error())
		}

		h.log.Error("report generation failed",
			slog.String("error", err.Error()),
			slog.Int64("from_ms", req.GetFromMs()),
			slog.Int64("to_ms", req.GetToMs()),
		)
		return status.Error(codes.Internal, "report generation failed")
	}

	for offset := 0; offset < len(pdf); offset += chunkSize {
		end := offset + chunkSize
		if end > len(pdf) {
			end = len(pdf)
		}
		if err := stream.Send(&pb.ReportChunk{Data: pdf[offset:end]}); err != nil {
			return err
		}
	}
	return nil
}
