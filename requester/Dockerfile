FROM python:3.12-slim

WORKDIR /app

COPY requester/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY requester/ .

EXPOSE 8001

CMD ["gunicorn", "--bind", "0.0.0.0:8001", "--reload", "app:app"]
