# 管理后台：Node 构建静态资源，nginx 托管（网关地址通过 VITE_GATEWAY_URL 构建参数注入）
FROM node:20-alpine AS build
WORKDIR /app
COPY admin/package.json admin/package-lock.json ./
RUN npm ci
COPY admin/ ./
ARG VITE_GATEWAY_URL=http://127.0.0.1:18088
ARG VITE_AUTH_ENABLED=true
ENV VITE_GATEWAY_URL=$VITE_GATEWAY_URL VITE_AUTH_ENABLED=$VITE_AUTH_ENABLED
RUN npm run build

FROM nginx:1.27-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY deploy/dockerfiles/admin-nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
