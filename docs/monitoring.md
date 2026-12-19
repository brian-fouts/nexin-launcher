# Monitoring

Owner request 2026-12-19: see how the cluster is doing and prove (or rule out) that the bots' AI is slowing the
servers down.

**Dashboard:** https://grafana.loki-console.com (user `admin`, password `GRAFANA_ADMIN_PASSWORD` in
`infra/secrets/monitoring.env`, gitignored). Opens on "Nexin load". No anonymous access, no sign-up.

## What runs (namespace `monitoring`, `infra/k8s/monitoring/`)

| Piece | What it gives |
|---|---|
| Prometheus v3 (one pod on a Pi, 8 Gi local-path volume, 15 days / 6 GB) | Stores everything, scrapes every 15 s |
| node-exporter (DaemonSet, all 4 nodes, listens on the WireGuard IP only) | Host CPU per core, load, memory, SoC temperature, CPU clock |
| kubelet cAdvisor | Per-pod CPU, CFS throttling, memory, network |
| kube-state-metrics | Restarts, limits, pod info |
| Traefik metrics | HTTP request rate and latency per backend service |
| Grafana | Dashboards, provisioned from git |

Apps can add their own metrics: annotate the pod `prometheus.io/scrape: "true"` and `prometheus.io/port: "<port>"`.

## Reading the "Nexin load" dashboard

- **Backend CPU per pod (cores):** a game backend is one Python process, so it can use at most ~1 core. A line
  pinned at 1.0 (red dashed) means that backend is saturated and every match it hosts lags.
- **CPU throttling per pod:** only pods with a CPU limit can be throttled. Today only checkers `game-backend` has
  one (1 core); arcade, holdem and towerdefense backends have none, so for them watch the CPU panel instead.
- **HTTP latency p95 / requests per second:** from Traefik. WebSocket game traffic is one long request there, so
  in-game tick lag is not visible here; that needs app metrics (tick duration, bot think time).
- **Busiest single core, SoC temperature, CPU clock:** a Pi slows its clock at 80 °C or on low voltage, which
  also causes lag that is not the bots' fault.

Proof that bots cause lag = backend CPU at 1.0 (or throttling > 0) at the same time as latency rises, while
temperature and clock are normal.

## Changing it

- Dashboard: edit `infra/k8s/monitoring/grafana/make_dashboard.py`, run it, apply. Tests fail if the JSON is stale.
- Apply only monitoring: `kubectl apply -k infra/k8s/monitoring` (every `apply.sh` run applies it too, with the
  `grafana-admin` Secret).
- Public host: `aws_route53_record.grafana` + the alias in `infra/terraform/proxy/cloudfront.tf`.
- Tests: `infra/k8s/tests/test_k8s.sh` ("monitoring:" checks), `terraform test` (grafana_has_its_host).
