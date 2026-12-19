# The Composer alone: stateless interactive documentation and parameter benches
# for the concepts, parts, Arrangements, Perspectives, and Tides of ikuradio.
# Writes no files, needs no database, no Archive credentials, and no GPU.
#
#   docker build -f packages/composer/Dockerfile .

FROM oven/bun:1.5.0@sha256:01967713f1169462f5d7a800801b3371a1061262bb44b9425a9049cee5d8eed8
WORKDIR /song
COPY package.json bun.lock ./
COPY packages ./packages
RUN bun install --frozen-lockfile --production \
 && chown -R 1000:1000 /song
USER 1000:1000
ENV COMPOSER_PORT=3200
EXPOSE 3200
ENTRYPOINT ["bun", "--smol", "packages/composer/index.ts"]
