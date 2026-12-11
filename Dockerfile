# syntax=docker/dockerfile:1
#
# Local-only container image for the Broken Access Control lab.
# The image contains the intentionally vulnerable app AND the secure reference.
# Choose the process with the command:
#   node vulnerable-app/server.js   (port 3000, deliberately insecure)
#   node secure-app/server.js       (port 3001, hardened reference)
#
# Never publish these ports to the internet. See docker-compose.yml, which binds
# both services to 127.0.0.1 on purpose.

FROM node:20-alpine

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY database ./database
COPY lib ./lib
COPY middleware ./middleware
COPY modules ./modules
COPY vulnerable-app ./vulnerable-app
COPY secure-app ./secure-app

USER node

EXPOSE 3000 3001

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "vulnerable-app/server.js"]
