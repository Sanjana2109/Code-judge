# One image per language. The runner inside is trusted; the code it runs is not.
FROM python:3.15-slim
COPY runner.py /opt/runner/runner.py
# 65534 is "nobody": no permissions on anything in the image.
USER 65534:65534
WORKDIR /tmp
ENTRYPOINT ["python3", "-I", "/opt/runner/runner.py"]
