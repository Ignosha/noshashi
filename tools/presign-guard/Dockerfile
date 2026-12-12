FROM node:24-bookworm-slim
WORKDIR /opt/noshashi
COPY --chmod=0644 package.json package-lock.json ./
RUN --mount=type=secret,id=registry_ca \
    if [ -s /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi && \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force
COPY --chmod=0644 tools/presign-guard/*.ts ./tools/presign-guard/
COPY --chmod=0644 api/_lib/classic-address.js api/_lib/settlement-exceptions.js ./api/_lib/
COPY --chmod=0644 api/_lib/stellar-payment.js api/_lib/stellar-strkey.js ./api/_lib/
COPY --chmod=0644 supabase/functions/_shared/xrplEvents.ts ./supabase/functions/_shared/
RUN chmod 0755 tools tools/presign-guard api api/_lib supabase supabase/functions supabase/functions/_shared && \
    install -d -o node -g node /data
USER node
EXPOSE 8443
ENTRYPOINT ["node", "tools/presign-guard/server.ts"]
CMD ["/etc/noshashi/guard.json"]
