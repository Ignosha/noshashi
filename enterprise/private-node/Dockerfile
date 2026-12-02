FROM denoland/deno:2.5.6
WORKDIR /opt/noshashi
COPY supabase/functions/noshashi-verify/ ./verify/
COPY supabase/migrations/ ./migrations/
RUN deno cache verify/index.ts
USER deno
ENV NOSHASHI_PRIVATE_RPC_ONLY=true
EXPOSE 8000
CMD ["run","--cached-only","--allow-env","--allow-net","verify/index.ts"]
