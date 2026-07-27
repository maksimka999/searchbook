# syntax=docker/dockerfile:1.7

FROM golang:1.26-bookworm AS builder
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . ./

RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/report-svc ./cmd/app

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=builder /out/report-svc /report-svc

EXPOSE 50051
USER nonroot:nonroot
ENTRYPOINT ["/report-svc"]

HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=5 \
  CMD ["/report-svc", "-health"]
