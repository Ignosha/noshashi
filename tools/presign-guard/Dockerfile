FROM node:24-trixie-slim AS debian-runtime
WORKDIR /opt/noshashi
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
COPY --chmod=0644 package-lock.json /tmp/guard-root-package-lock.json
COPY --chmod=0644 tools/presign-guard/runtime-package.mjs /tmp/guard-runtime-package.mjs
RUN node /tmp/guard-runtime-package.mjs /tmp/guard-root-package-lock.json . && \
    rm /tmp/guard-root-package-lock.json /tmp/guard-runtime-package.mjs
RUN --mount=type=secret,id=registry_ca \
    if [ -s /run/secrets/registry_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/registry_ca; fi && \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force && \
    rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-v* && \
    rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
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

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd AS runtime
WORKDIR /opt/noshashi
COPY --from=debian-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=debian-runtime /opt/noshashi/ /opt/noshashi/
COPY --from=debian-runtime --chown=1000:1000 /data/ /data/
ENV PATH="/usr/local/bin:/usr/bin:/bin" LANG=C.UTF-8 LC_ALL=C.UTF-8 NLSPATH="" LOCPATH=""
USER 1000:1000
EXPOSE 8443
ENTRYPOINT ["/usr/local/bin/node", "tools/presign-guard/server.ts"]
CMD ["/etc/noshashi/guard.json"]
