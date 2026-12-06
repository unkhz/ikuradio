# The Composer alone: stateless interactive documentation and parameter benches
# for the concepts, parts, Arrangements, Perspectives, and Tides of ikuradio.
# Writes no files, needs no database, no Archive credentials, and no GPU.
#
#   docker build -f packages/composer/Dockerfile .

FROM oven/bun:1.4.5@sha256:3aa040e5445efa09d75bb428a64ba50db13e2b3ac9b6b0c7f145615f62b2ee18
WORKDIR /song
COPY package.json bun.lock ./
COPY packages ./packages
RUN bun install --frozen-lockfile --production \
 && chown -R 1000:1000 /song
USER 1000:1000
ENV COMPOSER_PORT=3200
EXPOSE 3200
ENTRYPOINT ["bun", "--smol", "packages/composer/index.ts"]
