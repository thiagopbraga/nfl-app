FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm ci

COPY . .
ARG VITE_SITE_URL=""
ARG APP_DOMAIN=""
ENV VITE_SITE_URL=$VITE_SITE_URL
ENV APP_DOMAIN=$APP_DOMAIN
RUN npm run build

FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
