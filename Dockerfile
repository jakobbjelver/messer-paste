# syntax=docker/dockerfile:1
# Build the Vite app first: the Go binary embeds web/app/dist, so `go build` fails without it.
FROM --platform=$BUILDPLATFORM node:22-alpine AS web
WORKDIR /src/web/app
COPY web/app/package.json web/app/package-lock.json ./
RUN npm ci
COPY web/app/ ./
RUN node scripts/gen-version.mjs && npm run build

FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
COPY --from=web /src/web/app/dist ./web/app/dist

ARG VERSION=dev
ARG COMMIT=none
ARG BUILD_DATE=unknown
# Cross-compile for the image's target architecture: the build stage runs natively on
# $BUILDPLATFORM, so a multi-arch publish compiles twice at native speed instead of
# emulating the Go toolchain under qemu.
ARG TARGETARCH
RUN CGO_ENABLED=0 GOOS=linux GOARCH=$TARGETARCH go build -trimpath \
    -ldflags "-s -w \
      -X main.version=${VERSION} \
      -X main.commit=${COMMIT} \
      -X main.built=${BUILD_DATE}" \
    -o /out/messer-paste ./cmd/messer-paste
RUN CGO_ENABLED=0 GOOS=linux GOARCH=$TARGETARCH go build -trimpath \
    -ldflags "-s -w \
      -X main.version=${VERSION} \
      -X main.commit=${COMMIT} \
      -X main.built=${BUILD_DATE}" \
    -o /out/mpaste ./cmd/paste

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/messer-paste /usr/local/bin/messer-paste
COPY --from=build /out/mpaste /usr/local/bin/mpaste
USER nonroot:nonroot
EXPOSE 8080
# The container is never published: Caddy dials messer-paste:8080 on server_network. Metadata sits
# on /data (the SSD configs volume), content on /pastes (the Media bind mount).
ENV PORT=:8080 \
    DATA_DIR=/data \
    PASTE_ROOT=/pastes
ENTRYPOINT ["/usr/local/bin/messer-paste"]
