const fs = require('fs');
const { spawn, execFileSync } = require('child_process');

const apiPort = Number(process.env.INTERNAL_API_PORT || 5001);
const envPort = Number(process.env.PORT || 80);

const listenPorts = new Set([80]);
if (Number.isFinite(envPort) && envPort > 0 && envPort !== apiPort) {
  listenPorts.add(envPort);
}

const listenDirectives = [...listenPorts].map((p) => `    listen ${p};`).join('\n');

const nginxConf = `worker_processes auto;
pid /tmp/nginx.pid;
error_log /dev/stderr warn;

events {
    worker_connections 1024;
}

http {
    include /etc/nginx/mime.types;
    default_type application/octet-stream;
    access_log /dev/stdout;
    sendfile on;
    keepalive_timeout 65;

    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript text/xml application/xml text/javascript image/svg+xml;

    client_body_temp_path /tmp/nginx_client_temp;
    proxy_temp_path /tmp/nginx_proxy_temp;
    fastcgi_temp_path /tmp/nginx_fastcgi_temp;
    uwsgi_temp_path /tmp/nginx_uwsgi_temp;
    scgi_temp_path /tmp/nginx_scgi_temp;

    server {
${listenDirectives}
        server_name _;

        root /usr/share/nginx/html;
        index index.html;

        add_header X-Frame-Options "SAMEORIGIN" always;
        add_header X-Content-Type-Options "nosniff" always;

        location /api/ {
            proxy_pass http://127.0.0.1:${apiPort};
            proxy_http_version 1.1;
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_read_timeout 120s;
        }

        location = /sw.js {
            add_header Cache-Control "no-cache, no-store, must-revalidate";
            try_files $uri =404;
        }

        location = /manifest.webmanifest {
            add_header Cache-Control "no-cache";
            try_files $uri =404;
        }

        location /assets/ {
            expires 30d;
            add_header Cache-Control "public, immutable";
            try_files $uri =404;
        }

        location / {
            try_files $uri $uri/ /index.html;
        }
    }
}
`;

fs.mkdirSync('/tmp/nginx_client_temp', { recursive: true });
fs.mkdirSync('/tmp/nginx_proxy_temp', { recursive: true });
fs.writeFileSync('/etc/nginx/nginx.conf', nginxConf, 'utf8');
execFileSync('nginx', ['-t'], { stdio: 'inherit' });

const backendProc = spawn('node', ['/app/backend/src/server.js'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    INTERNAL_API_PORT: String(apiPort),
  },
});

const nginxProc = spawn('nginx', ['-g', 'daemon off;'], {
  stdio: 'inherit',
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    backendProc.kill(signal);
  } catch (_) {}

  const forceExitTimer = setTimeout(() => {
    try {
      nginxProc.kill(signal);
    } catch (_) {}
    process.exit(0);
  }, 6000);
  forceExitTimer.unref();

  backendProc.once('exit', () => {
    clearTimeout(forceExitTimer);
    try {
      nginxProc.kill(signal);
    } catch (_) {}
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

backendProc.on('exit', (code) => {
  if (shuttingDown) return;
  console.error(`[All-in-One] Backend keluar dengan kode ${code}`);
  try {
    nginxProc.kill('SIGTERM');
  } catch (_) {}
  process.exit(code || 1);
});

nginxProc.on('exit', (code) => {
  console.error(`[All-in-One] Nginx keluar dengan kode ${code}`);
  try {
    backendProc.kill('SIGTERM');
  } catch (_) {}
  process.exit(code || 1);
});
