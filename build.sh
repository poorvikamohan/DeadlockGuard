
#!/usr/bin/env bash
set -e

echo "Installing Python dependencies..."
pip install -r requirements.txt

echo "Compiling DeadlockGuard C backend..."

gcc -shared -fPIC \
    -o libdeadlock.so \
    detection.c \
    graph.c \
    recovery.c \
    resource_manager.c

echo "DeadlockGuard backend compiled successfully!"
