FROM python:3.12-slim AS build
WORKDIR /app
RUN pip install --no-cache-dir --prefix=/install fastapi==0.115.6 uvicorn==0.34.0 pydantic==2.10.4

FROM python:3.12-slim
RUN useradd -m app
WORKDIR /app
COPY --from=build /install /usr/local
COPY jobs/finetune/serve_scorer.py ./serve_scorer.py
USER app
EXPOSE 8004
CMD ["uvicorn", "serve_scorer:app", "--host", "0.0.0.0", "--port", "8004"]
