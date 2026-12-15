#Each line in a Dockerfile creates an image layer or defines how the container runs.
# Ordering them right affects build speed, image size, and network reachability."""

# 1. metion python version
FROM python:3.12-slim

# 2. work inside the app folder
WORKDIR /app
# Creates /app inside the container if it does not exist and sets it as 
# the current working directory for all subsequent RUN, COPY, and CMD instructions.


# 3. install the pacages first
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# 4. copy our code
COPY . .

# start the API (0.0.0.0 = reachable from outside the contatiner)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]