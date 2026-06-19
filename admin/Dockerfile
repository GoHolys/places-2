FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN test -f package-lock.json
RUN npm ci

COPY . .

ARG VITE_API_BASE_URL
ARG VITE_SENTRY_DSN
ARG VITE_ENVIRONMENT=production
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_SENTRY_DSN=$VITE_SENTRY_DSN \
    VITE_ENVIRONMENT=$VITE_ENVIRONMENT

RUN test -n "$VITE_API_BASE_URL"
RUN node -e "const value = process.env.VITE_API_BASE_URL || ''; const environment = (process.env.VITE_ENVIRONMENT || 'local').trim().toLowerCase(); const normalizeHost = (hostname) => hostname.toLowerCase().replace(/^\\[|\\]$/g, '').replace(/\\.$/, ''); const isIpv4 = (hostname) => { const octets = hostname.split('.'); if (octets.length !== 4 || octets.some((octet) => !/^[0-9]{1,3}$/.test(octet))) return false; return octets.every((octet) => { const parsed = Number(octet); return parsed >= 0 && parsed <= 255; }); }; const isPrivateIpv4 = (hostname) => { if (!isIpv4(hostname)) return false; const parsed = hostname.split('.').map((octet) => Number(octet)); const first = parsed[0] ?? -1; const second = parsed[1] ?? -1; const third = parsed[2] ?? -1; return first === 0 || first === 10 || first === 127 || (first === 100 && second >= 64 && second <= 127) || (first === 169 && second === 254) || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168) || (first === 192 && second === 0 && (third === 0 || third === 2)) || (first === 198 && (second === 18 || second === 19)) || (first === 198 && second === 51 && third === 100) || (first === 203 && second === 0 && third === 113) || first >= 224; }; const isPrivateIpv6 = (hostname) => hostname.includes(':') && (hostname === '::' || hostname === '::1' || hostname.startsWith('::ffff:') || hostname.startsWith('fc') || hostname.startsWith('fd') || hostname.startsWith('fe8') || hostname.startsWith('fe9') || hostname.startsWith('fea') || hostname.startsWith('feb') || hostname.startsWith('ff') || hostname.startsWith('2001:db8:') || hostname.startsWith('2001:0db8:')); const isValidDnsLabel = (label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label); const isValidDnsHostname = (hostname) => hostname.length > 0 && hostname.length <= 253 && hostname.includes('.') && hostname.split('.').every(isValidDnsLabel) && /[a-z]/.test(hostname.split('.').at(-1) || ''); const isPublicHost = (hostname) => { const normalized = normalizeHost(hostname); return normalized !== 'localhost' && !normalized.endsWith('.localhost') && !isPrivateIpv4(normalized) && !isPrivateIpv6(normalized) && (isIpv4(normalized) || normalized.includes(':') || isValidDnsHostname(normalized)); }; try { if (value !== value.trim() || /\\s|@/.test(value)) throw new Error('invalid'); const url = new URL(value); const localEnvironment = environment === 'local' || environment === 'test'; if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('invalid'); if (!localEnvironment && (url.protocol !== 'https:' || !isPublicHost(url.hostname))) throw new Error('invalid'); } catch { console.error('VITE_API_BASE_URL must be an origin-only HTTP(S) URL and public HTTPS outside local/test.'); process.exit(1); }"
RUN npm run build

FROM nginx:1.31.2-alpine AS runtime

ARG VITE_ENVIRONMENT=production

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx.local.conf /tmp/nginx.local.conf
COPY --from=build /app/dist /usr/share/nginx/html

RUN if [ "$VITE_ENVIRONMENT" = "local" ]; then cp /tmp/nginx.local.conf /etc/nginx/conf.d/default.conf; fi \
    && rm /tmp/nginx.local.conf \
    && chown -R nginx:nginx /var/cache/nginx /var/run /var/log/nginx /usr/share/nginx/html

USER nginx

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
