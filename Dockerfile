
# 1. Use Python as the base image
FROM python:3.11-slim

# 2. Set the working directory
WORKDIR /app

# 2b. Install FFmpeg (ffprobe validates videos, ffmpeg extracts audio)
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# 3. Copy requirements first
COPY requirements.txt .

# 4. Install Python dependencies
RUN pip install --no-cache-dir -r requirements.txt

# 4b. Download the offline coach and speech models (needs internet at build time only)
ARG WHISPER_MODEL=base.en
COPY setup_offline.py .
RUN WHISPER_MODEL=$WHISPER_MODEL python setup_offline.py

# 5. Copy the application files
COPY . .

# 6. Create uploads directory
RUN mkdir -p uploads

# 7. Expose Flask port
EXPOSE 5000

# 8. Start Flask application
CMD ["python", "app.py"]
