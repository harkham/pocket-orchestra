# The site and its room server in one image. Build it from the root of the repository:
#   docker build -f deploy/Dockerfile -t tutti . && docker run --rm -p 8080:8080 tutti
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# The commit shown in Backstage: Git does not enter the image.
ARG COMMIT=
RUN COMMIT=$COMMIT npm run build:node

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/dist ./
ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
CMD ["node", "server/index.js"]
