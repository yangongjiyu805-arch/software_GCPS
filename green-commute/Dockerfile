FROM node:24-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /opt/greengo
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt 'pymysql[rsa]>=1.1,<2'
COPY app ./app
COPY scripts ./scripts
COPY --from=frontend /build/dist ./frontend/dist
EXPOSE 8000
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
