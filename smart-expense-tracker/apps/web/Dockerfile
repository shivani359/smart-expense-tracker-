FROM node:20-slim
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
ENV VITE_API=http://localhost:3001
EXPOSE 5173
CMD ["npm","run","dev"]
