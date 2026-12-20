import { Injectable } from '@nestjs/common';

const BUCKETS = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];
const esc = (v: string) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');

interface Histogram { counts: number[]; sum: number; count: number }

// In-process request metrics in the Prometheus text format. Each instance reports its own numbers.
@Injectable()
export class MetricsService {
  private readonly started = Date.now();
  private readonly requests = new Map<string, number>();
  private readonly durations = new Map<string, Histogram>();

  observe(method: string, route: string, status: number, seconds: number) {
    const reqKey = `${method}\u0000${route}\u0000${status}`;
    this.requests.set(reqKey, (this.requests.get(reqKey) ?? 0) + 1);

    const durKey = `${method}\u0000${route}`;
    const h = this.durations.get(durKey) ?? { counts: BUCKETS.map(() => 0), sum: 0, count: 0 };
    BUCKETS.forEach((b, i) => { if (seconds <= b) h.counts[i]++; });
    h.sum += seconds;
    h.count++;
    this.durations.set(durKey, h);
  }

  render(): string {
    const lines: string[] = [];
    lines.push('# HELP http_requests_total Requests handled, by method, route and status');
    lines.push('# TYPE http_requests_total counter');
    for (const [key, n] of this.requests) {
      const [method, route, status] = key.split('\u0000');
      lines.push(`http_requests_total{method="${esc(method)}",route="${esc(route)}",status="${status}"} ${n}`);
    }
    lines.push('# HELP http_request_duration_seconds Request duration');
    lines.push('# TYPE http_request_duration_seconds histogram');
    for (const [key, h] of this.durations) {
      const [method, route] = key.split('\u0000');
      const labels = `method="${esc(method)}",route="${esc(route)}"`;
      BUCKETS.forEach((b, i) => lines.push(`http_request_duration_seconds_bucket{${labels},le="${b}"} ${h.counts[i]}`));
      lines.push(`http_request_duration_seconds_bucket{${labels},le="+Inf"} ${h.count}`);
      lines.push(`http_request_duration_seconds_sum{${labels}} ${h.sum.toFixed(6)}`);
      lines.push(`http_request_duration_seconds_count{${labels}} ${h.count}`);
    }
    const mem = process.memoryUsage();
    lines.push('# TYPE process_uptime_seconds gauge', `process_uptime_seconds ${Math.round((Date.now() - this.started) / 1000)}`);
    lines.push('# TYPE process_resident_memory_bytes gauge', `process_resident_memory_bytes ${mem.rss}`);
    lines.push('# TYPE nodejs_heap_used_bytes gauge', `nodejs_heap_used_bytes ${mem.heapUsed}`);
    return lines.join('\n') + '\n';
  }
}
