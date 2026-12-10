FROM python:3.12-slim AS build
WORKDIR /app
COPY jobs/finetune/requirements-serve.txt ./requirements-serve.txt
RUN pip install --no-cache-dir --prefix=/install -r requirements-serve.txt

FROM python:3.12-slim
RUN useradd -m app
WORKDIR /app
COPY --from=build /install /usr/local
COPY jobs/finetune/serve_scorer.py ./serve_scorer.py
COPY model/scorer-lora-m10 /models/scorer-lora-m10
ENV HF_HOME=/models/hf-cache \
    SCORER_ADAPTER_PATH=/models/scorer-lora-m10 \
    SCORER_BASE_MODEL=Qwen/Qwen2.5-1.5B-Instruct
RUN python3 -c "from transformers import AutoModelForCausalLM, AutoTokenizer; AutoTokenizer.from_pretrained('Qwen/Qwen2.5-1.5B-Instruct'); AutoModelForCausalLM.from_pretrained('Qwen/Qwen2.5-1.5B-Instruct')" \
    && chmod -R a+rX /models
USER app
EXPOSE 8004
CMD ["uvicorn", "serve_scorer:app", "--host", "0.0.0.0", "--port", "8004"]
